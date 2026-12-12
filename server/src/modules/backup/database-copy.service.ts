import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Database } from '../../core/database/database.ts'
import { latestMigrationVersion, runMigrations, type Migration } from '../../core/database/migrations.ts'
import { badRequest, HttpError } from '../../core/http/http-error.ts'
import { createId, nowIso } from '../../core/utils/id.ts'
import { asRecord } from '../../core/validation/validators.ts'
import { AUTH_CONSTANTS, USER_ROLES } from '../auth/auth.constants.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { ChangeLogRepository } from '../change-log/change-log.repository.ts'

/**
 * Կայքի **ամբողջական պատճենը**՝ մի համակարգչից մյուսը տեղափոխելու համար։
 *
 * JSON պահուստը (`BackupService`) տեղափոխում է բովանդակությունը դաշտ առ դաշտ.
 * նոր դաշտ կամ աղյուսակ ավելացնելիս այն կարող է հետ մնալ, և օգտատերերին չի
 * տանում։ Սա ուրիշ ճանապարհ է. ֆայլի մեջ **ամբողջ բազան է** (SQLite), ուստի
 * կորցնելու բան չկա՝ օգտատերեր, թույլտվություններ, պատմություններ, ամեն ինչ։
 *
 * - Ներսում չկա միայն կայքի գաղտնի բանալին (`jwt_secret`). ամեն կայք պահում է իրենը։
 * - Ավելի հին կայքի պատճենը վերականգնելիս բերվում է ընթացիկ տարբերակի՝ նույն
 *   միգրացիաներով, ինչ սերվերի գործարկումը։ Ավելի նոր կայքի պատճենը մերժվում է։
 * - Վերականգնումից առաջ ընթացիկ բազայի պատճենը պահվում է կողքին (`.bak`)։
 */
export const DATABASE_COPY_FORMAT = 'asue-schedule-database'
export const DATABASE_COPY_VERSION = 1
/** Ներբեռնվող ֆայլի ընդլայնումը. առանձին է, որ չշփոթվի սովորական `.json` պահուստի հետ։ */
export const DATABASE_COPY_EXTENSION = 'asuedb'

const SQLITE_HEADER = 'SQLite format 3\u0000'
/** Աղյուսակներ, առանց որոնց ֆայլը այս կայքի բազա չէ։ */
const REQUIRED_TABLES = ['schema_migrations', 'users', 'faculties', 'cohorts', 'lessons', 'settings']

export interface DatabaseCopyCounts {
  faculties: number
  cohorts: number
  lessons: number
  exams: number
  users: number
}

export interface DatabaseCopyFile {
  format: typeof DATABASE_COPY_FORMAT
  version: number
  exportedAt: string
  /** Բազայի կառուցվածքի տարբերակը՝ վերջին կիրառված միգրացիան։ */
  schemaVersion: number
  counts: DatabaseCopyCounts
  /** SQLite բազայի ֆայլը՝ base64։ */
  sqlite: string
}

export interface DatabaseRestoreResult extends DatabaseCopyCounts {
  /** Պատճենի կառուցվածքի տարբերակը և այն, որին այն բերվեց։ */
  fromSchemaVersion: number
  schemaVersion: number
  /** Մինչ վերականգնումը արված նախկին բազայի պատճենը։ */
  snapshot: string
}

interface DatabaseCopyDependencies {
  db: Database
  dataMigrations: Migration[]
  changeLog: ChangeLogRepository
}

const removeDatabaseFile = (path: string): void => {
  for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(`${path}${suffix}`, { force: true })
}

const countOf = (db: DatabaseSync, table: string): number =>
  Number((db.prepare(`SELECT COUNT(*) AS value FROM ${table}`).get() as { value: number }).value)

/** Աղյուսակը կարող է չլինել շատ հին բազայում. այդ դեպքում քանակը զրո է։ */
const countsOf = (db: DatabaseSync): DatabaseCopyCounts => {
  const tables = new Set(
    (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name),
  )
  const safe = (table: string): number => (tables.has(table) ? countOf(db, table) : 0)
  return {
    faculties: safe('faculties'),
    cohorts: safe('cohorts'),
    lessons: safe('lessons'),
    exams: safe('cohort_exams'),
    users: safe('users'),
  }
}

