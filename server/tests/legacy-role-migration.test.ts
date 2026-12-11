import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Database } from '../src/core/database/database.ts'
import { runMigrations } from '../src/core/database/migrations.ts'

/**
 * Հին բազաներում կարող են մնացած լինել այլևս գոյություն չունեցող դերեր
 * (օր.՝ `EDITOR`)։ Միգրացիա #20-ը չպետք է ընկնի դրանց վրա և չպետք է կորցնի
 * հաշիվը։
 */

/** Կառուցում է #19-ի վիճակում գտնվող բազա՝ տրված դերերով։ */
const legacyDatabase = (roles: { username: string; role: string; facultyId: string | null }[]): Database => {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE faculties (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      faculty_id TEXT REFERENCES faculties(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      position TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
    -- Հետագա միգրացիաները դիպչում են այս աղյուսակին, ուստի fixture-ում էլ պետք է լինի
    CREATE TABLE cohorts (id TEXT PRIMARY KEY, faculty_id TEXT NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, settings TEXT NOT NULL DEFAULT '{}');
    CREATE TABLE cohort_exams (
      id TEXT PRIMARY KEY,
      cohort_id TEXT NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
      stream_id TEXT,
      subject TEXT NOT NULL,
      lecturer TEXT NOT NULL,
      room TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      kind TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );
  `)
  db.exec(`INSERT INTO faculties VALUES ('f1', 'Կառավարման')`)
  // Բոլոր նախորդ միգրացիաները համարվում են կիրառված
  for (let version = 1; version <= 19; version++) {
    db.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', version, `old-${version}`, '2026-01-01')
  }
  for (const [index, row] of roles.entries()) {
    db.run(
      `INSERT INTO users (id, username, display_name, password_hash, role, faculty_id, is_active, created_at, updated_at, position)
       VALUES (?, ?, ?, 'hash', ?, ?, 1, '2026-01-01', '2026-01-01', ?)`,
      `u${index}`,
      row.username,
      row.username,
      row.role,
      row.facultyId,
      'Պաշտոն',
    )
  }
  return db
}

describe('Հին դերերով բազայի միգրացիա', () => {
  it('«EDITOR» դերը չի կոտրում միգրացիան և հաշիվը չի կորչում', () => {
    const db = legacyDatabase([
      { username: 'superadmin', role: 'SUPER_ADMIN', facultyId: null },
      { username: 'karavarum', role: 'ADMIN', facultyId: 'f1' },
      { username: 'jor_step', role: 'EDITOR', facultyId: null },
    ])

    runMigrations(db)

    const users = db.all<{ username: string; role: string; permissions: string; faculty_id: string | null; position: string }>(
      'SELECT username, role, permissions, faculty_id, position FROM users ORDER BY username',
    )
    assert.equal(users.length, 3)

    const jora = users.find((user) => user.username === 'jor_step')!
    assert.equal(jora.role, 'ACADEMIC_STAFF', 'հին դերը դառնում է ակադեմիական կազմի բաժին')
    assert.equal(jora.permissions, '[]', 'թույլտվությունները զրո են՝ գլխավոր ադմինը կորոշի')
    assert.equal(jora.faculty_id, null)
    assert.equal(jora.position, 'Պաշտոն', 'պաշտոնը չի կորչում')

    db.close()
  })

  it('ճանաչելի դերերը մնում են անփոփոխ, ֆակուլտետի կապով հանդերձ', () => {
    const db = legacyDatabase([
      { username: 'superadmin', role: 'SUPER_ADMIN', facultyId: null },
      { username: 'finans', role: 'ADMIN', facultyId: 'f1' },
    ])

    runMigrations(db)

    const users = db.all<{ username: string; role: string; faculty_id: string | null }>('SELECT username, role, faculty_id FROM users')
    assert.equal(users.find((user) => user.username === 'superadmin')!.role, 'SUPER_ADMIN')
    const finans = users.find((user) => user.username === 'finans')!
    assert.equal(finans.role, 'ADMIN')
    assert.equal(finans.faculty_id, 'f1', 'ֆակուլտետի ադմինը մնում է իր ֆակուլտետին կապված')

    db.close()
  })

  it('մի քանի անծանոթ դեր միաժամանակ՝ բոլորն էլ անցնում են', () => {
    const db = legacyDatabase([
      { username: 'a', role: 'EDITOR', facultyId: 'f1' },
      { username: 'b', role: 'VIEWER', facultyId: null },
      { username: 'c', role: 'MODERATOR', facultyId: null },
    ])

    runMigrations(db)

    const roles = db.all<{ role: string }>('SELECT DISTINCT role FROM users')
    assert.deepEqual(roles.map((row) => row.role), ['ACADEMIC_STAFF'])
    // Հին ֆակուլտետի կապը մաքրվում է, քանի որ այդ դերը ֆակուլտետի կապված չէ
    assert.equal(db.get<{ faculty_id: string | null }>(`SELECT faculty_id FROM users WHERE username = 'a'`)!.faculty_id, null)

    db.close()
  })
})
