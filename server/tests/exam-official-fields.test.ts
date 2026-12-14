import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Պաշտոնական քննագրաֆիկի դաշտերը՝ խումբ, երկու սեմինարավար, երկու լուծարք և
 * քննության ձև։ Ավարտի ժամը և լսարանը պաշտոնական ձևում չկան, ուստի ոչ պարտադիր են։
 */
const SUPER_PASSWORD = 'SuperSecret123'

let baseUrl = ''
let closeApp: () => Promise<void>
let token = ''
let cohortId = ''

const api = async <T = any>(
  method: string,
  path: string,
  options: { body?: unknown } = {},
): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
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

  token = (await api('POST', '/auth/login', { body: { username: 'superadmin', password: SUPER_PASSWORD } })).body.token
  const faculty = (await api('GET', '/faculties')).body[0]
  // Կառուցվածքից դուրս ծրագիր. «1-ին կուրս»-ի նման կուրսերը խմբերը ստանում են
  // ինքնաշխատ (տե՛ս cohort-groups.ts), իսկ այստեղ ստուգվում են ձեռքով տրված խմբերը
  const created = await api('POST', `/faculties/${faculty.id}/cohorts`, { body: { name: 'Փորձնական ծրագիր', kind: 'program' } })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  cohortId = created.body.id

  // Առաջին հոսքին ավելացնում ենք երկու խումբ
  const cohort = (await api('GET', `/cohorts/${cohortId}`)).body
  const streams = cohort.settings.streams.map((stream: any, index: number) =>
    index === 0
      ? { ...stream, groups: [{ id: 'group-1', name: '1-ին' }, { id: 'group-2', name: '2-րդ' }] }
      : stream,
  )
  const saved = await api('PATCH', `/cohorts/${cohortId}`, { body: { settings: { ...cohort.settings, streams } } })
  assert.equal(saved.status, 200, JSON.stringify(saved.body))
})

after(() => closeApp())

const exam = (overrides: Record<string, unknown> = {}) => ({
  subject: 'Ֆինանսների հիմունքներ',
  lecturer: 'Հարությունյան Սիրանուշ',
  date: '2026-12-25',
  startTime: '10:30',
  kind: 'credit',
  ...overrides,
})

describe('Խմբերը կուրսի կարգավորումներում', () => {
  it('պահպանվում են հոսքի ներսում', async () => {
    const cohort = (await api('GET', `/cohorts/${cohortId}`)).body
    const first = cohort.settings.streams[0]
    assert.equal(first.groups.length, 2)
    assert.deepEqual(
      first.groups.map((group: any) => group.name),
      ['1-ին', '2-րդ'],
    )
  })

  it('կրկնվող id-ով խմբերը մերժվում են', async () => {
    const cohort = (await api('GET', `/cohorts/${cohortId}`)).body
    const streams = cohort.settings.streams.map((stream: any, index: number) =>
      index === 0 ? { ...stream, groups: [{ id: 'g', name: 'Ա' }, { id: 'g', name: 'Բ' }] } : stream,
    )
    const response = await api('PATCH', `/cohorts/${cohortId}`, { body: { settings: { ...cohort.settings, streams } } })
    assert.equal(response.status, 400)
  })

  it('առանց խմբերի հոսքը շարունակում է աշխատել', async () => {
    const cohort = (await api('GET', `/cohorts/${cohortId}`)).body
    const other = cohort.settings.streams[1]
    assert.equal(other.groups, undefined)
  })
})

describe('Քննության պաշտոնական դաշտերը', () => {
  it('պահպանվում են ամբողջությամբ', async () => {
    const created = await api('POST', `/cohorts/${cohortId}/exams`, {
      body: exam({
        streamId: 'stream-1',
        groupId: 'group-1',
        assistant: 'Հարությունյան Սիրանուշ',
        assistant2: 'Կարախանյան Սեդա',
        form: 'computer',
        retake1Date: '2027-01-22',
        retake1Time: '12:00',
        retake2Date: '2027-02-05',
        retake2Time: '15:00',
      }),
    })
    assert.equal(created.status, 201, JSON.stringify(created.body))
    const body = created.body
    assert.equal(body.groupId, 'group-1')
    assert.equal(body.assistant, 'Հարությունյան Սիրանուշ')
    assert.equal(body.assistant2, 'Կարախանյան Սեդա')
    assert.equal(body.form, 'computer')
    assert.equal(body.retake1Date, '2027-01-22')
    assert.equal(body.retake1Time, '12:00')
    assert.equal(body.retake2Date, '2027-02-05')
    assert.equal(body.retake2Time, '15:00')
  })

  it('ավարտի ժամը չնշելիս դրվում է սկզբից 2 ժամ հետո', async () => {
    const created = await api('POST', `/cohorts/${cohortId}/exams`, {
      body: exam({ subject: 'Բիզնես էթիկա', date: '2026-12-26', startTime: '09:00' }),
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.endTime, '11:00')
  })

  it('լսարանը ոչ պարտադիր է, քննության ձևը նախնականում բանավոր է', async () => {
    const created = await api('POST', `/cohorts/${cohortId}/exams`, {
      body: exam({ subject: 'Հայոց լեզու', date: '2026-12-27' }),
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.room, '')
    assert.equal(created.body.form, 'oral')
  })

  it('լուծարքի դաշտերը կարող են դատարկ մնալ', async () => {
    const created = await api('POST', `/cohorts/${cohortId}/exams`, {
      body: exam({ subject: 'Ռուսաց լեզու', date: '2026-12-28' }),
    })
    assert.equal(created.body.retake1Date, '')
    assert.equal(created.body.retake2Time, '')
  })

  it('չգոյություն ունեցող խումբը մերժվում է', async () => {
    const response = await api('POST', `/cohorts/${cohortId}/exams`, {
      body: exam({ subject: 'Փորձ', date: '2026-12-29', streamId: 'stream-1', groupId: 'group-404' }),
    })
    assert.equal(response.status, 400)
  })

  it('առանց հոսքի խումբ նշելը մերժվում է', async () => {
    const response = await api('POST', `/cohorts/${cohortId}/exams`, {
      body: exam({ subject: 'Փորձ 2', date: '2026-12-30', groupId: 'group-1' }),
    })
    assert.equal(response.status, 400)
  })

  it('խմբագրելիս դաշտերը թարմացվում են', async () => {
    const created = await api('POST', `/cohorts/${cohortId}/exams`, {
      body: exam({ subject: 'Մաթեմատիկա', date: '2026-12-31', streamId: 'stream-1', groupId: 'group-1', form: 'oral' }),
    })
    const updated = await api('PATCH', `/cohorts/${cohortId}/exams/${created.body.id}`, {
      body: exam({
        subject: 'Մաթեմատիկա',
        date: '2026-12-31',
        streamId: 'stream-1',
        groupId: 'group-2',
        form: 'written',
        retake1Date: '2027-01-26',
        retake1Time: '11:00',
      }),
    })
    assert.equal(updated.status, 200, JSON.stringify(updated.body))
    assert.equal(updated.body.groupId, 'group-2')
    assert.equal(updated.body.form, 'written')
    assert.equal(updated.body.retake1Date, '2027-01-26')
  })
})
