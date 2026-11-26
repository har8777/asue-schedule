// Գաղտնաբառի վերականգնում՝ առանց տվյալները ջնջելու
// Օգտագործում. node reset-password.cjs            → ցույց է տալիս օգտատերերին
//              node reset-password.cjs <մուտքանուն> <նոր գաղտնաբառ>
const { DatabaseSync } = require('node:sqlite')
const { scryptSync, randomBytes } = require('node:crypto')
const path = require('node:path')
const fs = require('node:fs')

const dbFile = path.join(__dirname, 'server', 'data', 'schedule.db')
if (!fs.existsSync(dbFile)) {
  console.error('Բազան չի գտնվել՝ ' + dbFile)
  console.error('Ֆայլը պետք է դնել նախագծի գլխավոր թղթապանակում (որտեղ package.json-ն է)։')
  process.exit(1)
}
const db = new DatabaseSync(dbFile)
const [username, password] = process.argv.slice(2)

if (!username) {
  console.table(db.prepare('SELECT username, role, faculty_id, is_active FROM users ORDER BY role, username').all())
  process.exit(0)
}
if (!password || password.length < 8) {
  console.error('Նոր գաղտնաբառը պետք է լինի առնվազն 8 նիշ։')
  process.exit(1)
}
const salt = randomBytes(16)
const key = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
const result = db
  .prepare('UPDATE users SET password_hash = ?, is_active = 1 WHERE username = ?')
  .run('scrypt$' + salt.toString('base64') + '$' + key.toString('base64'), username)
console.log(result.changes ? 'Գաղտնաբառը փոխվեց՝ ' + username : 'Այդպիսի մուտքանուն չկա՝ ' + username)
