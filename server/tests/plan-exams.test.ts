import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import { applyGroupRule, groupNumbersOfStream } from '../src/modules/cohorts/cohort-groups.ts'

/**
 * Դասացուցակ ↔ քննագրաֆիկ կապը. ուսումնական պլանի «Քննություն» / «Ստուգարք»
 * նշումները հաստատումից հետո դառնում են քննագրաֆիկի տողեր՝ կուրս → հոսք → խումբ։
 */
const SUPER_PASSWORD = 'SuperSecret123'

let baseUrl = ''
let closeApp: () => Promise<void>
let token = ''
let cohortId = ''
let streamIds: string[] = []

const api = async <T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : (undefined as T) }
}

const exams = async (): Promise<any[]> => (await api('GET', `/cohorts/${cohortId}/exams`)).body.exams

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

  token = (await api('POST', '/auth/login', { username: 'superadmin', password: SUPER_PASSWORD })).body.token
  const faculty = (await api('GET', '/faculties')).body[0]
  const cohort = faculty.cohorts[0]
  cohortId = cohort.id
  streamIds = cohort.settings.streams.map((stream: any) => stream.id)
})

after(() => closeApp())

describe('Հոսք → խումբ կանոնը', () => {
  it('N-րդ հոսքի մեջ են (2N−1) և 2N խմբերը', () => {
    assert.deepEqual(groupNumbersOfStream(0, 8), [1, 2])
    assert.deepEqual(groupNumbersOfStream(1, 8), [3, 4])
    assert.deepEqual(groupNumbersOfStream(3, 8), [7, 8])
  })

  it('5 խումբ՝ երկու լրիվ հոսք և մեկ կենտ', () => {
    const streams = applyGroupRule(
      [1, 2, 3, 4].map((n) => ({ id: `stream-${n}`, name: `${n} հոսք` })),
      5,
    )
    assert.deepEqual(
      streams.map((stream) => (stream.groups ?? []).map((group) => group.name)),
      [['1-ին', '2-րդ'], ['3-րդ', '4-րդ'], ['5-րդ'], []],
    )
  })

  it('եղած խումբը պահպանում է իր id-ն', () => {
    const [stream] = applyGroupRule([{ id: 'stream-1', name: '1', groups: [{ id: 'group-7', name: '2-րդ' }] }], 2)
    assert.deepEqual(stream?.groups, [
      { id: 'group-1', name: '1-ին' },
      { id: 'group-7', name: '2-րդ' },
    ])
  })
})

