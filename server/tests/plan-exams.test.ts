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
    // Կարգավորումների պատուհանը հոսքերը ուղարկում է առանց խմբերի. պահպանելիս
    // կառուցվածքի կուրսը («Կառավարում», 1-ին կուրս) ստանում է իր 8 խումբը
    const cohort = (await api('GET', `/cohorts/${cohortId}`)).body
    const plain = cohort.settings.streams.map((stream: any) => ({ id: stream.id, name: stream.name }))
    const updated = await api('PATCH', `/cohorts/${cohortId}`, { settings: { ...cohort.settings, streams: plain } })
    assert.equal(updated.status, 200, JSON.stringify(updated.body))
    assert.deepEqual(
      updated.body.cohort.settings.streams.map((stream: any) => stream.groups.map((group: any) => group.name)),
      [['1-ին', '2-րդ'], ['3-րդ', '4-րդ'], ['5-րդ', '6-րդ'], ['7-րդ', '8-րդ']],
    )

    await api('POST', `/cohorts/${cohortId}/plan/subjects`, { subject: 'Խմբային առարկա', hours: 32, semester: 1, assessment: 'exam' })
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`)
    // 8 խումբ՝ ամեն հոսքում երկուսը
    const rows = (await exams()).filter((exam) => exam.subject === 'Խմբային առարկա')
    assert.equal(rows.length, 8)
    assert.ok(rows.every((exam) => exam.groupId))
    assert.equal(rows.filter((exam) => exam.streamId === streamIds[0]).length, 2)
    assert.equal(rows.filter((exam) => exam.streamId === streamIds[1]).length, 2)
    assert.equal(published.body.createdExams, 8, 'Արդեն քննագրաֆիկում եղած առարկաները չեն կրկնվում')

    // Կրկին պահպանելիս խմբերը չեն կորչում և չեն փոխում իրենց id-ները
    const again = await api('PATCH', `/cohorts/${cohortId}`, { settings: { ...cohort.settings, streams: plain } })
    assert.deepEqual(again.body.cohort.settings.streams, updated.body.cohort.settings.streams)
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
    assert.equal(published.body.createdExams, 8, '8 խումբ՝ 8 տող, ոչ թե 24')
    const rows = (await exams()).filter((exam) => exam.subject.includes('օտար լեզու'))
    assert.equal(rows.length, 8)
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

  it('առաջին դասախոսը գրվում է «Դասախոս», երկրորդը՝ «Սեմինարավար» սյունակում', async () => {
    const saved = await saveLesson(streamIds[1]!, '5-6', 'Խմբային առարկա', ['Գրիգորյան Նարե', 'Սահակյան Դավիթ'])
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    const rows = (await exams()).filter((exam) => exam.subject === 'Խմբային առարկա' && exam.streamId === streamIds[1])
    assert.ok(rows.length > 0)
    assert.ok(rows.every((exam) => exam.lecturer === 'Գրիգորյան Նարե' && exam.assistant === 'Սահակյան Դավիթ'))
  })

  it('«առաջինը» որոշվում է դասացուցակի կարգով՝ օր, հետո դասաժամ', async () => {
    // Ավելի ուշ դասաժամի դասը պահպանվում է առաջինը, բայց դասացուցակում երկրորդն է
    const late = await saveLesson(streamIds[3]!, '7-8', 'Կարգի ստուգում', ['Ուշ Դասախոս'])
    assert.equal(late.status, 200, JSON.stringify(late.body))
    const early = await saveLesson(streamIds[3]!, '1-2', 'Կարգի ստուգում', ['Վաղ Դասախոս'])
    assert.equal(early.status, 200, JSON.stringify(early.body))

    // 64 ժամ՝ շաբաթական երկու մուտք, որքան դաս դրված է դասացուցակում
    await api('POST', `/cohorts/${cohortId}/plan/subjects`, { subject: 'Կարգի ստուգում', hours: 64, semester: 1, assessment: 'credit' })
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`)
    assert.equal(published.status, 200, JSON.stringify(published.body))
    const rows = (await exams()).filter((exam) => exam.subject === 'Կարգի ստուգում' && exam.streamId === streamIds[3])
    assert.ok(rows.length > 0)
    assert.ok(rows.every((exam) => exam.lecturer === 'Վաղ Դասախոս' && exam.assistant === 'Ուշ Դասախոս'))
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

describe('Խմբերը՝ կուրսը ստեղծելիս', () => {
  const groupNames = (cohort: any): string[][] =>
    cohort.settings.streams.map((stream: any) => (stream.groups ?? []).map((group: any) => group.name))

  it('ջնջված և նորից ստեղծված կուրսը միանգամից ստանում է իր խմբերը', async () => {
    const faculty = (await api('GET', '/faculties')).body.find((item: any) => item.id === 'marketing')
    const old = faculty.cohorts.find((cohort: any) => cohort.name === '1-ին կուրս')
    assert.equal((await api('DELETE', `/cohorts/${old.id}`)).status, 204)

    const created = await api('POST', '/faculties/marketing/cohorts', { name: '1-ին կուրս', kind: 'year' })
    assert.equal(created.status, 201, JSON.stringify(created.body))
    // Մարքեթինգ, 1-ին կուրս՝ 7 խումբ. վերջին հոսքը կենտ է
    assert.deepEqual(groupNames(created.body), [['1-ին', '2-րդ'], ['3-րդ', '4-րդ'], ['5-րդ', '6-րդ'], ['7-րդ']])
  })

  it('կառուցվածքից դուրս կուրսը (հեռակա կամ անծանոթ անվանում) խմբեր չի ստանում', async () => {
    const partTime = await api('POST', '/faculties/marketing/cohorts', { name: 'Հեռակա 1-ին կուրս', kind: 'year', studyForm: 'part_time' })
    assert.equal(partTime.status, 201, JSON.stringify(partTime.body))
    assert.deepEqual(groupNames(partTime.body), [[], [], [], []])

    const other = await api('POST', '/faculties/marketing/cohorts', { name: 'Նոր ծրագիր', kind: 'program' })
    assert.deepEqual(groupNames(other.body), [[], [], [], []])
  })
})

