/**
 * Ադմինի բաժնի ծխախոտի թեստ։
 *
 * Մուտք է գործում որպես գլխավոր ադմին, անցնում է բոլոր ադմին էջերով,
 * հավաքում կոնսոլի սխալները և պահում էկրանի նկարները։
 *
 * Գործարկում. node tools/ui-admin-smoke.mjs <baseUrl> <username> <password>
 */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.argv[2] ?? 'http://127.0.0.1:4000'
const USER = process.argv[3] ?? 'superadmin'
const PASS = process.argv[4]
if (!PASS) {
  console.error('Օգտագործում. node tools/ui-admin-smoke.mjs <baseUrl> <username> <password>')
  process.exit(1)
}

const OUT = new URL('../.ui/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: 'hy-AM' })
const page = await context.newPage()

let problems = []
page.on('console', (message) => {
  if (message.type() === 'error') problems.push(`console: ${message.text()}`)
})
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
page.on('response', (response) => {
  if (response.status() >= 400 && !response.url().includes('/api/v1/auth/me')) {
    problems.push(`http ${response.status()}: ${response.url()}`)
  }
})

const report = (name) => {
  console.log(`\n== ${name}${problems.length ? '\n   ' + problems.join('\n   ') : '   ok'}`)
  problems = []
}

// Մուտք
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
await page.fill('#username', USER)
await page.fill('#password', PASS)
await page.click('button[type=submit]')
await page.waitForURL(/\/admin/, { timeout: 15000 })
await page.waitForTimeout(600)
await page.screenshot({ path: `${OUT}admin-dashboard.png` })
report('login → /admin')

const faculties = await (await fetch(`${BASE}/api/v1/faculties`)).json()
const faculty = faculties?.[0]
const cohortId = faculty?.cohorts?.[0]?.id

const pages = [
  ['admin-exams-index', '/admin/exams'],
  ['admin-schedule-editor', `/admin/schedule/${cohortId}`],
  ['admin-exams', `/admin/schedule/${cohortId}/exams`],
  ['admin-curriculum', '/admin/curriculum'],
  ['admin-conflicts', '/admin/conflicts'],
  ['admin-free-rooms', '/admin/free-rooms'],
  ['admin-change-log', '/admin/change-log'],
  ['admin-catalog', '/admin/catalog'],
  ['admin-faculties', '/admin/faculties'],
  ['admin-users', '/admin/users'],
  ['admin-backup', '/admin/backup'],
  ['admin-settings', '/admin/settings'],
]

for (const [name, path] of pages) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const heading = (await page.locator('h1, h2').first().innerText().catch(() => '?')).replace(/\s+/g, ' ')
  await page.screenshot({ path: `${OUT}${name}.png` })
  console.log(`   heading: ${heading}`)
  report(name)
}

// Խմբագրիչում վանդակի սեղմում → մոդալ
if (cohortId) {
  await page.goto(`${BASE}/admin/schedule/${cohortId}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const cell = page.locator('table td.cursor-pointer, table td[class*="cursor-pointer"]').first()
  if (await cell.count()) {
    await cell.click()
    await page.waitForTimeout(700)
    await page.screenshot({ path: `${OUT}admin-lesson-modal.png` })
    const dialogText = (await page.locator('[role=dialog], .fixed').first().innerText().catch(() => '')).slice(0, 80)
    console.log(`\n== lesson modal: ${dialogText.replace(/\s+/g, ' ')}`)
    report('lesson modal')
  } else {
    console.log('\n== lesson modal: no editable cell found')
  }
}

await browser.close()
