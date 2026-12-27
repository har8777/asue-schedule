import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DATA_MIGRATIONS } from '../src/seed/data-migrations.ts'
import { Database } from '../src/core/database/database.ts'

/** Գույքագրումից լսարանների լրացում (միգրացիա #29)՝ միայն ավելացնում է, ոչինչ չի ջնջում։ */
describe('Լսարանները գույքագրումից', () => {
  it('ավելացնում է պակասողները, եղածը չի ջնջում և չի կրկնում', () => {
    const db = new Database(':memory:')
    db.exec(`
      CREATE TABLE faculties (id TEXT PRIMARY KEY);
      CREATE TABLE catalog_items (id TEXT PRIMARY KEY, faculty_id TEXT, type TEXT, name TEXT, floor TEXT, created_at TEXT,
                                  UNIQUE (faculty_id, type, name));
      INSERT INTO faculties VALUES ('finance'), ('marketing');
      INSERT INTO catalog_items VALUES ('a', 'finance', 'room', '317', '', ''), ('b', 'marketing', 'room', '1', '', ''),
                                       ('c', 'marketing', 'room', '303', '', '');
    `)
    const migration = DATA_MIGRATIONS.find((item) => item.name === 'rooms-from-inventory-2026-12-27')
    assert.ok(migration)
    const originalLog = console.log
    console.log = () => {}
    try {
      migration.run(db)
      migration.run(db)
    } finally {
      console.log = originalLog
    }
    const rooms = (facultyId: string) =>
      db.all<{ name: string }>('SELECT name FROM catalog_items WHERE faculty_id = ?', facultyId).map((row) => row.name)
    assert.equal(rooms('finance').length, 29)
    assert.ok(rooms('finance').includes('314'))
    assert.equal(rooms('marketing').length, 25)
    assert.ok(rooms('marketing').includes('1'))
    assert.equal(rooms('marketing').filter((name) => name.includes('303')).length, 1)
    // Չեղած ֆակուլտետի համար ոչինչ չի գրվում
    assert.equal(rooms('it').length, 0)
    db.close()
  })
})
