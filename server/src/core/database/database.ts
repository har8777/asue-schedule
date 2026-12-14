import { copyFileSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

export type SqlParam = SQLInputValue

/**
 * node:sqlite-ի բարակ փաթաթում։ Repository-ները կախված են միայն այս դասից,
 * ուստի ապագայում այլ բազայի (օր.՝ PostgreSQL) անցնելը տեղային փոփոխություն է։
 */
export class Database {
  private db: DatabaseSync
  private transactionDepth = 0
  /** Բազայի ֆայլի ուղին (`:memory:`՝ ժամանակավոր բազայի համար)։ */
  readonly filePath: string

  constructor(filePath: string) {
    this.filePath = filePath
    if (filePath !== ':memory:') mkdirSync(dirname(filePath), { recursive: true })
    this.db = Database.open(filePath)
  }

  private static open(filePath: string): DatabaseSync {
    const db = new DatabaseSync(filePath)
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    return db
  }

  /**
   * Բազայի ֆայլը փոխարինում է ուրիշ (արդեն ստուգված և ընթացիկ տարբերակի բերված)
   * ֆայլով՝ առանց սերվերը վերագործարկելու։ Repository-ները պահում են այս օբյեկտը,
   * ոչ թե ներքին կապը, ուստի փոխարինումից հետո աշխատում են նոր ֆայլի հետ։
   *
   * Կատարվում է համաժամանակյա (առանց `await`-ի), ուստի ուրիշ հարցում մեջտեղում
   * չի կարող ընկնել։ Նոր ֆայլը նախ պատճենվում է կողքին և հետո մեկ քայլով
   * վերանվանվում. եթե որևէ բան ձախողվի, նախկին բազան մնում է տեղում։
   */
  replaceFile(sourcePath: string): void {
    if (this.filePath === ':memory:') throw new Error('Ժամանակավոր (հիշողության) բազան ֆայլով չի փոխարինվում')
    if (this.transactionDepth > 0) throw new Error('Բազայի ֆայլը չի փոխարինվում գործարքի ընթացքում')
    const incoming = `${this.filePath}.incoming`
    copyFileSync(sourcePath, incoming)
    this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    this.db.close()
    try {
      renameSync(incoming, this.filePath)
      // Նախկին բազայի օրագրի ֆայլերը նոր ֆայլին չեն վերաբերում
      rmSync(`${this.filePath}-wal`, { force: true })
      rmSync(`${this.filePath}-shm`, { force: true })
    } finally {
      rmSync(incoming, { force: true })
      this.db = Database.open(this.filePath)
    }
  }

  all<T>(sql: string, ...params: SqlParam[]): T[] {
    return this.db.prepare(sql).all(...params) as T[]
  }

  get<T>(sql: string, ...params: SqlParam[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined
  }

  run(sql: string, ...params: SqlParam[]): number {
    return Number(this.db.prepare(sql).run(...params).changes)
  }

  exec(sql: string): void {
    this.db.exec(sql)
  }

  /** Կատարում է ֆունկցիան մեկ գործարքի մեջ (ներդրված կանչերը միանում են արտաքինին)։ */
  transaction<T>(work: () => T): T {
    if (this.transactionDepth > 0) return work()
    this.db.exec('BEGIN IMMEDIATE')
    this.transactionDepth++
    try {
      const result = work()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    } finally {
      this.transactionDepth--
    }
  }

  close(): void {
    this.db.close()
  }
}
