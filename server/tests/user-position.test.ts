import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Օգտատիրոջ **անունը** և **պաշտոնը** առանձին դաշտեր են, իսկ պաշտոնյաների
 * ցուցակը պահվում է կարգավորումներում՝ պաշտոնը ինքնաշխատ լրացնելու համար։
 */
const SUPER_PASSWORD = 'SuperSecret123'

let baseUrl = ''
let closeApp: () => Promise<void>
let superToken = ''
let facultyId = ''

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

  const login = await api('POST', '/auth/login', { body: { username: 'superadmin', password: SUPER_PASSWORD } })
  superToken = login.body.token
  facultyId = (await api('GET', '/faculties')).body[0].id
})

after(() => closeApp())

describe('Օգտատիրոջ անունը և պաշտոնը', () => {
  it('պահպանվում են առանձին դաշտերով', async () => {
    const created = await api('POST', '/users', {
      token: superToken,
      body: {
        username: 'zhora.step',
        displayName: 'Ժորա Ստեփանյան',
        position: 'Ակադեմիական կազմի սպասարկման բաժնի պետ',
        password: 'StrongPass123',
        role: 'ADMIN',
        facultyId,
      },
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.displayName, 'Ժորա Ստեփանյան')
    assert.equal(created.body.position, 'Ակադեմիական կազմի սպասարկման բաժնի պետ')
  })

  it('պաշտոնը ոչ պարտադիր է՝ առանց դրա ստեղծվում է դատարկով', async () => {
    const created = await api('POST', '/users', {
      token: superToken,
      body: { username: 'no.position', displayName: 'Անուն Ազգանուն', password: 'StrongPass123', role: 'ADMIN', facultyId },
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.position, '')
  })

  it('պաշտոնը փոխվում է խմբագրելիս և չի կորչում անունը փոխելիս', async () => {
    const users = (await api('GET', '/users', { token: superToken })).body
    const target = users.find((user: any) => user.username === 'zhora.step')

    const renamed = await api('PATCH', `/users/${target.id}`, {
      token: superToken,
      body: { displayName: 'Ժ. Ստեփանյան' },
    })
    assert.equal(renamed.body.position, 'Ակադեմիական կազմի սպասարկման բաժնի պետ')

    const repositioned = await api('PATCH', `/users/${target.id}`, { token: superToken, body: { position: 'Դեկան' } })
    assert.equal(repositioned.body.position, 'Դեկան')
    assert.equal(repositioned.body.displayName, 'Ժ. Ստեփանյան')
  })

  it('պաշտոնը կարելի է մաքրել՝ դատարկ տող ուղարկելով', async () => {
    const users = (await api('GET', '/users', { token: superToken })).body
    const target = users.find((user: any) => user.username === 'zhora.step')
    const cleared = await api('PATCH', `/users/${target.id}`, { token: superToken, body: { position: '' } })
    assert.equal(cleared.body.position, '')
  })

  it('չափազանց երկար պաշտոնը մերժվում է', async () => {
    const response = await api('POST', '/users', {
      token: superToken,
      body: {
        username: 'long.position',
        displayName: 'Անուն',
        position: 'ա'.repeat(101),
        password: 'StrongPass123',
        role: 'ADMIN',
        facultyId,
      },
    })
    assert.equal(response.status, 400)
  })
})

describe('Պաշտոնյաների ցուցակը կարգավորումներում', () => {
  it('նախնականում դատարկ է', async () => {
    const settings = (await api('GET', '/settings')).body
    assert.deepEqual(settings.officials, [])
  })

  it('պահպանվում է և վերադարձվում', async () => {
    const saved = await api('PUT', '/settings', {
      token: superToken,
      body: {
        officials: [
          { name: 'Ժորա Ստեփանյան', position: 'Ակադեմիական կազմի սպասարկման բաժնի պետ' },
          { name: 'Լ. Դանիելյան', position: 'Պրոռեկտոր' },
        ],
      },
    })
    assert.equal(saved.status, 200)
    assert.equal(saved.body.officials.length, 2)
    assert.equal(saved.body.officials[0].position, 'Ակադեմիական կազմի սպասարկման բաժնի պետ')
  })

  it('առանց անվան տողերը բաց են թողնվում, բացատները՝ մաքրվում', async () => {
    const saved = await api('PUT', '/settings', {
      token: superToken,
      body: {
        officials: [
          { name: '  Արամ Արամյան  ', position: '  Դեկան  ' },
          { name: '', position: 'Առանց անվան' },
          { name: '   ', position: '' },
        ],
      },
    })
    assert.equal(saved.body.officials.length, 1)
    assert.deepEqual(saved.body.officials[0], { name: 'Արամ Արամյան', position: 'Դեկան' })
  })

  it('պաշտոնը կարող է դատարկ լինել', async () => {
    const saved = await api('PUT', '/settings', { token: superToken, body: { officials: [{ name: 'Միայն անուն' }] } })
    assert.deepEqual(saved.body.officials[0], { name: 'Միայն անուն', position: '' })
  })

  it('ցուցակը չի փոխվում, երբ դաշտը չի ուղարկվում', async () => {
    const saved = await api('PUT', '/settings', { token: superToken, body: { universityName: 'ՀՊՏՀ' } })
    assert.equal(saved.body.officials.length, 1)
    assert.equal(saved.body.officials[0].name, 'Միայն անուն')
  })

  it('ֆակուլտետի ադմինը չի կարող փոխել ցուցակը', async () => {
    const login = await api('POST', '/auth/login', { body: { username: 'no.position', password: 'StrongPass123' } })
    const response = await api('PUT', '/settings', {
      token: login.body.token,
      body: { officials: [{ name: 'Ուրիշ', position: 'Ուրիշ' }] },
    })
    assert.equal(response.status, 403)
  })
})
