import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { alignedRows, compactPart, expandPart } from '../../src/modules/schedule/lesson-rows.ts'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Դասի պատուհանի ամեն դաշտ իր տողն ունի (2026-12-27). «317, դատարկ, 314»-ը
 * պահպանելուց հետո էլ մնում է այդպես, և 314-ը կանգնում է երրորդ դասախոսի դիմաց։
 */
const LECTURERS = ['Մարդոյան Աշոտ', 'Ավետիսյան Անահիտ', 'Ղազարյան Լուսինե']

describe('Դաշտերի տողերը (հաճախորդ)', () => {
  it('դատարկ դաշտը պահում է իր տեղը', () => {
    const stored = compactPart({ lecturers: LECTURERS, rooms: ['317', '', '314'] })
    assert.deepEqual(stored, { lecturers: LECTURERS, rooms: ['317', '314'], roomRows: [0, 2] })
    assert.deepEqual(expandPart(stored), { lecturers: LECTURERS, rooms: ['317', '', '314'] })
    assert.deepEqual(alignedRows(stored).map((row) => row.room), ['317', '', '314'])
  })

  it('դատարկը կարող է լինել նաև դասախոսի դաշտը', () => {
    const stored = compactPart({ lecturers: ['', 'Ա'], rooms: ['101', '102'] })
    assert.deepEqual(stored, { lecturers: ['Ա'], rooms: ['101', '102'], lecturerRows: [1] })
    assert.deepEqual(alignedRows(stored), [
      { lecturer: '', room: '101' },
      { lecturer: 'Ա', room: '102' },
    ])
  })

  it('առանց դատարկի ձևը հինն է, հին դասերը՝ տող առ տող', () => {
    assert.deepEqual(compactPart({ lecturers: ['Ա', 'Բ', ''], rooms: ['1', ''] }), { lecturers: ['Ա', 'Բ'], rooms: ['1'] })
    assert.deepEqual(alignedRows({ lecturers: ['Ա'], rooms: ['1', '2'] }), [
      { lecturer: 'Ա', room: '1' },
      { lecturer: '', room: '2' },
    ])
  })
})

describe('Դաշտերի տողերը (սերվեր)', () => {
  let baseUrl = ''
  let close: () => Promise<void> = async () => undefined
  let token = ''
  let cohortId = ''
  const api = async <T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as T) : (undefined as T) }
  }
  const put = (parts: object[], slot = '1-2') =>
    api('PUT', `/cohorts/${cohortId}/lessons`, { day: 'monday', slot, streamId: 'stream-1', parts })
  const stored = async (slot = '1-2') =>
    ((await api('GET', `/cohorts/${cohortId}/schedule`)).body.lessons as any[]).filter((lesson) => lesson.slot === slot)

  before(async () => {
    const originalLog = console.log
    console.log = () => {}
    const created = await createApp({
      ...APP_CONFIG,
      databaseFile: ':memory:',
      jwtSecret: 'lesson-rows-secret',
      clientDistDir: '/nonexistent',
      superAdmin: { username: 'superadmin', password: 'SuperSecret123' },
    }).finally(() => (console.log = originalLog))
    await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${(created.server.address() as AddressInfo).port}/api/v1`
    close = () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve())))
    token = (await api('POST', '/auth/login', { username: 'superadmin', password: 'SuperSecret123' })).body.token
    cohortId = (await api('GET', '/faculties')).body.find((f: any) => f.id === 'finance').cohorts[0].id
  })
  after(async () => {
    await close()
  })

  const PART = { subject: 'Տնտեսագիտություն', lecturers: LECTURERS, rooms: ['317', '314'], roomRows: [0, 2] }

  it('տողի համարը պահվում է, նաև պահուստից հետո', async () => {
    assert.equal((await put([PART])).status, 200)
    assert.deepEqual((await stored())[0].parts, [PART])
    const backup = (await api('GET', '/backup')).body
    assert.equal((await api('POST', '/backup/restore', backup)).status, 200)
    assert.deepEqual((await stored())[0].parts, [PART])
  })

  it('ավելորդ համարները հանվում են, սխալները՝ մերժվում', async () => {
    assert.equal((await put([{ ...PART, roomRows: [0, 1], lecturerRows: [0, 1, 2] }])).status, 200)
    const { roomRows: _roomRows, ...plain } = PART
    assert.deepEqual((await stored())[0].parts, [plain])
    for (const roomRows of [[0], [2, 0], [0, 0], [0, 99], [0, 1.5], 'x']) {
      assert.equal((await put([{ ...PART, roomRows }])).status, 400, JSON.stringify(roomRows))
    }
  })

  it('ընտրովի խմբում՝ լրիվ և կես, համարը հասնում է բոլոր հոսքերին', async () => {
    const group = [
      { ...PART, subject: 'Բանկային հաշվապահություն /կ4' },
      { subject: 'Ֆինանսական շուկա /կ4', lecturers: ['Պողոսյան Սուրեն'], rooms: ['311'] },
    ]
    assert.equal((await put(group, '3-4')).status, 200)
    for (const lesson of await stored('3-4')) assert.deepEqual(lesson.parts[0].roomRows, [0, 2])
    const half = [...group.map((part) => ({ ...part, half: 1 })), { subject: '', lecturers: [], rooms: [], half: 2 }]
    assert.equal((await put(half, '3-4')).status, 200)
    const lessons = await stored('3-4')
    assert.equal(lessons.length, 4)
    for (const lesson of lessons) assert.deepEqual(lesson.parts[0].roomRows, [0, 2])
  })
})
