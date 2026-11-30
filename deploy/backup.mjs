#!/usr/bin/env node
/**
 * Բազայի ինքնաշխատ պահուստավորում։
 *
 * Աշխատում է **առանց կայքը կանգնեցնելու**. `VACUUM INTO`-ն SQLite-ի պաշտոնական
 * եղանակն է աշխատող բազայի հետևողական պատճեն ստանալու համար (WAL ֆայլերը
 * պատճենելու կարիք չկա՝ արդյունքը մեկ ամբողջական ֆայլ է)։
 *
 *   node deploy/backup.mjs [բազայի-ուղի] [պահուստների-թղթապանակ] [քանի-օր-պահել]
 *
 * Լռելյայն՝ server/data/schedule.db → server/data/backups/, 14 օր։
 */
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const databaseFile = resolve(process.argv[2] ?? join(projectRoot, 'server', 'data', 'schedule.db'))
const backupDir = resolve(process.argv[3] ?? join(projectRoot, 'server', 'data', 'backups'))
const keepDays = Number(process.argv[4] ?? 14)

const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)

mkdirSync(backupDir, { recursive: true })

// `VACUUM INTO`-ն մերժում է արդեն գոյություն ունեցող ֆայլը, ուստի նույն
// վայրկյանին կրկնվող գործարկումը ստանում է -2, -3 վերջածանց
let target = join(backupDir, `schedule-${stamp}.db`)
for (let attempt = 2; existsSync(target); attempt++) {
  target = join(backupDir, `schedule-${stamp}-${attempt}.db`)
}

const db = new DatabaseSync(databaseFile)
try {
  // Չակերտների ներսում ուղին պաշտպանում ենք SQL-ի կանոններով
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`)
} finally {
  db.close()
}

const sizeMb = (statSync(target).size / 1024 / 1024).toFixed(2)
console.log(`[Պահուստ] ${target} (${sizeMb} ՄԲ)`)

// Հին պահուստների մաքրում
if (Number.isFinite(keepDays) && keepDays > 0) {
  const deadline = Date.now() - keepDays * 24 * 60 * 60 * 1000
  let removed = 0
  for (const name of readdirSync(backupDir)) {
    if (!/^schedule-.*\.db$/.test(name)) continue
    const file = join(backupDir, name)
    if (statSync(file).mtimeMs < deadline) {
      unlinkSync(file)
      removed++
    }
  }
  if (removed > 0) console.log(`[Պահուստ] Ջնջվեց ${removed} հին պատճեն (>${keepDays} օր)`)
}