describe('Մեկ օր հանգիստ՝ նույն հոսքի նույն առարկայի համար', () => {
  const SUBJECT = 'Հանգստի ստուգում'
  let groups: string[] = []
  let firstId = ''
  const row = (overrides: Record<string, unknown> = {}) => ({
    subject: SUBJECT,
    lecturer: '',
    kind: 'credit',
    form: 'oral',
    streamId: streamIds[0],
    groupId: groups[0],
    date: '2027-01-15',
    startTime: '09:00',
    ...overrides,
  })

  it('նույն հոսքում նույն առարկան չի նշանակվում նախորդ և հաջորդ օրը', async () => {
    const cohort = (await api('GET', `/cohorts/${cohortId}`)).body
    groups = cohort.settings.streams[0].groups.map((group: any) => group.id)
    const first = await api('POST', `/cohorts/${cohortId}/exams`, row())
    assert.equal(first.status, 201, JSON.stringify(first.body))
    firstId = first.body.id

    for (const date of ['2027-01-14', '2027-01-16']) {
      const rejected = await api('POST', `/cohorts/${cohortId}/exams`, row({ groupId: groups[1], date }))
      assert.equal(rejected.status, 400, `${date}: ${JSON.stringify(rejected.body)}`)
      assert.match(rejected.body.message, /մեկ օր հանգիստ/)
      assert.match(rejected.body.message, /15\.01\.2027/)
    }
  })

  it('նույն օրը և մեկ օր ընդմիջումով թույլատրվում է', async () => {
    const sameDay = await api('POST', `/cohorts/${cohortId}/exams`, row({ groupId: groups[1] }))
    assert.equal(sameDay.status, 201, JSON.stringify(sameDay.body))
    const later = await api('POST', `/cohorts/${cohortId}/exams`, row({ groupId: null, date: '2027-01-17' }))
    assert.equal(later.status, 201, JSON.stringify(later.body))
  })

  it('ուրիշ հոսքին և ուրիշ առարկային կանոնը չի վերաբերում', async () => {
    const otherStream = await api('POST', `/cohorts/${cohortId}/exams`, row({ streamId: streamIds[1], groupId: null, date: '2027-01-16' }))
    assert.equal(otherStream.status, 201, JSON.stringify(otherStream.body))
    const otherSubject = await api('POST', `/cohorts/${cohortId}/exams`, row({ subject: 'Ուրիշ առարկա', date: '2027-01-16' }))
    assert.equal(otherSubject.status, 201, JSON.stringify(otherSubject.body))
  })

  it('լուծարքի օրը նույնպես ստուգվում է', async () => {
    const first = (await exams()).find((exam) => exam.id === firstId)
    const rejected = await api('PATCH', `/cohorts/${cohortId}/exams/${firstId}`, { ...first, retake1Date: '2027-01-16' })
    assert.equal(rejected.status, 400, JSON.stringify(rejected.body))
    const saved = await api('PATCH', `/cohorts/${cohortId}/exams/${firstId}`, { ...first, retake1Date: '2027-01-25' })
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
  })

  it('չփոխվող ամսաթիվը չի խանգարում մյուս վանդակները խմբագրելուն', async () => {
    // Պաշտոնական ֆայլից ներմուծված տողերը կարող են լինել հաջորդող օրերին
    const imported = await api('POST', `/faculties/management/exams/import`, {
      mode: 'append',
      sheets: [
        {
          cohortId,
          rows: [
            { stream: '2-րդ', group: '3-րդ', kind: 'exam', subject: 'Ներմուծված առարկա', lecturer: 'Ա', date: '2027-01-11', startTime: '09:00' },
            { stream: '2-րդ', group: '4-րդ', kind: 'exam', subject: 'Ներմուծված առարկա', lecturer: 'Ա', date: '2027-01-12', startTime: '09:00' },
          ],
        },
      ],
    })
    assert.equal(imported.status, 200, JSON.stringify(imported.body))
    const target = (await exams()).find((exam) => exam.subject === 'Ներմուծված առարկա' && exam.date === '2027-01-12')
    const lecturer = await api('PATCH', `/cohorts/${cohortId}/exams/${target.id}`, { ...target, lecturer: 'Բ', assistant: 'Բ' })
    assert.equal(lecturer.status, 200, JSON.stringify(lecturer.body))
    // Իսկ ամսաթիվը փոխելիս կանոնը գործում է
    const moved = await api('PATCH', `/cohorts/${cohortId}/exams/${target.id}`, { ...lecturer.body, date: '2027-01-10' })
    assert.equal(moved.status, 400, JSON.stringify(moved.body))
  })
})
