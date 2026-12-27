import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import { grantedRoomNames } from '../src/modules/catalog/catalog.service.ts'

/**
 * Լսարանի տրամադրումը ուրիշ ֆակուլտետին. անունը երևում է տիրոջ տառով, իսկ
 * բախումների ստուգումը հասկանում է, որ դա նույն ֆիզիկական սենյակն է։
 */
const SUPER_PASSWORD = 'SuperSecret123'
const ADMIN_PASSWORD = 'AdminPass123'

let baseUrl = ''
let closeApp: () => Promise<void>
let superToken = ''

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
  const log = console.log
  const table = console.table
  console.log = () => {}
  console.table = () => {}
  const { server, db } = await createApp({
    ...APP_CONFIG,
    databaseFile: ':memory:',
    jwtSecret: 'test-secret',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password: SUPER_PASSWORD },
  })
  console.log = log
  console.table = table
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  closeApp = () => new Promise((resolve) => server.close(() => (db.close(), resolve())))
  superToken = (await api('POST', '/auth/login', { body: { username: 'superadmin', password: SUPER_PASSWORD } })).body.token
})

after(async () => {
  await closeApp()
})

describe('Տրամադրված լսարանի անունը', () => {
  const grant = (id: string, owner: string, room: string) =>
    ({
      id,
      roomItemId: `item-${id}`,
      toFacultyId: 'accounting',
      ownerFacultyId: 'x',
      ownerFacultyShortName: owner,
      ownerBuilding: owner,
      isActive: true,
      roomName: room,
      floor: '',
    }) as const

  it('վերցնում է տիրոջ առաջին տառը', () => {
    const names = grantedRoomNames([grant('1', 'Կառավարում', '205'), grant('2', 'Մարքեթինգ', '205'), grant('3', 'Ֆինանսներ', '205')])
    assert.deepEqual([...names.values()], ['Կ205', 'Մ205', 'Ֆ205'])
  })

  it('նույն տառով ֆակուլտետների դեպքում տառերը ավելանում են', () => {
    const names = grantedRoomNames([grant('1', 'Տնտեսագիտություն', '14'), grant('2', 'ՏՏ և տվյալագիտություն', '101')])
    assert.deepEqual([...names.values()], ['Տն14', 'ՏՏ101'])
  })
})

describe('Լսարանի տրամադրում', () => {
  let managementRoomId = ''

  before(async () => {
    const catalog = (await api('GET', '/faculties/management/catalog', { token: superToken })).body
    managementRoomId = catalog.rooms[0].id
  })

  it('գլխավոր ադմինը տրամադրում է, լսարանը երևում է տառով', async () => {
    const granted = await api('POST', '/catalog/room-grants', {
      token: superToken,
      body: { roomItemId: managementRoomId, toFacultyId: 'accounting' },
    })
    assert.equal(granted.status, 200)
    const shared = granted.body.rooms.filter((room: any) => room.grantedFrom)
    assert.equal(shared.length, 1)
    assert.match(shared[0].name, /^Կ/, 'անունը սկսվում է Կառավարման առաջին տառով')
    assert.equal(shared[0].grantedFrom, 'Կառավարում')
  })

  it('ֆակուլտետի ադմինը չի կարող տրամադրել', async () => {
    await api('POST', '/users', {
      token: superToken,
      body: { username: 'acc.admin', displayName: 'acc', password: ADMIN_PASSWORD, role: 'ADMIN', facultyId: 'accounting' },
    })
    const token = (await api('POST', '/auth/login', { body: { username: 'acc.admin', password: ADMIN_PASSWORD } })).body.token
    const denied = await api('POST', '/catalog/room-grants', {
      token,
      body: { roomItemId: managementRoomId, toFacultyId: 'accounting' },
    })
    assert.equal(denied.status, 400)
  })

  it('հետ վերցնելուց հետո լսարանը չի երևում', async () => {
    const revoked = await api('POST', '/catalog/room-grants/delete', {
      token: superToken,
      body: { roomItemId: managementRoomId, toFacultyId: 'accounting' },
    })
    assert.equal(revoked.status, 200)
    assert.equal(revoked.body.rooms.filter((room: any) => room.grantedFrom).length, 0)
  })
})

describe('Տրամադրված լսարանը բախվում է տիրոջ հետ', () => {
  it('նույն ժամին նույն ֆիզիկական սենյակը երկու ֆակուլտետում արգելվում է', async () => {
    const faculties = (await api('GET', '/faculties', { token: superToken })).body
    const management = faculties.find((item: any) => item.id === 'management')
    const accounting = faculties.find((item: any) => item.id === 'accounting')
    const catalog = (await api('GET', '/faculties/management/catalog', { token: superToken })).body
    const room = catalog.rooms[0]

    const granted = await api('POST', '/catalog/room-grants', {
      token: superToken,
      body: { roomItemId: room.id, toFacultyId: 'accounting' },
    })
    assert.equal(granted.status, 200)
    const shownAs = granted.body.rooms.find((item: any) => item.grantedFrom).name

    // Կառավարումը զբաղեցնում է լսարանը
    const own = await api('PUT', `/cohorts/${management.cohorts[0].id}/lessons`, {
      token: superToken,
      body: {
        day: 'monday',
        slot: '1-2',
        streamId: management.cohorts[0].settings.streams[0].id,
        parts: [{ subject: 'Ա', lecturers: [], rooms: [room.name] }],
      },
    })
    assert.equal(own.status, 200, JSON.stringify(own.body))

    // Հաշվապահականը նույն ժամին նույն սենյակը՝ տրամադրված անունով
    const clash = await api('PUT', `/cohorts/${accounting.cohorts[0].id}/lessons`, {
      token: superToken,
      body: {
        day: 'monday',
        slot: '1-2',
        streamId: accounting.cohorts[0].settings.streams[0].id,
        parts: [{ subject: 'Բ', lecturers: [], rooms: [shownAs] }],
      },
    })
    assert.equal(clash.status, 409, 'նույն ֆիզիկական լսարանը պետք է բախում տա')

    // Ուրիշ ժամին խնդիր չկա
    const free = await api('PUT', `/cohorts/${accounting.cohorts[0].id}/lessons`, {
      token: superToken,
      body: {
        day: 'monday',
        slot: '3-4',
        streamId: accounting.cohorts[0].settings.streams[0].id,
        parts: [{ subject: 'Բ', lecturers: [], rooms: [shownAs] }],
      },
    })
    assert.equal(free.status, 200, JSON.stringify(free.body))
  })
})