describe('Պլանից քննագրաֆիկ', () => {
  it('ներմուծումը պահում է «Քննություն» / «Ստուգարք» նշումը', async () => {
    const response = await api('POST', '/curriculum/import', {
      mode: 'replace',
      rows: [
        { cohortId, subject: 'Կառավարման տեսություն', hours: 48, semester: 1, assessment: 'exam' },
        { cohortId, subject: 'Բիզնես էթիկա', hours: 32, semester: 1, assessment: 'credit' },
        { cohortId, subject: 'Ֆիզիկական դաստիարակություն', hours: 32, semester: 1 },
        { cohortId, subject: 'Սոցիոլոգիա', hours: 48, semester: 2, assessment: 'exam' },
      ],
    })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    const plan = (await api('GET', `/cohorts/${cohortId}/plan`)).body
    const bySubject = new Map(plan.draft.subjects.map((item: any) => [item.subject, item.assessment]))
    assert.equal(bySubject.get('Կառավարման տեսություն'), 'exam')
    assert.equal(bySubject.get('Բիզնես էթիկա'), 'credit')
    assert.equal(bySubject.get('Ֆիզիկական դաստիարակություն'), undefined)
  })

  it('ժամաքանակը խմբագրելիս նշումը չի կորչում', async () => {
    await api('POST', `/cohorts/${cohortId}/plan/subjects`, { subject: 'Բիզնես էթիկա', hours: 48, semester: 1 })
    const plan = (await api('GET', `/cohorts/${cohortId}/plan`)).body
    const item = plan.draft.subjects.find((subject: any) => subject.subject === 'Բիզնես էթիկա')
    assert.equal(item.hours, 48)
    assert.equal(item.assessment, 'credit')
  })

  it('մինչև հաստատումը քննագրաֆիկը չի փոխվում', async () => {
    assert.equal((await exams()).length, 0)
  })

  it('հաստատումից հետո ընթացիկ կիսամյակի առարկաները հայտնվում են ամեն հոսքի համար', async () => {
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`)
    assert.equal(published.status, 200, JSON.stringify(published.body))
    // 2 առարկա (1-ին կիսամյակ, նշումով) × հոսքերի քանակ. խմբեր դեռ չկան
    assert.equal(published.body.createdExams, 2 * streamIds.length)

    const list = await exams()
    assert.equal(list.length, 2 * streamIds.length)
    const theory = list.filter((exam) => exam.subject === 'Կառավարման տեսություն')
    assert.ok(theory.every((exam) => exam.kind === 'exam'))
    assert.ok(list.filter((exam) => exam.subject === 'Բիզնես էթիկա').every((exam) => exam.kind === 'credit'))
    // Նշում չունեցողը և 2-րդ կիսամյակինը չեն ավելացվում
    assert.ok(!list.some((exam) => exam.subject === 'Ֆիզիկական դաստիարակություն'))
    assert.ok(!list.some((exam) => exam.subject === 'Սոցիոլոգիա'))
    // Դասախոսը, օրն ու ժամը դատարկ են՝ լրացվում են հետո
    assert.ok(list.every((exam) => exam.lecturer === '' && exam.date === '' && exam.startTime === ''))
    assert.deepEqual(new Set(theory.map((exam) => exam.streamId)), new Set(streamIds))
  })

  it('կրկին հաստատելը տողերը չի կրկնում և լրացվածը չի փոխում', async () => {
    const [first] = await exams()
    const filled = await api('PATCH', `/cohorts/${cohortId}/exams/${first.id}`, {
      ...first,
      lecturer: 'Հարությունյան Սիրանուշ',
      date: '2026-12-25',
      startTime: '10:30',
      endTime: undefined,
    })
    assert.equal(filled.status, 200, JSON.stringify(filled.body))

    await api('POST', `/cohorts/${cohortId}/plan/subjects`, { subject: 'Նոր առարկա', hours: 32, semester: 1, assessment: 'credit' })
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`)
    assert.equal(published.body.createdExams, streamIds.length, 'Ավելանում է միայն նոր առարկան')

    const kept = (await exams()).find((exam) => exam.id === first.id)
    assert.equal(kept.lecturer, 'Հարությունյան Սիրանուշ')
    assert.equal(kept.date, '2026-12-25')
  })

  it('դատարկ օրով տողը պահպանվում է առանց բախման ստուգման', async () => {
    const list = await exams()
    const empty = list.find((exam) => exam.date === '')
    const saved = await api('PATCH', `/cohorts/${cohortId}/exams/${empty.id}`, { ...empty, form: 'computer' })
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    assert.equal(saved.body.form, 'computer')
    assert.equal(saved.body.date, '')
  })

  it('խմբեր ունեցող կուրսում տողերը գնում են ըստ խմբերի', async () => {
    const cohort = (await api('GET', `/cohorts/${cohortId}`)).body
    const streams = applyGroupRule(cohort.settings.streams, 3)
    const updated = await api('PATCH', `/cohorts/${cohortId}`, { settings: { ...cohort.settings, streams } })
    assert.equal(updated.status, 200, JSON.stringify(updated.body))

    await api('POST', `/cohorts/${cohortId}/plan/subjects`, { subject: 'Խմբային առարկա', hours: 32, semester: 1, assessment: 'exam' })
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`)
    // 3 խումբ՝ 1-ին հոսքում երկուսը, 2-րդում մեկը. առանց խմբի հոսքերը բաց են թողնվում
    const rows = (await exams()).filter((exam) => exam.subject === 'Խմբային առարկա')
    assert.equal(rows.length, 3)
    assert.ok(rows.every((exam) => exam.groupId))
    assert.equal(rows.filter((exam) => exam.streamId === streamIds[0]).length, 2)
    assert.equal(rows.filter((exam) => exam.streamId === streamIds[1]).length, 1)
    assert.equal(published.body.createdExams, 3, 'Արդեն քննագրաֆիկում եղած առարկաները չեն կրկնվում')
  })

  it('անունը համեմատվում է առանց բացատների և գծիկների', async () => {
    // Քննագրաֆիկում արդեն կա «Խմբային առարկա». պլանում նույնը այլ գրելաձևով
    await api('POST', `/cohorts/${cohortId}/plan/subjects`, { subject: 'Խմբային  առարկա -', hours: 32, semester: 1, assessment: 'exam' })
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`)
    assert.equal(published.body.createdExams, 0)
  })

  it('քննագրաֆիկը վերադարձնում է առարկայի դասախոսներին դասացուցակից', async () => {
    const schedule = (await api('GET', `/cohorts/${cohortId}/exams`)).body
    assert.ok(Array.isArray(schedule.subjectLecturers))
  })
})
