/**
 * Կայքի գործարկիչ։
 *
 * Աշխատում է ներկառուցված Node.js-ով (`runtime\node.exe`), ուստի առանձին
 * տեղադրում պետք չէ։ Բոլոր տեքստերը Unicode են, իսկ .cmd ֆայլերը՝ մաքուր
 * ASCII, որ Windows-ի cmd-ը չկոտրվի ոչ լատինատառից, ոչ ցանցային ճանապարհից։
 *
 * Օգտագործում.
 *   node tools/start.mjs             → սերվեր + զննարկիչ
 *   node tools/start.mjs --no-open   → միայն սերվեր
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SERVER_DIR = join(ROOT, 'server')
const NODE_EXE = process.execPath
const shouldOpenBrowser = !process.argv.includes('--no-open')

const line = '─'.repeat(45)
console.log('')
console.log('  ՀՊՏՀ դասացուցակ')
console.log('  ' + line)

if (!existsSync(join(ROOT, 'dist', 'index.html'))) {
  console.error('  Կայքի կառուցված տարբերակը չի գտնվել՝ dist\\index.html')
  console.error('  Բացեք README.md-ի «Միացում» բաժինը։')
  process.exit(1)
}

/** `server/.env`-ը կարդում ենք ինքներս, որ ցանցային ճանապարհից էլ աշխատի։ */
const readEnvFile = (file) => {
  if (!existsSync(file)) return {}
  const values = {}
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const row = raw.trim()
    if (!row || row.startsWith('#')) continue
    const index = row.indexOf('=')
    if (index <= 0) continue
    values[row.slice(0, index).trim()] = row.slice(index + 1).trim()
  }
  return values
}

const fromFile = readEnvFile(join(SERVER_DIR, '.env'))
for (const [key, value] of Object.entries(fromFile)) {
  if (process.env[key] === undefined) process.env[key] = value
}
// Բացակայող պարտադիր արժեքների համար օգտագործում ենք անվտանգ նախնականները։
process.env.NODE_ENV ??= 'production'
process.env.PORT ??= '4000'
process.env.DATABASE_FILE ??= './data/schedule.db'
process.env.CLIENT_DIST_DIR ??= '../dist'

const port = process.env.PORT
console.log(`  Կայք՝      http://localhost:${port}`)
console.log(`  Ցանցում՝   http://${process.env.COMPUTERNAME ?? '<այս համակարգչի IP-ն>'}:${port}`)
console.log('  Կանգնեցնել՝ Ctrl+C կամ պատուհանը փակելը')
console.log('')

if (shouldOpenBrowser) {
  spawn('cmd', ['/c', 'start', '', `http://localhost:${port}`], { stdio: 'ignore', windowsHide: true }).unref()
}

// Եթե պորտը զբաղված է (օր.՝ կայքն արդեն միացված է), ցույց ենք տալիս հասկանալի
// հաղորդագրություն՝ Node-ի «EADDRINUSE» stack trace-ի փոխարեն։
const isPortFree = (value) =>
  new Promise((resolve) => {
    const probe = createServer()
    probe.once('error', () => resolve(false))
    probe.once('listening', () => probe.close(() => resolve(true)))
    probe.listen(Number(value), process.env.HOST ?? '0.0.0.0')
  })

if (!(await isPortFree(port))) {
  console.error(`  Պորտ ${port}-ը զբաղված է։`)
  console.error(`  Երևի կայքն արդեն միացված է՝ բացեք http://localhost:${port}`)
  console.error('  Կամ փոխեք PORT-ը server\\.env ֆայլում և նորից միացրեք։')
  process.exit(1)
}

// Սերվերն աշխատում է server/ պանակից, որովհետև բազայի ճանապարհը հարաբերական է։
process.chdir(SERVER_DIR)
process.env.NODE_NO_WARNINGS ??= '1'
await import('../server/src/main.ts')
