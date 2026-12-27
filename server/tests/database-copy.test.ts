import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import type { Database } from '../src/core/database/database.ts'

/**
 * Կայքի **ամբողջական պատճենը**՝ մեկ ֆայլով մի համակարգչից մյուսը տեղափոխելու
 * համար. բազան ամբողջությամբ (նաև օգտատերերը, թույլտվությունները և
 * պատմությունները), առանց դաշտերի ցուցակների, որոնք կարող են հետ մնալ։
 */
const SOURCE_PASSWORD = 'SourceSecret123'
const TARGET_PASSWORD = 'TargetSecret123'
const STAFF_PASSWORD = 'StaffSecret123'

interface Site {
  db: Database
  file: string
  token: string
  api: <T = any>(
    method: string,
    path: string,
    body?: unknown,
    token?: string,
  ) => Promise<{ status: number; body: T; headers: Headers }>
  close: () => Promise<void>
}

let dir = ''
let source: Site
let target: Site
let copy: any

const startSite = async (databaseFile: string, password: string): Promise<Site> => {
  const originalLog = console.log
  const originalTable = console.table
  console.log = () => {}
  console.table = () => {}
  const app = await createApp({
    ...APP_CONFIG,
    databaseFile,
    // Դատարկ՝ բանալին ստեղծվում և պահվում է բազայում, ինչպես սովորական տեղադրման դեպքում
    jwtSecret: '',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password },
  })
  console.log = originalLog
  console.table = originalTable
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/v1`
  const site: Site = {
    db: app.db,
    file: databaseFile,
    token: '',
    api: async (method, path, body, token) => {
      const response = await fetch(baseUrl + path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? site.token}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const text = await response.text()
      return { status: response.status, body: text ? JSON.parse(text) : undefined, headers: response.headers }
    },
    close: () => new Promise((resolve) => app.server.close(() => (app.db.close(), resolve()))),
  }
  site.token = (await site.api('POST', '/auth/login', { username: 'superadmin', password })).body.token
  assert.ok(site.token)
  return site
}

/** Բազայի բոլոր աղյուսակները՝ տող առ տող (բացի կայքի սեփական գաղտնի բանալուց և վերականգնման գրառումից)։ */
const dump = (db: Database): Record<string, string[]> => {
  const tables = db
    .all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .map((row) => row.name)
  return Object.fromEntries(
    tables.map((table) => [
      table,
      db
        .all<Record<string, unknown>>(`SELECT * FROM ${table}`)
        .filter((row) => !(table === 'settings' && row.key === 'jwt_secret'))
        .filter((row) => !(table === 'change_log' && row.action === 'backup.restore-database'))
        .map((row) => JSON.stringify(row))
        .sort(),
    ]),
  )
}

/** Պատճենի ներսի SQLite ֆայլի փոփոխում՝ թեստի համար (օր.՝ ավելի հին կամ ավելի նոր տարբերակի նմանակում)։ */
const alterCopy = (file: any, change: (db: DatabaseSync) => void): any => {
  const path = join(dir, `altered-${Math.random().toString(36).slice(2)}.db`)
  writeFileSync(path, Buffer.from(file.sqlite, 'base64'))
  const db = new DatabaseSync(path)
  change(db)
  db.close()
  return { ...file, sqlite: readFileSync(path).toString('base64') }
}

const count = (db: Database, table: string): number => db.get<{ value: number }>(`SELECT COUNT(*) AS value FROM ${table}`)?.value ?? 0
const secretOf = (db: Database): string | undefined =>
  db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'jwt_secret'")?.value

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'asue-copy-'))
  source = await startSite(join(dir, 'source.db'), SOURCE_PASSWORD)
  target = await startSite(join(dir, 'target.db'), TARGET_PASSWORD)

  // Աղբյուր կայքի տվյալները, որոնք JSON պահուստը չի տեղափոխում. օգտատեր և պատմություն
  const staff = await source.api('POST', '/users', {
    username: 'akademik',
    displayName: 'Ժորա Ստեփանյան',
    position: 'Բաժնի պետ',
    password: STAFF_PASSWORD,
    role: 'ACADEMIC_STAFF',
  })
  assert.equal(staff.status, 201, JSON.stringify(staff.body))

  const management = (await source.api('GET', '/faculties/management')).body
  const cohort = management.cohorts[0]
  const lesson = await source.api('PUT', `/cohorts/${cohort.id}/lessons`, {
    day: 'monday',
    slot: '3-4',
    streamId: cohort.settings.streams[0].id,
    parts: [{ subject: 'Տեղափոխվող առարկա', lecturers: ['Ա Դասախոս'], rooms: ['205'] }],
  })
  assert.equal(lesson.status, 200, JSON.stringify(lesson.body))
  const room = (await source.api('GET', '/faculties/management/catalog')).body.rooms[0]
  assert.equal((await source.api('POST', '/catalog/room-grants', { roomItemId: room.id, toFacultyId: 'accounting' })).status, 200)
  assert.ok(count(source.db, 'change_log') > 0, 'աղբյուրում կա փոփոխությունների պատմություն')
})

after(async () => {
  await source.close()
  await target.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('Կայքի ամբողջական պատճեն', () => {
  let targetSecret: string | undefined
  let restored: { status: number; body: any }

  it('պատճենը ներառում է օգտատերերը, բայց ոչ կայքի գաղտնի բանալին', async () => {
    const exported = await source.api('GET', '/backup/database')
    assert.equal(exported.status, 200, JSON.stringify(exported.body).slice(0, 300))
    copy = exported.body
    assert.equal(copy.format, 'asue-schedule-database')
    // Առանձին տեսակի ֆայլ է՝ իր ընդլայնմամբ, որ չշփոթվի սովորական JSON պահուստի հետ
    assert.match(exported.headers.get('content-disposition') ?? '', /filename="asue-schedule-full-copy-\d{4}-\d{2}-\d{2}\.asuedb"/)
    assert.equal(exported.headers.get('content-type'), 'application/octet-stream')
    assert.equal(typeof copy.schemaVersion, 'number')

    const path = join(dir, 'inspect.db')
    writeFileSync(path, Buffer.from(copy.sqlite, 'base64'))
    const inside = new DatabaseSync(path)
    assert.equal((inside.prepare('SELECT COUNT(*) AS value FROM users').get() as any).value, count(source.db, 'users'))
    assert.equal((inside.prepare("SELECT COUNT(*) AS value FROM settings WHERE key = 'jwt_secret'").get() as any).value, 0)
    inside.close()
    assert.ok(secretOf(source.db), 'աղբյուր կայքի սեփական բանալին մնում է տեղում')
    assert.ok(!readFileSync(path).includes(JSON.parse(secretOf(source.db)!)), 'բանալին ֆայլի ներսում չկա')
  })

  it('վերականգնումից հետո նոր կայքի բոլոր աղյուսակները նույնն են, ինչ աղբյուրում', async () => {
    targetSecret = secretOf(target.db)
    assert.notDeepEqual(dump(target.db), dump(source.db))

    restored = await target.api('POST', '/backup/database/restore', copy)
    assert.equal(restored.status, 200, JSON.stringify(restored.body))

    const expected = dump(source.db)
    const actual = dump(target.db)
    assert.deepEqual(Object.keys(actual), Object.keys(expected))
    for (const table of Object.keys(expected)) {
      assert.deepEqual(actual[table], expected[table], `«${table}» աղյուսակը տարբերվում է`)
    }
  })

  it('մուտքը այլևս աղբյուր կայքի մուտքանուններով է', async () => {
    const stale = await target.api('GET', '/users')
    assert.equal(stale.status, 401, 'հին կայքի օգտատիրոջ նիստը այլևս չի գործում')
    const old = await target.api('POST', '/auth/login', { username: 'superadmin', password: TARGET_PASSWORD })
    assert.equal(old.status, 401)

    const admin = await target.api('POST', '/auth/login', { username: 'superadmin', password: SOURCE_PASSWORD })
    assert.equal(admin.status, 200, JSON.stringify(admin.body))
    target.token = admin.body.token
    const staff = await target.api('POST', '/auth/login', { username: 'akademik', password: STAFF_PASSWORD })
    assert.equal(staff.status, 200, JSON.stringify(staff.body))
    assert.equal((await target.api('GET', '/users')).status, 200)
  })

  it('նոր կայքի սեփական գաղտնի բանալին պահպանվում է', () => {
    assert.ok(targetSecret)
    assert.equal(secretOf(target.db), targetSecret)
  })

  it('վերականգնումից առաջ պահվում է նախկին բազայի պատճենը', () => {
    assert.ok(restored.body.snapshot, 'պատասխանում կա պատճենի ուղին')
    assert.ok(existsSync(restored.body.snapshot))
  })

  it('ավելի հին կայքի պատճենը վերականգնելիս բազան թարմացվում է ընթացիկ տարբերակի', async () => {
    // #25-ը տվյալների միգրացիա է (խմբերի վերականգնում). առանց դրա գրառման բազան «հին» է
    const OLDER_STEP = 25
    const older = alterCopy(copy, (db) => db.prepare('DELETE FROM schema_migrations WHERE version = ?').run(OLDER_STEP))
    const result = await target.api('POST', '/backup/database/restore', older)
    assert.equal(result.status, 200, JSON.stringify(result.body))
    assert.equal(result.body.schemaVersion, copy.schemaVersion)
    target.token = (await target.api('POST', '/auth/login', { username: 'superadmin', password: SOURCE_PASSWORD })).body.token
    assert.ok(target.db.get('SELECT version FROM schema_migrations WHERE version = ?', OLDER_STEP), 'բաց թողնված քայլը կիրառվել է')
  })

  it('եթե պատճենը չի հաջողվում բերել ընթացիկ տարբերակի, կայքի տվյալները մնում են անփոփոխ', async () => {
    // Կառուցվածքը նոր է, բայց կառուցվածքային վերջին քայլի (#28, revoked_tokens) գրառումը
    // չկա. այդ քայլը երկրորդ անգամ չի կիրառվում (աղյուսակն արդեն կա)
    const broken = alterCopy(copy, (db) => db.prepare('DELETE FROM schema_migrations WHERE version = ?').run(28))
    const before = dump(target.db)
    const rejected = await target.api('POST', '/backup/database/restore', broken)
    assert.equal(rejected.status, 400, JSON.stringify(rejected.body))
    assert.match(rejected.body.message, /չհաջողվեց/)
    assert.deepEqual(dump(target.db), before)
    assert.equal((await target.api('GET', '/users')).status, 200)
  })

  it('ավելի նոր կայքի պատճենը մերժվում է՝ չդիպչելով տվյալներին', async () => {
    const newer = alterCopy(copy, (db) =>
      db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (9999, 'future', '2030-01-01')").run(),
    )
    const lessons = count(target.db, 'lessons')
    const rejected = await target.api('POST', '/backup/database/restore', newer)
    assert.equal(rejected.status, 400, JSON.stringify(rejected.body))
    assert.match(rejected.body.message, /թարմացրեք/)
    assert.equal(count(target.db, 'lessons'), lessons)
    assert.equal((await target.api('GET', '/users')).status, 200, 'նիստը և տվյալները մնացել են')
  })

  it('առանց գործող գլխավոր ադմինի պատճենը մերժվում է', async () => {
    const locked = alterCopy(copy, (db) => db.exec("UPDATE users SET is_active = 0 WHERE role = 'SUPER_ADMIN'"))
    const rejected = await target.api('POST', '/backup/database/restore', locked)
    assert.equal(rejected.status, 400, JSON.stringify(rejected.body))
    assert.match(rejected.body.message, /գլխավոր ադմին/)
  })

  it('վնասված կամ օտար ֆայլը մերժվում է', async () => {
    for (const sqlite of [Buffer.from('սա բազա չէ').toString('base64'), '', 42]) {
      const rejected = await target.api('POST', '/backup/database/restore', { ...copy, sqlite })
      assert.equal(rejected.status, 400, JSON.stringify(rejected.body))
    }
    const wrongFormat = await target.api('POST', '/backup/database/restore', { ...copy, format: 'asue-schedule-backup' })
    assert.equal(wrongFormat.status, 400)
  })

  it('ամբողջական պատճենը հասանելի է միայն գլխավոր ադմինին', async () => {
    const staff = (await target.api('POST', '/auth/login', { username: 'akademik', password: STAFF_PASSWORD })).body.token
    assert.equal((await target.api('GET', '/backup/database', undefined, staff)).status, 403)
    assert.equal((await target.api('POST', '/backup/database/restore', copy, staff)).status, 403)
  })

  it('վերագործարկումից հետո կայքը բացվում է վերականգնված բազայով', async () => {
    const lessons = count(source.db, 'lessons')
    await target.close()
    // Նոր գործարկումը օգտատեր չի ստեղծում. մուտքը աղբյուր կայքի գաղտնաբառով է
    target = await startSite(target.file, SOURCE_PASSWORD)
    assert.equal(count(target.db, 'lessons'), lessons)
    assert.equal(count(target.db, 'users'), count(source.db, 'users'))
  })
})
