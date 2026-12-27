import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Ընտրովի խումբը համարիչում կամ հայտարարում (2026-12-27). 48 ժամը 1,5 մուտք է՝
 * մեկ լրիվ վանդակ և մեկ կես։ Կեսում խումբը նույնպես ընդհանուր է բոլոր հոսքերում,
 * իսկ վանդակի մյուս կեսը ամեն հոսքում մնում է իրենը։
 */
const PASSWORD = 'SuperSecret123'
let baseUrl = ''
let close: () => Promise<void> = async () => undefined
let token = ''
let cohortId = ''
let otherCohortId = ''

const api = async <T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text) as T) : (undefined as T) }
}

const GROUP = [
  { subject: 'Բանկային հաշվապահություն /կ4', lecturers: ['Գասպարյան Անուշ'], rooms: ['101'] },
  { subject: 'Ֆինանսական շուկա /կ4', lecturers: ['Պողոսյան Սուրեն'], rooms: ['311'] },
  { subject: 'Ֆինանսական պլանավորում /կ4', lecturers: ['Գրիգորյան Անի'], rooms: ['317'] },
]
const EMPTY = { subject: '', lecturers: [], rooms: [] }
const MATH = { subject: 'Մաթեմատիկա', lecturers: ['Սարգսյան Արամ'], rooms: ['201'] }
const LAW = { subject: 'Իրավունք', lecturers: ['Մելիքյան Լիլիթ'], rooms: ['202'] }
const inHalf = (parts: object[], half: 1 | 2) => parts.map((part) => ({ ...part, half }))
const NUMERATOR = [...inHalf(GROUP, 1), ...inHalf([EMPTY], 2)]
const DENOMINATOR = [...inHalf([EMPTY], 1), ...inHalf(GROUP, 2)]

const put = (parts: object[], streamId = 'stream-1', slot = '3-4', day = 'monday', id = cohortId) =>
  api('PUT', `/cohorts/${id}/lessons`, { day, slot, streamId, parts })
const cell = async (slot = '3-4', day = 'monday'): Promise<Record<string, any[]>> => {
  const schedule = (await api('GET', `/cohorts/${cohortId}/schedule`)).body
  return Object.fromEntries(
    (schedule.lessons as any[]).filter((l) => l.day === day && l.slot === slot).map((l) => [l.streamId, l.parts]),
  )
}

