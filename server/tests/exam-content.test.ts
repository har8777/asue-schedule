import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import { DATA_MIGRATIONS } from '../src/seed/data-migrations.ts'
import type { Database } from '../src/core/database/database.ts'

/**
 * Քննագրաֆիկի պարունակության դատարկում և ներմուծում դասացուցակից (2026-12-27).
 * դատարկելիս մնում է կմախքը (կուրս, հոսք, խումբ), իսկ ներմուծելիս առարկաները և
 * «Քննություն/Ստուգարք» նշումը գալիս են պլանից, դասախոսները՝ դասացուցակից։
 */
const PASSWORD = 'SuperSecret123'
let baseUrl = ''
let close: () => Promise<void> = async () => undefined
let token = ''
let database: Database
let cohortId = ''
let otherId = ''

const api = async <T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text) as T) : (undefined as T) }
}
const exams = async (id = cohortId): Promise<any[]> => (await api('GET', `/cohorts/${id}/exams`)).body.exams
const importNow = (id = cohortId) => api('POST', `/cohorts/${id}/exams/from-schedule`)
const clearContent = (id = cohortId) => api('POST', `/cohorts/${id}/exams/clear-content`)
const lesson = (subject: string, lecturers: string[], slot = '1-2', id = cohortId) =>
  api('PUT', `/cohorts/${id}/lessons`, {
    day: 'monday',
    slot,
    streamId: 'stream-1',
    parts: [{ subject, lecturers, rooms: [] }],
  })
const pickRow = ({ id: _id, cohortId: _c, updatedAt: _u, updatedBy: _b, ...rest }: any) => rest

