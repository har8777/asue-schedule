/**
 * UI ծխախոտի թեստ (ոչ թեստային շրջանակում)։
 *
 * Բացում է կայքի հիմնական էջերը իրական զննարկիչում (Chrome), հավաքում
 * կոնսոլի սխալները, ձախողված ցանցային հարցումները և պահում էկրանի նկարները։
 *
 * Գործարկում. node tools/ui-smoke.mjs [baseUrl]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.argv[2] ?? 'http://127.0.0.1:4100'
const OUT = new URL('../.ui/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'hy-AM' })
const page = await context.newPage()

let problems = []
page.on('console', (message) => {
  if (message.type() === 'error') problems.push(`console: ${message.text()}`)
})
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
page.on('requestfailed', (request) => problems.push(`requestfailed: ${request.url()} ${request.failure()?.errorText}`))
page.on('response', (response) => {
  if (response.status() >= 400 && !response.url().includes('/api/v1/auth/me')) {
    problems.push(`http ${response.status()}: ${response.url()}`)
  }
})

const faculties = await (await fetch(`${BASE}/api/v1/faculties`)).json()
const cohortId = faculties?.[0]?.cohorts?.[0]?.id

const targets = [
  ['home-desktop', '/'],
  ['login', '/login'],
  ['lecturers', '/lecturers'],
  ['schedule-official', `/schedule/${cohortId}`],
  ['schedule-weekly', `/schedule/${cohortId}?view=week`],
  ['schedule-days', `/schedule/${cohortId}?view=days`],
  ['exams', `/schedule/${cohortId}/exams`],
  ['not-found', '/no-such-page'],
]

for (const [name, path] of targets) {
  problems = []
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  const title = await page.title()
  const text = (await page.locator('body').innerText()).slice(0, 120).replace(/\s+/g, ' ')
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: false })
  console.log(`\n== ${name} ${path}\n   title="${title}" text="${text}"`)
  if (problems.length) console.log('   ' + problems.join('\n   '))
}

// Բջջային տեսք
await page.setViewportSize({ width: 390, height: 844 })
problems = []
await page.goto(`${BASE}/${`schedule/${cohortId}`}`, { waitUntil: 'networkidle' })
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}mobile-schedule.png`, fullPage: false })
console.log(`\n== mobile-schedule ${problems.length ? problems.join(' | ') : 'ok'}`)

await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await page.screenshot({ path: `${OUT}mobile-home.png`, fullPage: false })

writeFileSync(`${OUT}summary.json`, JSON.stringify({ base: BASE, cohortId, at: new Date().toISOString() }, null, 2))
await browser.close()