before(async () => {
  const originalLog = console.log
  console.log = () => {}
  const created = await createApp({
    ...APP_CONFIG,
    databaseFile: ':memory:',
    jwtSecret: 'elective-halves-secret',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password: PASSWORD },
  }).finally(() => (console.log = originalLog))
  await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(created.server.address() as AddressInfo).port}/api/v1`
  close = () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve())))
  token = (await api('POST', '/auth/login', { username: 'superadmin', password: PASSWORD })).body.token
  const finance = (await api('GET', '/faculties')).body.find((f: any) => f.id === 'finance')
  cohortId = finance.cohorts[0].id
  otherCohortId = finance.cohorts[1].id
  for (const { subject } of GROUP) {
    assert.equal((await api('POST', `/cohorts/${cohortId}/plan/subjects`, { subject, hours: 48, semester: 1 })).status, 200)
  }
  assert.equal((await api('POST', `/cohorts/${cohortId}/plan/publish`)).status, 200)
})

after(async () => {
  await close()
})

beforeEach(async () => {
  await api('DELETE', `/cohorts/${cohortId}/lessons`)
  await api('DELETE', `/cohorts/${otherCohortId}/lessons`)
})

describe('Ընտրովի խումբը համարիչ/հայտարարում', () => {
  it('48 ժամ = 1 լրիվ + 1 կես. ավելին չի պահպանվում', async () => {
    assert.equal((await put(GROUP, 'stream-1', '1-2')).status, 200)
    assert.equal((await put(GROUP)).status, 409, 'երկրորդ լրիվ վանդակը գերազանցում է')
    assert.equal((await put(NUMERATOR)).status, 200)
    assert.equal((await put(DENOMINATOR, 'stream-1', '5-6')).status, 409, 'երկրորդ կեսը գերազանցում է')
    const saved = await cell()
    assert.deepEqual(Object.keys(saved).sort(), ['stream-1', 'stream-2', 'stream-3', 'stream-4'])
    for (const parts of Object.values(saved)) assert.deepEqual(parts, NUMERATOR)
  })

  it('մյուս կեսը ամեն հոսքում իրենն է՝ խումբը դնելիս և հանելիս չի կորչում', async () => {
    assert.equal((await put([EMPTY, MATH], 'stream-2')).status, 200)
    assert.equal((await put([...inHalf(GROUP, 1), ...inHalf([LAW], 2)])).status, 200)
    let saved = await cell()
    assert.deepEqual(saved['stream-1'], [...inHalf(GROUP, 1), ...inHalf([LAW], 2)])
    assert.deepEqual(saved['stream-2'], [...inHalf(GROUP, 1), ...inHalf([MATH], 2)])
    assert.deepEqual(saved['stream-3'], NUMERATOR)

    // Մեկ հոսքում խումբը հանելիս հանվում է բոլորից, մյուս կեսերը մնում են
    assert.equal((await put([EMPTY, LAW])).status, 200)
    saved = await cell()
    assert.deepEqual(saved, { 'stream-1': [EMPTY, LAW], 'stream-2': [EMPTY, MATH] })
  })

  it('վանդակը ջնջելիս խումբը ջնջվում է բոլոր հոսքերից, մյուս հոսքի դասը մնում է', async () => {
    await put([EMPTY, MATH], 'stream-2')
    await put(NUMERATOR)
    assert.equal((await api('POST', `/cohorts/${cohortId}/lessons/delete`, { day: 'monday', slot: '3-4', streamId: 'stream-1' })).status, 204)
    assert.deepEqual(await cell(), { 'stream-2': [EMPTY, MATH] })
  })

  it('լրիվ վանդակը դառնում է կես և հակառակը՝ բոլոր հոսքերում', async () => {
    await put(GROUP)
    assert.equal((await put(DENOMINATOR, 'stream-3')).status, 200)
    for (const parts of Object.values(await cell())) assert.deepEqual(parts, DENOMINATOR)
    assert.equal((await put(GROUP, 'stream-2')).status, 200)
    const saved = Object.values(await cell())
    assert.equal(saved.length, 4)
    for (const parts of saved) assert.deepEqual(parts, GROUP)
  })

  it('ուրիշ կուրսի հետ բախվում է միայն նույն կեսում', async () => {
    assert.equal((await put(NUMERATOR)).status, 200)
    const clash = { subject: 'Այլ', lecturers: ['Գրիգորյան Անի'], rooms: [] }
    const other = (parts: object[]) => put(parts, 'stream-1', '3-4', 'monday', otherCohortId)
    assert.equal((await other([clash])).status, 409, 'լրիվ դասը բախվում է')
    assert.equal((await other([clash, EMPTY])).status, 409, 'համարիչը բախվում է')
    assert.equal((await other([EMPTY, clash])).status, 200, 'հայտարարը ազատ է')
    assert.equal((await api('GET', '/reports/conflicts')).body.length, 0)
    // Նույնը՝ երբ խումբն է տեղափոխվում զբաղված կեսը
    const moved = await put(DENOMINATOR)
    assert.equal(moved.status, 409)
    assert.equal(moved.body.details.conflicts[0].locations.every((l: any) => l.partsCount === 2 && l.partIndex === 1), true)
  })

  it('նույն դասախոսը և լսարանը կարող են լինել և՛ համարիչում, և՛ հայտարարում', async () => {
    const same = { subject: 'Իրավունք', lecturers: ['Գրիգորյան Անի'], rooms: ['317'] }
    assert.equal((await put([...inHalf(GROUP, 1), ...inHalf([same], 2)])).status, 200)
    // Երկու տարբեր խմբեր երկու կեսերում՝ նույն մարդկանցով
    const second = GROUP.map((part) => ({ ...part, subject: part.subject.replace('/կ4', '/կ5') }))
    assert.equal((await put([...inHalf(GROUP, 1), ...inHalf(second, 2)])).status, 200)
    assert.equal((await api('GET', '/reports/conflicts')).body.length, 0)
  })

  it('նույն կեսում (կամ լրիվ խմբում) նույն դասախոսը երկու առարկայի մոտ՝ բախում է', async () => {
    const twice = [GROUP[0], { ...GROUP[1], lecturers: GROUP[0].lecturers }]
    assert.equal((await put([...inHalf(twice, 1), ...inHalf([EMPTY], 2)])).status, 409)
    assert.equal((await put(twice)).status, 409)
  })

  it('նույն կուրսի մյուս հոսքի սովորական կեսի հետ բախումը երևում է', async () => {
    await put([EMPTY, MATH], 'stream-2')
    const same = { subject: 'Այլ', lecturers: ['Սարգսյան Արամ'], rooms: [] }
    assert.equal((await put([...inHalf(GROUP, 1), ...inHalf([same], 2)])).status, 409)
    await put(NUMERATOR)
    const occupancy = (await api('GET', `/cohorts/${cohortId}/occupancy?day=monday&slot=3-4&streamId=stream-1`)).body
    assert.deepEqual(occupancy.lecturers.map((o: any) => [o.name, o.partIndex, o.partsCount]), [['Սարգսյան Արամ', 1, 2]])
  })

  it('սխալ ձևերը մերժվում են, ավելորդ նշանը հանվում է', async () => {
    assert.equal((await put([...inHalf(GROUP, 1), ...inHalf([MATH, LAW], 2)])).status, 400)
    assert.equal((await put([...inHalf(GROUP, 1), LAW])).status, 400)
    assert.equal((await put([{ ...MATH, half: 3 }, LAW])).status, 400)
    assert.equal((await put([...inHalf([MATH], 1), ...inHalf([LAW], 2)])).status, 200)
    assert.deepEqual((await cell())['stream-1'], [MATH, LAW])
  })

  it('պահուստը պահպանում է կեսերը', async () => {
    await put(NUMERATOR)
    const backup = (await api('GET', '/backup')).body
    assert.equal((await api('POST', '/backup/restore', backup)).status, 200)
    for (const parts of Object.values(await cell())) assert.deepEqual(parts, NUMERATOR)
  })
})