before(async () => {
  const originalLog = console.log
  console.log = () => {}
  const created = await createApp({
    ...APP_CONFIG,
    databaseFile: ':memory:',
    jwtSecret: 'exam-content-secret',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password: PASSWORD },
  }).finally(() => (console.log = originalLog))
  database = created.db
  await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(created.server.address() as AddressInfo).port}/api/v1`
  close = () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve())))
  token = (await api('POST', '/auth/login', { username: 'superadmin', password: PASSWORD })).body.token
  const finance = (await api('GET', '/faculties')).body.find((f: any) => f.id === 'finance')
  cohortId = finance.cohorts[0].id
  otherId = finance.cohorts[1].id
  const rows = [
    { subject: 'Մաթեմատիկա', hours: 64, assessment: 'exam' },
    { subject: 'Ռուսաց լեզու -1', hours: 32, assessment: 'credit' },
    { subject: 'Ֆիզիկական դաստիարակություն -1', hours: 32 },
  ].map((row) => ({ cohortId, semester: 1, ...row }))
  assert.equal((await api('POST', '/curriculum/import', { mode: 'merge', rows })).status, 200)
  assert.equal((await api('POST', `/cohorts/${cohortId}/plan/publish`)).status, 200)
})

after(async () => {
  await close()
})

beforeEach(async () => {
  await api('DELETE', `/cohorts/${cohortId}/lessons`)
  await api('DELETE', `/cohorts/${cohortId}/exams`)
})

describe('Ներմուծել դասացուցակից', () => {
  it('ջնջված քննագրաֆիկը նորից կազմվում է. 2 առարկա × 4 հոսք, դասախոսները՝ դասացուցակից', async () => {
    const saved = await lesson('Մաթեմատիկա', ['Ա Դասախոս', 'Բ Սեմինարավար'])
    assert.equal(saved.status, 200)
    await api('DELETE', `/cohorts/${cohortId}/exams`)
    const result = await importNow()
    assert.equal(result.status, 200)
    assert.deepEqual(result.body, { created: 8, unmarked: ['Ֆիզիկական դաստիարակություն -1'] })
    const rows = await exams()
    assert.equal(rows.filter((row) => row.subject === 'Մաթեմատիկա' && row.kind === 'exam').length, 4)
    assert.equal(rows.filter((row) => row.kind === 'credit').length, 4)
    const own = rows.filter((row) => row.subject === 'Մաթեմատիկա' && row.streamId === 'stream-1')
    assert.ok(own.every((row) => row.lecturer === 'Ա Դասախոս'))
  })

  it('եղած լրացված տողերը չեն փոխվում և չեն կրկնվում', async () => {
    await importNow()
    const [row] = await exams()
    const edited = { ...pickRow(row), date: '2027-01-10', startTime: '10:00', lecturer: 'Ձեռքով Գրված' }
    assert.equal((await api('PATCH', `/cohorts/${cohortId}/exams/${row.id}`, edited)).status, 200)
    assert.equal((await importNow()).body.created, 0)
    const rows = await exams()
    assert.equal(rows.length, 8)
    assert.equal(rows.find((item) => item.id === row.id).lecturer, 'Ձեռքով Գրված')
  })

  it('պլանում նշում չլինելու դեպքում հստակ սխալ է տալիս', async () => {
    const result = await importNow(otherId)
    assert.equal(result.status, 400)
    assert.match(result.body.message, /Քննություն/)
  })

  it('դատարկ քննագրաֆիկը կազմվում է նաև դաս պահպանելիս, լրացվածը՝ ոչ', async () => {
    assert.equal((await exams()).length, 0)
    await lesson('Մաթեմատիկա', ['Ա Դասախոս'])
    assert.equal((await exams()).length, 8)
    // Մեկ առարկան ձեռքով ջնջված է. հաջորդ դասը այն հետ չի բերում
    for (const row of await exams()) {
      if (row.kind === 'credit') await api('DELETE', `/cohorts/${cohortId}/exams/${row.id}`)
    }
    await lesson('Ռուսաց լեզու -1', ['Գ Դասախոս'], '3-4')
    assert.equal((await exams()).length, 4)
  })
})

describe('Դատարկել պարունակությունը', () => {
  it('մնում են միայն հոսքը և խումբը', async () => {
    await lesson('Մաթեմատիկա', ['Ա Դասախոս'])
    const units = (rows: any[]) => rows.map((row) => `${row.streamId}/${row.groupId}`).sort()
    const before = await exams()
    const cleared = await clearContent()
    assert.equal(cleared.status, 200)
    assert.deepEqual(cleared.body, { cleared: 8 })
    const rows = await exams()
    assert.deepEqual(units(rows), units(before))
    const blank = ['subject', 'lecturer', 'assistant', 'assistant2', 'room', 'date', 'startTime', 'endTime', 'retake1Date', 'retake2Date', 'note']
    for (const row of rows) for (const field of blank) assert.equal(row[field], '', field)
    // Ցանկում կուրսը համարվում է դատարկ
    assert.equal((await api('GET', '/exams/summary')).body.some((item: any) => item.cohortId === cohortId), false)
  })

  it('դատարկ կմախքը փոխարինվում է ներմուծվածով, պահուստն էլ այն պահպանում է', async () => {
    await importNow()
    await clearContent()
    const backup = (await api('GET', '/backup')).body
    assert.equal((await api('POST', '/backup/restore', backup)).status, 200)
    assert.equal((await exams()).length, 8)
    assert.equal((await importNow()).body.created, 8)
    const rows = await exams()
    assert.equal(rows.length, 8)
    assert.ok(rows.every((row) => row.subject))
  })

  it('դատարկ տողում առարկան գրվում է, առանց առարկայի՝ ոչ', async () => {
    await importNow()
    await clearContent()
    const [row] = await exams()
    assert.equal((await api('PATCH', `/cohorts/${cohortId}/exams/${row.id}`, { ...pickRow(row), lecturer: 'Ա' })).status, 400)
    assert.equal((await api('PATCH', `/cohorts/${cohortId}/exams/${row.id}`, { ...pickRow(row), subject: 'Նոր' })).status, 200)
  })
})

describe('Ֆինանսների պլանների նշումները', () => {
  it('լրացվում են միայն դատարկները՝ ըստ ֆայլերի', () => {
    const migration = DATA_MIGRATIONS.find((item) => item.version === 31)
    assert.ok(migration?.run)
    const fourth = database.get<{ id: string }>("SELECT id FROM cohorts WHERE faculty_id = 'finance' AND name = '4-րդ կուրս'")
    assert.ok(fourth)
    const subjects = [
      { subject: 'Վարքագծային ֆինանսներ', hours: 48, semester: 1 },
      { subject: 'Python (2-րդ հոսք) /կ6', hours: 64, semester: 1 },
      { subject: 'Բանկային հաշվապահություն /կ4', hours: 48, semester: 1, assessment: 'exam' },
      { subject: 'Անծանոթ առարկա', hours: 48, semester: 1 },
    ]
    const content = JSON.stringify({ subjects, days: [], daySlotStart: {}, slotTimes: {} })
    database.run(
      'INSERT OR REPLACE INTO cohort_plans (cohort_id, draft, published, updated_at) VALUES (?, ?, ?, ?)',
      fourth.id, content, content, '2026-12-27T00:00:00.000Z',
    )
    migration.run(database)
    const row = database.get<{ draft: string; published: string }>('SELECT draft, published FROM cohort_plans WHERE cohort_id = ?', fourth.id)
    for (const raw of [row?.draft, row?.published]) {
      const marks = (JSON.parse(raw ?? '{}').subjects as any[]).map((item) => item.assessment ?? null)
      assert.deepEqual(marks, ['exam', 'credit', 'exam', null])
    }
  })
})
