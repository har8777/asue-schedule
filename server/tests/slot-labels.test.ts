import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Դասացուցակի «Ժամ» վանդակի խմբագրում (2026-12-27).
 * - գրվածքը պահվում է կուրսի համար՝ ըստ օրվա և դասաժամի
 * - փոխում է գլխավոր ադմինը կամ «Դասաժամերի ժամերի փոփոխում» թույլտվությամբ հաշիվը
 * - ֆակուլտետի ադմինը՝ միայն այդ թույլտվությամբ և միայն իր ֆակուլտետում
 */
const SUPER_PASSWORD = 'SuperSecret123'
const PASSWORD = 'SlotLabels123'

let baseUrl = ''
let close: () => Promise<void> = async () => undefined
let superToken = ''
let plainAdminToken = ''
let allowedAdminToken = ''
let financeCohortId = ''
let managementCohortId = ''

const api = async <T = any>(
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text) as T) : (undefined as T) }
}

const login = async (username: string, password: string) => {
  const result = await api('POST', '/auth/login', { body: { username, password } })
  assert.equal(result.status, 200)
  return result.body.token as string
}

const createUser = async (username: string, permissions: string[]) => {
  const created = await api('POST', '/users', {
    token: superToken,
    body: { username, displayName: username, password: PASSWORD, role: 'ADMIN', facultyId: 'finance', permissions },
  })
  assert.equal(created.status, 201)
  return created.body
}

before(async () => {
  const originalLog = console.log
  console.log = () => {}
  const created = await createApp({
    ...APP_CONFIG,
    databaseFile: ':memory:',
    jwtSecret: 'slot-labels-secret',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password: SUPER_PASSWORD },
  }).finally(() => (console.log = originalLog))
  await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(created.server.address() as AddressInfo).port}/api/v1`
  close = () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve())))

  superToken = await login('superadmin', SUPER_PASSWORD)
  await createUser('plain.admin', [])
  const allowed = await createUser('evening.admin', ['EDIT_SLOT_LABELS', 'MANAGE_USERS'])
  // Ֆակուլտետի ադմինին մնում է միայն «Ժամ» վանդակի թույլտվությունը
  assert.deepEqual(allowed.permissions, ['EDIT_SLOT_LABELS'])
  plainAdminToken = await login('plain.admin', PASSWORD)
  allowedAdminToken = await login('evening.admin', PASSWORD)

  const faculties = (await api('GET', '/faculties', { token: superToken })).body
  financeCohortId = faculties.find((f: any) => f.id === 'finance').cohorts[0].id
  managementCohortId = faculties.find((f: any) => f.id === 'management').cohorts[0].id
})

after(async () => {
  await close()
})

const setLabels = (cohortId: string, token: string, body: unknown) =>
  api('PUT', `/cohorts/${cohortId}/slot-labels`, { token, body })

describe('«Ժամ» վանդակի գրվածք', () => {
  it('գլխավոր ադմինը փոխում է միայն նշված օրվա դասաժամերը', async () => {
    const result = await setLabels(financeCohortId, superToken, {
      day: 'monday',
      labels: { '1-2': '  16:00–17:20 ', '3-4': '17:30–18:50' },
    })
    assert.equal(result.status, 200)
    assert.deepEqual(result.body.settings.slotLabels, { monday: { '1-2': '16:00–17:20', '3-4': '17:30–18:50' } })

    // Պահվում է և վերադառնում կուրսի հետ
    const cohort = (await api('GET', `/cohorts/${financeCohortId}`, { token: superToken })).body
    assert.deepEqual(cohort.settings.slotLabels.monday['1-2'], '16:00–17:20')
    assert.equal(cohort.settings.slotLabels.tuesday, undefined)
  })

  it('null-ը, դատարկը կամ համարը վերադարձնում են նախնականը', async () => {
    await setLabels(financeCohortId, superToken, { day: 'monday', labels: { '1-2': null, '3-4': '3-4' } })
    const cohort = (await api('GET', `/cohorts/${financeCohortId}`, { token: superToken })).body
    assert.equal(cohort.settings.slotLabels, undefined)
  })

  it('կուրսի կարգավորումները պահպանելիս գրվածքը չի կորչում', async () => {
    await setLabels(financeCohortId, superToken, { day: 'friday', labels: { '5-6': '19:00–20:20' } })
    const cohort = (await api('GET', `/cohorts/${financeCohortId}`, { token: superToken })).body
    const { slotLabels: _labels, ...settings } = cohort.settings
    const saved = await api('PATCH', `/cohorts/${financeCohortId}`, { token: superToken, body: { settings } })
    assert.equal(saved.status, 200)
    assert.deepEqual(saved.body.cohort.settings.slotLabels, { friday: { '5-6': '19:00–20:20' } })
  })

  it('առանց թույլտվության ֆակուլտետի ադմինը չի կարող փոխել', async () => {
    const result = await setLabels(financeCohortId, plainAdminToken, { day: 'monday', labels: { '1-2': '16:00' } })
    assert.equal(result.status, 403)
  })

  it('թույլտվությամբ ֆակուլտետի ադմինը փոխում է միայն իր ֆակուլտետում', async () => {
    const own = await setLabels(financeCohortId, allowedAdminToken, { day: 'tuesday', labels: { '1-2': '16:00–17:20' } })
    assert.equal(own.status, 200)
    const other = await setLabels(managementCohortId, allowedAdminToken, { day: 'tuesday', labels: { '1-2': '16:00' } })
    assert.equal(other.status, 403)
    // Թույլտվությունը ուրիշ իրավունք չի տալիս
    const users = await api('GET', '/users', { token: allowedAdminToken })
    assert.equal(users.status, 403)
  })

  it('սխալ օրը, դասաժամը կամ երկար տեքստը մերժվում են', async () => {
    assert.equal((await setLabels(financeCohortId, superToken, { day: 'holiday', labels: { '1-2': 'x' } })).status, 400)
    assert.equal((await setLabels(financeCohortId, superToken, { day: 'monday', labels: { '2-3': 'x' } })).status, 400)
    assert.equal(
      (await setLabels(financeCohortId, superToken, { day: 'monday', labels: { '1-2': 'x'.repeat(31) } })).status,
      400,
    )
    // Նստաշրջանային օրը (ամսաթիվ) ընդունվում է
    assert.equal((await setLabels(financeCohortId, superToken, { day: '2026-11-09', labels: { '1-2': '10:00' } })).status, 200)
  })

  it('առանց մուտքի հնարավոր չէ', async () => {
    assert.equal((await setLabels(financeCohortId, '', { day: 'monday', labels: { '1-2': 'x' } })).status, 401)
  })
})
