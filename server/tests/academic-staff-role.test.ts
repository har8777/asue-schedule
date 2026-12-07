import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Ակադեմիական կազմի սպասարկման բաժնի դերը՝ **տեսնում է ամեն ինչ, փոխում է
 * միայն բացվածը**։ Թույլտվությունները տալիս և հետ է վերցնում գլխավոր ադմինը։
 */
const SUPER_PASSWORD = 'SuperSecret123'
const STAFF_PASSWORD = 'StaffPass12345'

let baseUrl = ''
let closeApp: () => Promise<void>
let superToken = ''
let staffId = ''
let facultyId = ''
let cohortId = ''

const api = async <T = any>(
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : (undefined as T) }
}

/** Նոր token՝ թույլտվությունները փոխելուց հետո (դրանք token-ում չեն, բայց սեսիան թարմացնում ենք)։ */
const staffToken = async (): Promise<string> =>
  (await api('POST', '/auth/login', { body: { username: 'akademik', password: STAFF_PASSWORD } })).body.token

const setPermissions = async (permissions: string[]): Promise<void> => {
  const response = await api('PATCH', `/users/${staffId}`, { token: superToken, body: { permissions } })
  assert.equal(response.status, 200)
}

before(async () => {
  const originalLog = console.log
  const originalTable = console.table
  console.log = () => {}
  console.table = () => {}
  const { server, db } = await createApp({
    ...APP_CONFIG,
    databaseFile: ':memory:',
    jwtSecret: 'test-secret',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password: SUPER_PASSWORD },
  })
  console.log = originalLog
  console.table = originalTable

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  closeApp = () => new Promise((resolve) => server.close(() => (db.close(), resolve())))

  superToken = (await api('POST', '/auth/login', { body: { username: 'superadmin', password: SUPER_PASSWORD } })).body.token

  const faculties = (await api('GET', '/faculties', { token: superToken })).body
  facultyId = faculties[0].id
  cohortId = faculties[0].cohorts[0].id

  const created = await api('POST', '/users', {
    token: superToken,
    body: {
      username: 'akademik',
      displayName: 'Ժորա Ստեփանյան',
      position: 'Ակադեմիական կազմի սպասարկման բաժնի պետ',
      password: STAFF_PASSWORD,
      role: 'ACADEMIC_STAFF',
    },
  })
  assert.equal(created.status, 201)
  staffId = created.body.id
})

after(() => closeApp())

describe('Նոր դերը՝ ստեղծում և հիմքեր', () => {
  it('ստեղծվում է առանց ֆակուլտետի և առանց թույլտվությունների', async () => {
    const users = (await api('GET', '/users', { token: superToken })).body
    const staff = users.find((user: any) => user.username === 'akademik')
    assert.equal(staff.role, 'ACADEMIC_STAFF')
    assert.equal(staff.facultyId, null)
    assert.deepEqual(staff.permissions, [])
  })

  it('մուտք է գործում և սեսիայում տեսնում է իր թույլտվությունները', async () => {
    const login = await api('POST', '/auth/login', { body: { username: 'akademik', password: STAFF_PASSWORD } })
    assert.equal(login.status, 200)
    assert.deepEqual(login.body.user.permissions, [])
  })

  it('գլխավոր ադմինի սեսիան ունի բոլոր թույլտվությունները', async () => {
    const login = await api('POST', '/auth/login', { body: { username: 'superadmin', password: SUPER_PASSWORD } })
    assert.ok(login.body.user.permissions.includes('PUBLISH'))
    assert.ok(login.body.user.permissions.includes('CONFIRM_PLAN'))
  })
})

describe('Առանց թույլտվության ոչինչ չի կարող փոխել', () => {
  it('տեսնում է բոլոր ֆակուլտետները՝ սևագրերով', async () => {
    const token = await staffToken()
    const faculties = await api('GET', '/faculties', { token })
    assert.equal(faculties.status, 200)
    assert.ok(faculties.body.length > 0)
  })

  it('չի կարող հրապարակել', async () => {
    const token = await staffToken()
    assert.equal((await api('POST', `/faculties/${facultyId}/unpublish`, { token })).status, 403)
  })

  it('չի կարող խմբագրել ուսումնական պլանը', async () => {
    const token = await staffToken()
    const response = await api('POST', `/cohorts/${cohortId}/plan/subjects`, {
      token,
      body: { subject: 'Փորձ', hours: 32, semester: 1 },
    })
    assert.ok(response.status === 400 || response.status === 403, `ստացվեց ${response.status}`)
  })

  it('չի կարող փոխել կարգավորումները', async () => {
    const token = await staffToken()
    assert.equal((await api('PUT', '/settings', { token, body: { universityName: 'Ուրիշ' } })).status, 403)
  })

  it('չի կարող տեսնել օգտատերերին', async () => {
    const token = await staffToken()
    assert.equal((await api('GET', '/users', { token })).status, 403)
  })

  it('չի կարող ներբեռնել պահուստը', async () => {
    const token = await staffToken()
    assert.equal((await api('GET', '/backup', { token })).status, 403)
  })
})