const schemaVersionOf = (db: DatabaseSync): number =>
  Number((db.prepare('SELECT COALESCE(MAX(version), 0) AS value FROM schema_migrations').get() as { value: number }).value)

export class DatabaseCopyService {
  private readonly deps: DatabaseCopyDependencies

  constructor(deps: DatabaseCopyDependencies) {
    this.deps = deps
  }

  /** Ժամանակավոր ֆայլերի պանակը՝ բազայի կողքին (նույն սկավառակում, որ վերանվանումը մեկ քայլ լինի)։ */
  private workPath(prefix: string): string {
    const { db } = this.deps
    const folder = db.filePath === ':memory:' ? tmpdir() : dirname(db.filePath)
    return join(folder, `${prefix}-${createId()}.db`)
  }

  export(): DatabaseCopyFile {
    const { db } = this.deps
    const path = this.workPath('copy')
    try {
      // VACUUM INTO-ն տալիս է ամբողջական, ներքուստ համաձայնեցված մեկ ֆայլ՝ ներառյալ
      // դեռ օրագրում (WAL) գտնվող փոփոխությունները
      db.exec(`VACUUM INTO '${path.replaceAll("'", "''")}'`)
      const copy = new DatabaseSync(path)
      let schemaVersion = 0
      let counts: DatabaseCopyCounts
      try {
        // Կայքի գաղտնի բանալին չի տեղափոխվում. VACUUM-ը ջնջված տողը հանում է նաև ֆայլի էջերից
        copy.prepare('DELETE FROM settings WHERE key = ?').run(AUTH_CONSTANTS.SETTINGS_SECRET_KEY)
        copy.exec('PRAGMA journal_mode = DELETE; VACUUM;')
        schemaVersion = schemaVersionOf(copy)
        counts = countsOf(copy)
      } finally {
        copy.close()
      }
      return {
        format: DATABASE_COPY_FORMAT,
        version: DATABASE_COPY_VERSION,
        exportedAt: nowIso(),
        schemaVersion,
        counts,
        sqlite: readFileSync(path).toString('base64'),
      }
    } finally {
      removeDatabaseFile(path)
    }
  }

  restore(user: AuthUser, data: unknown): DatabaseRestoreResult {
    const { db, dataMigrations, changeLog } = this.deps
    if (db.filePath === ':memory:') {
      throw badRequest('Այս կայքը աշխատում է ժամանակավոր բազայով (առանց ֆայլի). ամբողջական պատճենը վերականգնելու տեղ չկա')
    }

    const body = asRecord(data, 'Ֆայլը')
    if (body.format !== DATABASE_COPY_FORMAT) throw badRequest('Ֆայլը կայքի ամբողջական պատճեն չէ')
    if (body.version !== DATABASE_COPY_VERSION) {
      throw badRequest(`Պատճենի ձևաչափի տարբերակը (${String(body.version)}) այս կայքին անծանոթ է. թարմացրեք կայքը`)
    }
    if (typeof body.sqlite !== 'string' || body.sqlite === '') throw badRequest('Ֆայլում բազան բացակայում է')
    const bytes = Buffer.from(body.sqlite, 'base64')
    if (bytes.subarray(0, SQLITE_HEADER.length).toString('latin1') !== SQLITE_HEADER) {
      throw badRequest('Ֆայլի ներսի բազան վնասված է կամ SQLite ֆայլ չէ')
    }

    const path = this.workPath('restore')
    try {
      writeFileSync(path, bytes)
      const fromSchemaVersion = this.inspect(path, latestMigrationVersion(dataMigrations))

      // Ավելի հին կայքի բազան բերվում է ընթացիկ կառուցվածքի՝ նույն քայլերով, ինչ
      // սերվերի գործարկումը. կենդանի բազան դեռ չի դիպչվել
      const incoming = new Database(path)
      let schemaVersion = 0
      let counts: DatabaseCopyCounts
      try {
        try {
          runMigrations(incoming, dataMigrations)
        } catch (error) {
          console.error('[Backup] Պատճենի բազան չհաջողվեց բերել ընթացիկ տարբերակի', error)
          throw badRequest('Պատճենի բազան չհաջողվեց բերել այս կայքի տարբերակի. վերականգնումը չեղարկվեց, տվյալները մնացին անփոփոխ')
        }
        schemaVersion = incoming.get<{ value: number }>('SELECT MAX(version) AS value FROM schema_migrations')?.value ?? 0
        const count = (table: string): number => incoming.get<{ value: number }>(`SELECT COUNT(*) AS value FROM ${table}`)?.value ?? 0
        counts = {
          faculties: count('faculties'),
          cohorts: count('cohorts'),
          lessons: count('lessons'),
          exams: count('cohort_exams'),
          users: count('users'),
        }
        incoming.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;')
      } finally {
        incoming.close()
      }

      // Այս կայքի գաղտնի բանալին մնում է իրենը (պատճենում այն չկա)
      const secret = db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', AUTH_CONSTANTS.SETTINGS_SECRET_KEY)
      const snapshot = this.snapshot()

      db.replaceFile(path)
      if (secret) {
        db.run(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
          AUTH_CONSTANTS.SETTINGS_SECRET_KEY,
          secret.value,
        )
      }
      changeLog.insert({
        userId: user.id,
        userName: user.displayName,
        facultyId: null,
        cohortId: null,
        cohortName: '',
        action: 'backup.restore-database',
        day: '',
        slot: '',
        streamId: '',
        before: null,
        after: null,
      })
      console.log(`[Backup] Կայքի ամբողջական պատճենը վերականգնվեց (կառուցվածք #${fromSchemaVersion} → #${schemaVersion})`)
      return { ...counts, fromSchemaVersion, schemaVersion, snapshot }
    } finally {
      removeDatabaseFile(path)
    }
  }

