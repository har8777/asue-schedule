import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import { applyGroupRule, groupNumbersOfStream } from '../src/modules/cohorts/cohort-groups.ts'
import { examSubjectKey, examSubjectName } from '../src/modules/exams/exams.plan.ts'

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

describe('Օտար լեզուն քննագրաֆիկում մեկ առարկա է', () => {
  it('անունը գրվում է առանց խմբի կոդի և լեզվի', () => {
    assert.equal(examSubjectName('Մասնագիտական օտար լեզու - 1 (Անգլերեն) /կ7'), 'Մասնագիտական օտար լեզու - 1')
    assert.equal(examSubjectName('Արժեթղթավորում /կ5'), 'Արժեթղթավորում')
    assert.equal(examSubjectName('Հայոց պատմություն-1'), 'Հայոց պատմություն-1')
    assert.equal(
      examSubjectKey('Մասնագիտական օտար լեզու - 1 (գերմաներեն) /կ7'),
      examSubjectKey('Մասնագիտական օտար լեզու-1'),
    )
  })

  it('երեք լեզուն տալիս է մեկ առարկա՝ ամեն խմբի համար մեկ տող', async () => {
    for (const language of ['Անգլերեն', 'գերմաներեն', 'ֆրանսերեն']) {
      await api('POST', `/cohorts/${cohortId}/plan/subjects`, {
        subject: `Մասնագիտական օտար լեզու - 1 (${language}) /կ7`,
        hours: 48,
        semester: 1,
        assessment: 'credit',
      })
    }
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`)
    assert.equal(published.body.createdExams, 3, '3 խումբ՝ 3 տող, ոչ թե 9')
    const rows = (await exams()).filter((exam) => exam.subject.includes('օտար լեզու'))
    assert.equal(rows.length, 3)
    assert.ok(rows.every((exam) => exam.subject === 'Մասնագիտական օտար լեզու - 1'))
  })
})

describe('Դասախոսը՝ դասացուցակից', () => {
  const saveLesson = (streamId: string, slot: string, subject: string, lecturers: string[]) =>
    api('PUT', `/cohorts/${cohortId}/lessons`, {
      day: 'monday',
      slot,
      streamId,
      parts: [{ subject, lecturers, rooms: [] }],
    })

  it('դաս պահպանելիս դատարկ «Դասախոս»-ը լրացվում է այդ հոսքի տողերում', async () => {
    const saved = await saveLesson(streamIds[0]!, '1-2', 'Խմբային առարկա', ['Պետրոսյան Անի'])
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    const rows = (await exams()).filter((exam) => exam.subject === 'Խմբային առարկա')
    const first = rows.filter((exam) => exam.streamId === streamIds[0])
    assert.ok(first.length > 0)
    assert.ok(first.every((exam) => exam.lecturer === 'Պետրոսյան Անի'))
    // Մեկ դասավանդողի դեպքում նա նաև սեմինարավարն է, ինչպես պաշտոնական ձևում
    assert.ok(first.every((exam) => exam.assistant === 'Պետրոսյան Անի'))
    // Մյուս հոսքում այս առարկան դեռ դասացուցակում չկա
    assert.ok(rows.filter((exam) => exam.streamId === streamIds[1]).every((exam) => exam.lecturer === '' && !exam.assistant))
  })

  it('մի քանի դասախոսի դեպքում դաշտը մնում է ընտրության', async () => {
    const saved = await saveLesson(streamIds[1]!, '5-6', 'Խմբային առարկա', ['Գրիգորյան Նարե', 'Սահակյան Դավիթ'])
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    const rows = (await exams()).filter((exam) => exam.subject === 'Խմբային առարկա' && exam.streamId === streamIds[1])
    assert.ok(rows.every((exam) => exam.lecturer === '' && !exam.assistant))
  })

  it('լրացված տողը չի փոխվում', async () => {
    const before = (await exams()).find((exam) => exam.lecturer === 'Հարությունյան Սիրանուշ')
    await saveLesson(before.streamId, '3-4', before.subject, ['Ուրիշ Դասախոս'])
    const after = (await exams()).find((exam) => exam.id === before.id)
    assert.equal(after.lecturer, 'Հարությունյան Սիրանուշ')
  })
})

describe('Պլանից հանված առարկան', () => {
  it('հաստատումից առաջ երևում է, թե քանի տող կա քննագրաֆիկում', async () => {
    await api('POST', `/cohorts/${cohortId}/plan/subjects/delete`, { subject: 'Նոր առարկա', semester: 1 })
    const preview = await api('GET', `/cohorts/${cohortId}/plan/publish-preview`)
    assert.equal(preview.status, 200, JSON.stringify(preview.body))
    assert.deepEqual(preview.body.subjects, ['Նոր առարկա'])
    assert.equal(preview.body.rows, streamIds.length)
  })

  it('լռելյայն տողերը պահպանվում են', async () => {
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`)
    assert.equal(published.body.removedExams, 0)
    assert.ok((await exams()).some((exam) => exam.subject === 'Նոր առարկա'))
  })

  it('«ջնջել» ընտրելիս հանվում են միայն այդ առարկայի տողերը', async () => {
    const before = (await exams()).length
    await api('POST', `/cohorts/${cohortId}/plan/subjects/delete`, { subject: 'Բիզնես էթիկա', semester: 1 })
    const rows = (await api('GET', `/cohorts/${cohortId}/plan/publish-preview`)).body.rows
    assert.ok(rows > 0)
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`, { removedExams: 'delete' })
    assert.equal(published.body.removedExams, rows)
    const list = await exams()
    assert.equal(list.length, before - rows)
    assert.ok(!list.some((exam) => exam.subject === 'Բիզնես էթիկա'))
    assert.ok(list.some((exam) => exam.subject === 'Կառավարման տեսություն'))
  })
})

describe('Քննագրաֆիկի մաքրում', () => {
  it('կուրսի մաքրումը ջնջում է տողերը, բայց ոչ էջը, հոսքերը և խմբերը', async () => {
    const before = (await api('GET', `/cohorts/${cohortId}`)).body
    const count = (await exams()).length
    assert.ok(count > 0)
    const cleared = await api('DELETE', `/cohorts/${cohortId}/exams`)
    assert.equal(cleared.status, 200, JSON.stringify(cleared.body))
    assert.equal(cleared.body.removed, count)
    assert.equal((await exams()).length, 0)
    const after = (await api('GET', `/cohorts/${cohortId}`)).body
    assert.deepEqual(after.settings.streams, before.settings.streams)
  })

  it('ֆակուլտետի մաքրումը ջնջում է բոլոր կուրսերի տողերը', async () => {
    const faculty = (await api('GET', '/faculties')).body[0]
    const [first, second] = faculty.cohorts
    const row = { subject: 'Փորձնական', lecturer: '', kind: 'exam', form: 'oral' }
    for (const cohort of [first, second]) {
      const created = await api('POST', `/cohorts/${cohort.id}/exams`, { ...row, streamId: cohort.settings.streams[0].id })
      assert.equal(created.status, 201, JSON.stringify(created.body))
    }
    const cleared = await api('DELETE', `/faculties/${faculty.id}/exams`)
    assert.equal(cleared.status, 200, JSON.stringify(cleared.body))
    assert.deepEqual(cleared.body, { removed: 2, cohorts: 2 })
    const after = (await api('GET', '/faculties')).body[0]
    assert.equal(after.cohorts.length, faculty.cohorts.length, 'Էջերը մնում են')
  })

  it('առանց մուտքի և ուրիշ ֆակուլտետի ադմինին չի թույլատրվում', async () => {
    const saved = token
    token = ''
    assert.equal((await api('DELETE', `/cohorts/${cohortId}/exams`)).status, 401)
    token = saved
    const faculties = (await api('GET', '/faculties')).body
    const created = await api('POST', '/users', {
      username: 'other-faculty-admin',
      password: 'OtherAdmin12345',
      displayName: 'Ուրիշ ադմին',
      role: 'ADMIN',
      facultyId: faculties[1].id,
    })
    assert.equal(created.status, 201, JSON.stringify(created.body))
    token = (await api('POST', '/auth/login', { username: 'other-faculty-admin', password: 'OtherAdmin12345' })).body.token
    assert.equal((await api('DELETE', `/cohorts/${cohortId}/exams`)).status, 403)
    assert.equal((await api('DELETE', `/faculties/${faculties[0].id}/exams`)).status, 403)
    token = saved
  })
})
