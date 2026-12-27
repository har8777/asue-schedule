import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Լսարանի նշանը (2026-12-27). չնշվածը մնում է տեղեկատուում, բայց
 * «Ազատ լսարաններ»-ում չի երևում (դասի պատուհանը այն չի առաջարկում)։
 */
const PASSWORD = 'SuperSecret123'
let baseUrl = ''
let close: () => Promise<void> = async () => undefined
let token = ''

const api = async <T = any>(method: string, path: string, body?: unknown, auth = token): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text) as T) : (undefined as T) }
}
const login = async (username: string) =>
  (await api('POST', '/auth/login', { username, password: PASSWORD }, '')).body.token as string
const hall = async () =>
  (await api('GET', '/faculties/finance/catalog')).body.rooms.find((item: { name: string }) => item.name === 'Tempus')
const freeRoomNames = async () => {
  const result = await api('GET', '/reports/free-rooms?facultyId=finance&day=monday&slot=1-2')
  assert.equal(result.status, 200)
  return (result.body as { rooms: { name: string }[] }[]).flatMap((floor) => floor.rooms.map((room) => room.name))
}

before(async () => {
  const originalLog = console.log
  console.log = () => {}
  const created = await createApp({
    ...APP_CONFIG,
    databaseFile: ':memory:',
    jwtSecret: 'room-active-secret',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password: PASSWORD },
  }).finally(() => (console.log = originalLog))
  await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(created.server.address() as AddressInfo).port}/api/v1`
  close = () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve())))
  token = await login('superadmin')
  assert.equal((await api('POST', '/faculties/finance/catalog', { type: 'room', name: 'Tempus' })).status, 200)
})

after(async () => {
  await close()
})

describe('Լսարանի նշանը', () => {
  it('նոր լսարանը նշված է, նշանը հանելիս մնում է տեղեկատուում, բայց ազատ լսարաններում չկա', async () => {
    const room = await hall()
    assert.equal(room.isActive, true)
    assert.ok((await freeRoomNames()).includes('Tempus'))
    const updated = await api('PATCH', `/catalog/${room.id}`, { isActive: false })
    assert.equal(updated.status, 200)
    assert.equal((await hall()).isActive, false)
    assert.ok(!(await freeRoomNames()).includes('Tempus'))
  })

  it('պահպանվում է Excel-ով փոխարինելիս և պահուստից վերականգնելիս', async () => {
    const replaced = await api('POST', '/faculties/finance/catalog/import', {
      type: 'room',
      mode: 'replace',
      rows: [{ name: 'Tempus' }, { name: '101' }],
    })
    assert.equal(replaced.status, 200)
    assert.equal((await hall()).isActive, false)
    assert.equal(replaced.body.catalog.rooms.find((item: { name: string }) => item.name === '101').isActive, true)

    const backup = (await api('GET', '/backup')).body
    assert.equal((await api('POST', '/backup/restore', backup)).status, 200)
    assert.equal((await hall()).isActive, false)
  })

  it('«Նշել բոլորը»՝ փոխվում են միայն ուղարկված լսարանները', async () => {
    const rooms = (await api('GET', '/faculties/finance/catalog')).body.rooms as { id: string; name: string }[]
    const only101 = rooms.filter((item) => item.name === '101').map((item) => item.id)
    const off = await api('POST', '/catalog/rooms/active', { itemIds: only101, isActive: false, facultyId: 'finance' })
    assert.equal(off.status, 200)
    const state = Object.fromEntries(off.body.rooms.map((item: { name: string; isActive: boolean }) => [item.name, item.isActive]))
    assert.equal(state['101'], false)

    const on = await api('POST', '/catalog/rooms/active', { itemIds: rooms.map((item) => item.id), isActive: true, facultyId: 'finance' })
    assert.equal(on.status, 200)
    assert.equal(on.body.rooms.length, rooms.length)
    assert.ok(on.body.rooms.every((item: { isActive: boolean }) => item.isActive))
  })

  it('«Նշել բոլորը»՝ մեկ սխալ տարրի դեպքում ոչինչ չի փոխվում', async () => {
    const room = await hall()
    const subject = (await api('POST', '/faculties/finance/catalog', { type: 'subject', name: 'Խառը' })).body.subjects[0]
    const mixed = await api('POST', '/catalog/rooms/active', { itemIds: [room.id, subject.id], isActive: false, facultyId: 'finance' })
    assert.equal(mixed.status, 400)
    assert.equal((await hall()).isActive, true)
    assert.equal((await api('POST', '/catalog/rooms/active', { itemIds: [], isActive: true, facultyId: 'finance' })).status, 400)
  })

  it('ֆակուլտետի ադմինը նշանը չի փոխում, առարկան նշան չունի', async () => {
    const user = { username: 'room.admin', displayName: 'Ադմին', password: PASSWORD, role: 'ADMIN', facultyId: 'finance' }
    assert.equal((await api('POST', '/users', { ...user, permissions: ['ADD_ROOMS'] })).status, 201)
    const room = await hall()
    assert.equal((await api('PATCH', `/catalog/${room.id}`, { isActive: true }, await login('room.admin'))).status, 403)
    const all = { itemIds: [room.id], isActive: false, facultyId: 'finance' }
    assert.equal((await api('POST', '/catalog/rooms/active', all, await login('room.admin'))).status, 403)
    const subject = (await api('POST', '/faculties/finance/catalog', { type: 'subject', name: 'Փորձ' })).body.subjects[0]
    assert.equal((await api('PATCH', `/catalog/${subject.id}`, { isActive: false })).status, 404)
    assert.equal((await api('PATCH', `/catalog/${room.id}`, {})).status, 400)
  })
})
