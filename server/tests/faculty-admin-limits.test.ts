import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Ֆակուլտետի ադմինի սահմանափակումները (2026-12-14).
 * - տեղեկատուում (լսարան, առարկա, դասախոս) չի կարող ավելացնել, ջնջել, ներմուծել,
 *   բայց կարող է դիտել (դասացուցակ կազմելու համար ցուցակները պետք են)
 * - փոփոխությունների պատմությունը նրան հասանելի չէ
 */
const SUPER_PASSWORD = 'SuperSecret123'
const ADMIN_PASSWORD = 'FacultyAdmin123'

let baseUrl = ''
let close: () => Promise<void> = async () => undefined
let superToken = ''
let adminToken = ''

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

before(async () => {
  const originalLog = console.log
  console.log = () => {}
  const created = await createApp({
    ...APP_CONFIG,
    databaseFile: ':memory:',
    jwtSecret: 'limits-secret',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password: SUPER_PASSWORD },
  }).finally(() => (console.log = originalLog))
  await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(created.server.address() as AddressInfo).port}/api/v1`
  close = () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve())))

  superToken = await login('superadmin', SUPER_PASSWORD)
  const user = await api('POST', '/users', {
    token: superToken,
    body: { username: 'limits.admin', displayName: 'Ֆակ. ադմին', password: ADMIN_PASSWORD, role: 'ADMIN', facultyId: 'finance' },
  })
  assert.equal(user.status, 201)
  adminToken = await login('limits.admin', ADMIN_PASSWORD)

  // Մեկ տարր յուրաքանչյուր տեսակից՝ ջնջման փորձերի համար
  for (const [type, name] of [['room', '999'], ['subject', 'Փորձնական առարկա'], ['lecturer', 'Փորձնական Դասախոս']]) {
    assert.equal((await api('POST', '/faculties/finance/catalog', { token: superToken, body: { type, name } })).status, 200)
  }
})

after(async () => {
  await close()
})

const findItem = async (type: 'rooms' | 'subjects' | 'lecturers', name: string) => {
  const catalog = (await api('GET', '/faculties/finance/catalog', { token: superToken })).body
  const item = catalog[type].find((entry: { name: string }) => entry.name === name)
  assert.ok(item, `${name}-ը տեղեկատուում չկա`)
  return item as { id: string }
}

describe('Ֆակուլտետի ադմինը տեղեկատուն չի փոխում', () => {
  for (const type of ['room', 'subject', 'lecturer']) {
    it(`չի կարող ավելացնել՝ ${type}`, async () => {
      const result = await api('POST', '/faculties/finance/catalog', { token: adminToken, body: { type, name: `Նոր ${type} 1` } })
      assert.equal(result.status, 403)
    })
  }

  it('չի կարող ջնջել մեկ տարր', async () => {
    const room = await findItem('rooms', '999')
    assert.equal((await api('DELETE', `/catalog/${room.id}`, { token: adminToken })).status, 403)
    await findItem('rooms', '999')
  })

  it('չի կարող ջնջել խմբով', async () => {
    const subject = await findItem('subjects', 'Փորձնական առարկա')
    const lecturer = await findItem('lecturers', 'Փորձնական Դասախոս')
    const result = await api('POST', '/catalog/delete', {
      token: adminToken,
      body: { itemIds: [subject.id, lecturer.id], facultyId: 'finance' },
    })
    assert.equal(result.status, 403)
    await findItem('subjects', 'Փորձնական առարկա')
  })

  it('չի կարող ներմուծել Excel-ից', async () => {
    const result = await api('POST', '/faculties/finance/catalog/import', {
      token: adminToken,
      body: { type: 'room', rows: [{ name: '888' }] },
    })
    assert.equal(result.status, 403)
  })

  it('կարող է դիտել իր ֆակուլտետի տեղեկատուն', async () => {
    const result = await api('GET', '/faculties/finance/catalog', { token: adminToken })
    assert.equal(result.status, 200)
    assert.ok(result.body.rooms.some((item: { name: string }) => item.name === '999'))
  })

  it('գլխավոր ադմինը շարունակում է ավելացնել և ջնջել', async () => {
    assert.equal(
      (await api('POST', '/faculties/finance/catalog', { token: superToken, body: { type: 'room', name: '777' } })).status,
      200,
    )
    const room = await findItem('rooms', '777')
    assert.equal((await api('DELETE', `/catalog/${room.id}`, { token: superToken })).status, 204)
  })
})

describe('Փոփոխությունների պատմությունը ֆակուլտետի ադմինին հասանելի չէ', () => {
  it('ֆակուլտետի ադմինը ստանում է 403', async () => {
    assert.equal((await api('GET', '/change-log', { token: adminToken })).status, 403)
  })

  it('գլխավոր ադմինը տեսնում է', async () => {
    assert.equal((await api('GET', '/change-log', { token: superToken })).status, 200)
  })
})