describe('Գլխավոր ադմինը բացում և փակում է թույլտվությունը', () => {
  it('բացելուց հետո կարողանում է հրապարակել, փակելուց հետո՝ ոչ', async () => {
    await setPermissions(['PUBLISH'])
    let token = await staffToken()
    assert.equal((await api('POST', `/faculties/${facultyId}/unpublish`, { token })).status, 200)
    assert.equal((await api('POST', `/faculties/${facultyId}/publish`, { token })).status, 200)

    await setPermissions([])
    token = await staffToken()
    assert.equal((await api('POST', `/faculties/${facultyId}/unpublish`, { token })).status, 403)
  })

  it('պլանը խմբագրելը և հաստատելը առանձին թույլտվություններ են', async () => {
    await setPermissions(['EDIT_PLAN'])
    let token = await staffToken()
    const added = await api('POST', `/cohorts/${cohortId}/plan/subjects`, {
      token,
      body: { subject: 'Փորձնական դասընթաց', hours: 32, semester: 1 },
    })
    assert.equal(added.status, 200)
    // Խմբագրել կարող է, բայց հաստատել՝ ոչ (երթուղու guard-ը տալիս է 403)
    const publishAttempt = await api('POST', `/cohorts/${cohortId}/plan/publish`, { token })
    assert.equal(publishAttempt.status, 403)

    await setPermissions(['EDIT_PLAN', 'CONFIRM_PLAN'])
    token = await staffToken()
    assert.equal((await api('POST', `/cohorts/${cohortId}/plan/publish`, { token })).status, 200)
  })

  it('կարգավորումները բացվում են առանձին', async () => {
    await setPermissions(['MANAGE_SETTINGS'])
    const token = await staffToken()
    assert.equal((await api('PUT', '/settings', { token, body: { academicYear: '2026-2027' } })).status, 200)
    assert.equal((await api('GET', '/backup', { token })).status, 403)
  })
})

describe('Իրավունքի բարձրացումը արգելված է', () => {
  it('«Օգտատերեր» թույլտվությամբ չի կարող ինքն իրեն նոր իրավունք տալ', async () => {
    await setPermissions(['MANAGE_USERS'])
    const token = await staffToken()
    assert.equal((await api('GET', '/users', { token })).status, 200)

    const selfGrant = await api('PATCH', `/users/${staffId}`, { token, body: { permissions: ['PUBLISH', 'MANAGE_USERS'] } })
    assert.equal(selfGrant.status, 403)

    const stillBlocked = await api('POST', `/faculties/${facultyId}/unpublish`, { token: await staffToken() })
    assert.equal(stillBlocked.status, 403)
  })

  it('չի կարող ստեղծել գլխավոր ադմին կամ իր դերով հաշիվ', async () => {
    const token = await staffToken()
    const asSuper = await api('POST', '/users', {
      token,
      body: { username: 'fake.super', displayName: 'Կեղծ', password: 'StrongPass123', role: 'SUPER_ADMIN' },
    })
    assert.equal(asSuper.status, 403)

    const asStaff = await api('POST', '/users', {
      token,
      body: { username: 'fake.staff', displayName: 'Կեղծ', password: 'StrongPass123', role: 'ACADEMIC_STAFF' },
    })
    assert.equal(asStaff.status, 403)
  })

  it('չի կարող փոխել գլխավոր ադմինի հաշիվը', async () => {
    const token = await staffToken()
    const users = (await api('GET', '/users', { token })).body
    const superAdmin = users.find((user: any) => user.role === 'SUPER_ADMIN')
    const response = await api('PATCH', `/users/${superAdmin.id}`, { token, body: { password: 'HackedPass123' } })
    assert.equal(response.status, 403)
  })

  it('բայց կարող է վերականգնել ֆակուլտետի ադմինի գաղտնաբառը', async () => {
    const token = await staffToken()
    const users = (await api('GET', '/users', { token })).body
    const facultyAdmin = users.find((user: any) => user.role === 'ADMIN')
    const response = await api('PATCH', `/users/${facultyAdmin.id}`, { token, body: { password: 'NewFacultyPass1' } })
    assert.equal(response.status, 200)
    const login = await api('POST', '/auth/login', { body: { username: facultyAdmin.username, password: 'NewFacultyPass1' } })
    assert.equal(login.status, 200)
  })
})

describe('Դեր փոխելիս թույլտվությունները մաքրվում են', () => {
  it('ֆակուլտետի ադմին դառնալիս ցուցակը դատարկվում է', async () => {
    await setPermissions(['PUBLISH', 'MANAGE_USERS'])
    const changed = await api('PATCH', `/users/${staffId}`, {
      token: superToken,
      body: { role: 'ADMIN', facultyId },
    })
    assert.equal(changed.status, 200)
    assert.deepEqual(changed.body.permissions, [])

    // Հետ՝ իր դերին
    const back = await api('PATCH', `/users/${staffId}`, { token: superToken, body: { role: 'ACADEMIC_STAFF' } })
    assert.deepEqual(back.body.permissions, [])
  })

  it('անճանաչելի թույլտվությունը մերժվում է', async () => {
    const response = await api('PATCH', `/users/${staffId}`, { token: superToken, body: { permissions: ['ԱՄԵՆ_ԻՆՉ'] } })
    assert.equal(response.status, 400)
  })
})

describe('Ֆակուլտետի ադմինի իրավունքները չեն փոխվել', () => {
  it('նա ոչ մի նոր թույլտվություն չի ստանում', async () => {
    const users = (await api('GET', '/users', { token: superToken })).body
    const facultyAdmin = users.find((user: any) => user.role === 'ADMIN')
    const login = await api('POST', '/auth/login', { body: { username: facultyAdmin.username, password: 'NewFacultyPass1' } })
    assert.deepEqual(login.body.user.permissions, [])
    assert.equal((await api('PUT', '/settings', { token: login.body.token, body: { academicYear: '1999' } })).status, 403)
    assert.equal((await api('GET', '/users', { token: login.body.token })).status, 403)
  })
})