  /**
   * Ստուգում է ստացված ֆայլը՝ նախքան որևէ բան փոխելը. ամբողջականություն,
   * անհրաժեշտ աղյուսակներ, տարբերակ և գործող գլխավոր ադմին (առանց նրա
   * վերականգնումից հետո կայք մտնող չէր լինի)։ Վերադարձնում է ֆայլի տարբերակը։
   */
  private inspect(path: string, latest: number): number {
    let file: DatabaseSync
    try {
      file = new DatabaseSync(path)
    } catch {
      throw badRequest('Ֆայլի ներսի բազան չի բացվում')
    }
    try {
      let check: string
      let tables: Set<string>
      try {
        check = String((file.prepare('PRAGMA quick_check').get() as Record<string, unknown>).quick_check)
        tables = new Set(
          (file.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name),
        )
      } catch {
        throw badRequest('Ֆայլի ներսի բազան վնասված է')
      }
      if (check !== 'ok') throw badRequest('Ֆայլի ներսի բազան վնասված է')
      const missing = REQUIRED_TABLES.filter((table) => !tables.has(table))
      if (missing.length > 0) throw badRequest('Ֆայլը այս կայքի բազայի պատճեն չէ')

      const version = schemaVersionOf(file)
      if (version > latest) {
        throw badRequest(
          `Պատճենը ավելի նոր կայքից է (կառուցվածք #${version}, այս կայքինը՝ #${latest}). նախ թարմացրեք այս կայքը, հետո վերականգնեք`,
        )
      }
      const admins = Number(
        (file.prepare('SELECT COUNT(*) AS value FROM users WHERE role = ? AND is_active = 1').get(USER_ROLES.SUPER_ADMIN) as { value: number })
          .value,
      )
      if (admins === 0) throw badRequest('Պատճենում գործող գլխավոր ադմին չկա. վերականգնումից հետո կայք մտնող չէր լինի')
      return version
    } finally {
      file.close()
    }
  }

  /** Ընթացիկ բազայի պատճենը՝ վերականգնումից առաջ։ Չհաջողվելու դեպքում վերականգնումը չի սկսվում։ */
  private snapshot(): string {
    const { db } = this.deps
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      const target = `${db.filePath}.${new Date().toISOString().replace(/[:.]/g, '-')}.bak`
      copyFileSync(db.filePath, target)
      if (!existsSync(target)) throw new Error('snapshot missing')
      console.log(`[Backup] Նախավերականգնման պատճեն՝ ${target}`)
      return target
    } catch (error) {
      console.error('[Backup] Չհաջողվեց ստեղծել նախավերականգնման պատճեն', error)
      throw new HttpError(500, 'BACKUP_SNAPSHOT_FAILED', 'Չհաջողվեց ստեղծել պահուստային պատճեն. վերականգնումը չեղարկվեց')
    }
  }
}
