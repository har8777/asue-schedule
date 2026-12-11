import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import {
  electiveGroupOf,
  electiveStaff,
  groupStaff,
  isFullTimeBachelor,
  isSameAssessment,
  sharesStudents,
} from '../src/modules/exams/exams.rules.ts'

/**
 * Առկա բակալավրիատի քննագրաֆիկի կանոնները.
 * - մեկ օր հանգիստ նույն ուսանողների բոլոր քննությունների միջև,
 * - դասախոսը նույն ժամին՝ միայն նույն հոսքում,
 * - դասախոս / սեմինարավար՝ ըստ հոսքի խմբերի,
 * - ընտրովի առարկաներ՝ նույն օրը նույն ժամին, դասախոսները՝ ըստ հերթականության,
 * - նույն խմբի ստուգարքների միջև առնվազն 30 րոպե։
 */
const SUPER_PASSWORD = 'SuperSecret123'

let baseUrl = ''
let closeApp: () => Promise<void>
let token = ''
let cohortId = ''
let secondCohortId = ''
let secondCohortStreamId = ''
/** Հոսքերի id-ները՝ 1-ինից 4-րդ։ */
let streams: string[] = []
/** Խմբերի id-ները՝ 1-ինից 8-րդ (հոսքում երկուական)։ */
let groups: string[] = []
let partTime: { id: string; streams: string[] } = { id: '', streams: [] }

const api = async <T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : (undefined as T) }
}

const exams = async (id = cohortId): Promise<any[]> => (await api('GET', `/cohorts/${id}/exams`)).body.exams

/** Տող՝ խմբի համարով (1…8). հոսքը որոշվում է խմբից։ `group: 0`՝ հոսքի ընդհանուր տող։ */
const row = (group: number, overrides: Record<string, unknown> = {}) => ({
  subject: 'Առարկա',
  lecturer: '',
  kind: 'exam',
  form: 'oral',
  streamId: streams[Math.floor((Math.max(group, 1) - 1) / 2)],
  groupId: group > 0 ? groups[group - 1] : null,
  startTime: '09:00',
  ...overrides,
})

const create = (body: Record<string, unknown>, id = cohortId) => api('POST', `/cohorts/${id}/exams`, body)
const patch = (exam: any, changes: Record<string, unknown>) =>
  api('PATCH', `/cohorts/${exam.cohortId}/exams/${exam.id}`, { ...exam, ...changes })

const saveLesson = (streamId: string, day: string, slot: string, parts: { subject: string; lecturers: string[] }[]) =>
  api('PUT', `/cohorts/${cohortId}/lessons`, {
    day,
    slot,
    streamId,
    parts: parts.map((part) => ({ ...part, rooms: [] })),
  })

const importRows = (rows: Record<string, unknown>[]) =>
  api('POST', '/faculties/management/exams/import', {
    mode: 'append',
    sheets: [{ cohortId, rows: rows.map((item) => ({ form: 'oral', ...item })) }],
  })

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
  const faculty = (await api('GET', '/faculties/management')).body
  const [first, second] = faculty.cohorts
  assert.equal(first.name, '1-ին կուրս')
  assert.equal(first.studyForm, 'full_time')
  cohortId = first.id
  secondCohortId = second.id
  secondCohortStreamId = second.settings.streams[0].id

  // «Կառավարում», 1-ին կուրս՝ 8 խումբ, ամեն հոսքում երկուսը
  const saved = await api('PATCH', `/cohorts/${cohortId}`, { settings: first.settings })
  assert.equal(saved.status, 200, JSON.stringify(saved.body))
  streams = saved.body.cohort.settings.streams.map((stream: any) => stream.id)
  groups = saved.body.cohort.settings.streams.flatMap((stream: any) => stream.groups.map((group: any) => group.id))
  assert.equal(groups.length, 8)

  const created = await api('POST', '/faculties/management/cohorts', { name: 'Հեռակա փորձնական', kind: 'program', studyForm: 'part_time' })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  partTime = { id: created.body.id, streams: created.body.settings.streams.map((stream: any) => stream.id) }
})

after(() => closeApp())

describe('Կանոնների շրջանակը՝ առկա բակալավրիատ', () => {
  const cohort = (name: string, studyForm: 'full_time' | 'part_time' = 'full_time') => ({ name, studyForm })

  it('առկա ուսուցման բակալավրիատի կուրսը ճանաչվում է', () => {
    assert.equal(isFullTimeBachelor(cohort('1-ին կուրս'), ''), true)
    assert.equal(isFullTimeBachelor(cohort('Սերվիս 2-րդ կուրս'), ''), true)
  })

  it('հեռական և մագիստրատուրան շրջանակից դուրս են', () => {
    assert.equal(isFullTimeBachelor(cohort('Հեռակա 1-ին կուրս', 'part_time'), ''), false)
    assert.equal(isFullTimeBachelor(cohort('Մագիստրատուրա 1-ին կուրս'), ''), false)
    assert.equal(isFullTimeBachelor(cohort('1-ին կուրս'), 'Երեկոյան մագիստրատուրա'), false)
  })

  it('նույն ուսանողները՝ նույն խումբը, հոսքի կամ կուրսի ընդհանուր տողը', () => {
    const unit = (streamId: string | null, groupId: string | null) => ({ streamId, groupId })
    assert.equal(sharesStudents(unit('s1', 'g1'), unit('s1', 'g1')), true)
    assert.equal(sharesStudents(unit('s1', 'g1'), unit('s1', 'g2')), false)
    assert.equal(sharesStudents(unit('s1', null), unit('s1', 'g2')), true)
    assert.equal(sharesStudents(unit('s1', 'g1'), unit('s2', 'g3')), false)
    assert.equal(sharesStudents(unit(null, null), unit('s2', 'g3')), true)
  })
})

describe('Ընտրովի առարկայի ճանաչումը', () => {
  // Առարկայի բանալի → ընտրովի խմբի կոդ՝ պլանից կամ դասացուցակից
  const electives = new Map([
    ['արժեթղթավորում', 'կ5'],
    ['ռիսկերիկառավարում', 'կ5'],
    ['բանկայինգործ', 'կ6'],
  ])

  it('պլանի կամ դասացուցակի «/կN» կոդով առարկան ընտրովի է իր խմբով', () => {
    assert.equal(electiveGroupOf(electives, 'Արժեթղթավորում'), 'կ5')
    assert.equal(electiveGroupOf(electives, 'Բանկային գործ'), 'կ6')
  })

  it('պաշտոնական ֆայլի նշումները նույնպես ընտրովի են՝ անհայտ խմբով', () => {
    for (const subject of [
      'Հարկային վարչարարություն (ընտրովի)',
      'Վարկի կառավարում (ընտրովի հոսք 1)',
      'Ներդրումների վերլուծություն (ընտրովի-1)',
      'Ֆինանսական շուկաներ (ընտ.հ2)',
      'Տվյալագիտություն /Ը/',
    ]) {
      assert.equal(electiveGroupOf(electives, subject), '', subject)
    }
  })

  it('սովորական առարկան ընտրովի չէ', () => {
    assert.equal(electiveGroupOf(electives, 'Մակրոտնտեսագիտություն - 1'), null)
    assert.equal(electiveGroupOf(electives, 'Ընտրական իրավունք'), null)
    assert.equal(electiveGroupOf(electives, 'Մարքեթինգ (PR)'), null)
  })

  it('նույն ստուգումն են նույն առարկան և նույն ընտրովի խմբի տարբերակները', () => {
    assert.equal(isSameAssessment(electives, 'Մակրոտնտեսագիտություն - 1', 'Մակրոտնտեսագիտություն-1'), true)
    assert.equal(isSameAssessment(electives, 'Արժեթղթավորում', 'Ռիսկերի կառավարում'), true)
    assert.equal(isSameAssessment(electives, 'Արժեթղթավորում', 'Բանկային գործ'), false)
    assert.equal(isSameAssessment(electives, 'Արժեթղթավորում', 'Մակրոտնտեսագիտություն - 1'), false)
    assert.equal(isSameAssessment(electives, 'Տվյալագիտություն /Ը/', 'Գործառնությունների հետազոտություն /Ը/'), true)
  })
})

describe('Դասախոս և սեմինարավար՝ ըստ հոսքի խմբերի (կանոնը)', () => {
  const pairs = (names: string[], groupCount: number): string[] =>
    Array.from({ length: groupCount }, (_, index) => {
      const staff = groupStaff(names, index, groupCount)
      return `${staff.lecturer}/${staff.assistant}`
    })

  it('Ա և Բ՝ 1-ին խմբում Ա/Ա, 2-րդ խմբում Ա/Բ', () => {
    assert.deepEqual(pairs(['Ա', 'Բ'], 2), ['Ա/Ա', 'Ա/Բ'])
  })

  it('Ա, Բ և Գ՝ 1-ին խմբում Ա/Բ, 2-րդ խմբում Ա/Գ', () => {
    assert.deepEqual(pairs(['Ա', 'Բ', 'Գ'], 2), ['Ա/Բ', 'Ա/Գ'])
  })

  it('մեկ դասավանդող՝ բոլոր խմբերում նա և՛ դասախոսն է, և՛ սեմինարավարը', () => {
    assert.deepEqual(pairs(['Ա'], 2), ['Ա/Ա', 'Ա/Ա'])
  })

  it('մեկ խումբ ունեցող հոսք՝ Ա դասախոս, Բ սեմինարավար', () => {
    assert.deepEqual(pairs(['Ա', 'Բ'], 1), ['Ա/Բ'])
    // Խմբերի չբաժանված հոսքի ընդհանուր տողը նույն ձևով է լրացվում
    assert.deepEqual(groupStaff(['Ա', 'Բ'], 0, 0), { lecturer: 'Ա', assistant: 'Բ' })
  })

  it('դասացուցակում դասախոս չկա՝ վանդակները դատարկ են', () => {
    assert.deepEqual(groupStaff([], 0, 2), { lecturer: '', assistant: '' })
  })

  it('ընտրովի առարկա՝ ըստ հերթականության. դասախոս, սեմինարավար, հաջորդ սեմինարավար', () => {
    assert.deepEqual(electiveStaff(['Ա', 'Բ', 'Գ']), { lecturer: 'Ա', assistant: 'Բ', assistant2: 'Գ' })
    assert.deepEqual(electiveStaff(['Ա', 'Բ']), { lecturer: 'Ա', assistant: 'Բ', assistant2: '' })
    assert.deepEqual(electiveStaff(['Ա']), { lecturer: 'Ա', assistant: 'Ա', assistant2: '' })
  })
})

describe('Մեկ օր հանգիստ բոլոր քննությունների միջև', () => {
  let first: any

  it('նույն խմբի երկու տարբեր քննություն չեն նշանակվում նույն և հարևան օրերին', async () => {
    const created = await create(row(1, { subject: 'Առարկա Ա', date: '2027-01-15' }))
    assert.equal(created.status, 201, JSON.stringify(created.body))
    first = created.body

    for (const date of ['2027-01-14', '2027-01-15', '2027-01-16']) {
      const rejected = await create(row(1, { subject: 'Առարկա Բ', date }))
      assert.equal(rejected.status, 400, `${date}: ${JSON.stringify(rejected.body)}`)
      assert.match(rejected.body.message, /մեկ օր հանգիստ/)
      assert.match(rejected.body.message, /15\.01\.2027/)
      assert.match(rejected.body.message, /Առարկա Ա/)
    }
  })

  it('մեկ օր ընդմիջումով թույլատրվում է', async () => {
    const created = await create(row(1, { subject: 'Առարկա Բ', date: '2027-01-17' }))
    assert.equal(created.status, 201, JSON.stringify(created.body))
  })

  it('հոսքի ընդհանուր տողը վերաբերում է հոսքի բոլոր խմբերին', async () => {
    const adjacent = await create(row(0, { subject: 'Առարկա Գ', date: '2027-01-18' }))
    assert.equal(adjacent.status, 400, JSON.stringify(adjacent.body))
    const whole = await create(row(0, { subject: 'Առարկա Գ', date: '2027-01-19' }))
    assert.equal(whole.status, 201, JSON.stringify(whole.body))

    const secondGroup = await create(row(2, { subject: 'Առարկա Դ', date: '2027-01-20' }))
    assert.equal(secondGroup.status, 400, JSON.stringify(secondGroup.body))
    assert.match(secondGroup.body.message, /19\.01\.2027/)
  })

  it('նույն առարկան հոսքի մյուս խմբում նույն օրը թույլատրվում է', async () => {
    const created = await create(row(2, { subject: 'Առարկա Ա', date: '2027-01-15' }))
    assert.equal(created.status, 201, JSON.stringify(created.body))
  })

  it('ուրիշ հոսքի ուսանողներին կանոնը չի վերաբերում', async () => {
    const otherStream = await create(row(3, { subject: 'Առարկա Բ', date: '2027-01-15' }))
    assert.equal(otherStream.status, 201, JSON.stringify(otherStream.body))
    // Նույն առարկան հարևան օրը ուրիշ խմբում. ուսանողները տարբեր են
    const otherGroup = await create(row(4, { subject: 'Առարկա Բ', date: '2027-01-16' }))
    assert.equal(otherGroup.status, 201, JSON.stringify(otherGroup.body))
  })

  it('ստուգարքին կանոնը չի վերաբերում, բայց քննության վերածելիս գործում է', async () => {
    const credit = await create(row(1, { subject: 'Ստուգարք Ա', kind: 'credit', date: '2027-01-16' }))
    assert.equal(credit.status, 201, JSON.stringify(credit.body))
    const asExam = await patch(credit.body, { kind: 'exam' })
    assert.equal(asExam.status, 400, JSON.stringify(asExam.body))
    assert.match(asExam.body.message, /մեկ օր հանգիստ/)
  })

  it('լուծարքների օրերը չեն ստուգվում', async () => {
    const saved = await patch(first, { retake1Date: '2027-01-16', retake2Date: '2027-01-18' })
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
  })

  it('չփոխվող օրը չի խանգարում մյուս վանդակները խմբագրելուն', async () => {
    // Պաշտոնական ֆայլից ներմուծված տողերը չեն ստուգվում և կարող են լինել հարևան օրերին
    const imported = await importRows([
      { stream: '3-րդ', group: '5-րդ', kind: 'exam', subject: 'Ներմուծված Ա', lecturer: 'Ա', date: '2027-02-10', startTime: '09:00' },
      { stream: '3-րդ', group: '5-րդ', kind: 'exam', subject: 'Ներմուծված Բ', lecturer: 'Բ', date: '2027-02-11', startTime: '09:00' },
    ])
    assert.equal(imported.status, 200, JSON.stringify(imported.body))
    const target = (await exams()).find((exam) => exam.subject === 'Ներմուծված Բ')
    const lecturer = await patch(target, { lecturer: 'Գ', assistant: 'Գ' })
    assert.equal(lecturer.status, 200, JSON.stringify(lecturer.body))
    // Իսկ օրը փոխելիս կանոնը գործում է
    const moved = await patch(lecturer.body, { date: '2027-02-09' })
    assert.equal(moved.status, 400, JSON.stringify(moved.body))
    const free = await patch(lecturer.body, { date: '2027-02-12' })
    assert.equal(free.status, 200, JSON.stringify(free.body))
  })

  it('հեռակա և մագիստրատուրայի կուրսերին կանոնը չի վերաբերում', async () => {
    const master = await api('POST', '/faculties/management/cohorts', { name: 'Մագիստրատուրա փորձնական', kind: 'program' })
    assert.equal(master.status, 201, JSON.stringify(master.body))
    for (const id of [partTime.id, master.body.id]) {
      for (const subject of ['Շրջանակից դուրս Ա', 'Շրջանակից դուրս Բ']) {
        const created = await create({ subject, lecturer: '', kind: 'exam', form: 'oral', date: '2027-01-15', startTime: '09:00' }, id)
        assert.equal(created.status, 201, JSON.stringify(created.body))
      }
    }
  })
})

describe('Նույն դասախոսը նույն ժամին', () => {
  const LECTURER = 'Լևոնյան Լևոն'
  const slot = { subject: 'Դասախոսի առարկա', lecturer: LECTURER, date: '2027-03-10', startTime: '10:00' }

  it('նույն հոսքի տարբեր խմբերում թույլատրվում է', async () => {
    for (const group of [5, 6]) {
      const created = await create(row(group, slot))
      assert.equal(created.status, 201, JSON.stringify(created.body))
    }
  })

  it('ուրիշ հոսքում չի թույլատրվում, նույնիսկ նույն առարկայով', async () => {
    const rejected = await create(row(7, slot))
    assert.equal(rejected.status, 409, JSON.stringify(rejected.body))
    assert.ok(rejected.body.details.conflicts.some((conflict: any) => conflict.kind === 'lecturer'))
  })

  it('ուրիշ կուրսում նույնպես չի թույլատրվում', async () => {
    const rejected = await create(
      { ...slot, subject: 'Ուրիշ կուրսի առարկա', startTime: '11:00', kind: 'exam', form: 'oral', streamId: secondCohortStreamId },
      secondCohortId,
    )
    assert.equal(rejected.status, 409, JSON.stringify(rejected.body))
  })

  it('չհամընկնող ժամին ուրիշ հոսքում թույլատրվում է', async () => {
    const created = await create(row(7, { ...slot, startTime: '13:00' }))
    assert.equal(created.status, 201, JSON.stringify(created.body))
  })

  it('չփոխվող օրը, ժամը և դասախոսը չեն խանգարում մյուս վանդակները խմբագրելուն', async () => {
    const shared = { kind: 'credit', subject: 'Համատեղ առարկա', lecturer: 'Համատեղ Դասախոս', date: '2027-03-20', startTime: '09:00' }
    const imported = await importRows([
      { stream: '3-րդ', group: '5-րդ', ...shared },
      { stream: '4-րդ', group: '7-րդ', ...shared },
    ])
    assert.equal(imported.status, 200, JSON.stringify(imported.body))
    const target = (await exams()).find((exam) => exam.subject === 'Համատեղ առարկա' && exam.groupId === groups[4])
    const form = await patch(target, { form: 'written' })
    assert.equal(form.status, 200, JSON.stringify(form.body))
    // Ժամը փոխելիս կանոնը գործում է. դասախոսը նույն պահին ուրիշ հոսքում է
    const moved = await patch(form.body, { startTime: '09:30', endTime: undefined })
    assert.equal(moved.status, 409, JSON.stringify(moved.body))
  })

  it('հեռակա կուրսում գործում է նախկին կանոնը. նույն նիստը հոսքերում բախում չէ', async () => {
    const session = { subject: 'Հեռակայի նիստ', lecturer: 'Հեռակա Դասախոս', kind: 'exam', form: 'oral', date: '2027-03-25', startTime: '09:00' }
    for (const streamId of partTime.streams.slice(0, 2)) {
      const created = await create({ ...session, streamId }, partTime.id)
      assert.equal(created.status, 201, JSON.stringify(created.body))
    }
    const other = await create({ ...session, subject: 'Հեռակայի ուրիշ առարկա', streamId: partTime.streams[2] }, partTime.id)
    assert.equal(other.status, 409, JSON.stringify(other.body))
  })
})

describe('Նույն խմբի ստուգարքների միջև առնվազն 30 րոպե', () => {
  const credit = (group: number, subject: string, startTime: string, overrides: Record<string, unknown> = {}) =>
    create(row(group, { subject, kind: 'credit', date: '2027-04-05', startTime, ...overrides }))

  it('նույն օրը նույն խմբում 30 րոպեից մոտ ստուգարքը մերժվում է', async () => {
    const first = await credit(3, 'Ստուգարք 1', '10:00')
    assert.equal(first.status, 201, JSON.stringify(first.body))
    for (const startTime of ['10:00', '10:20', '09:40']) {
      const rejected = await credit(3, 'Ստուգարք 2', startTime)
      assert.equal(rejected.status, 400, `${startTime}: ${JSON.stringify(rejected.body)}`)
      assert.match(rejected.body.message, /30 րոպե/)
      assert.match(rejected.body.message, /Ստուգարք 1/)
    }
  })

  it('30 րոպե տարբերությամբ թույլատրվում է', async () => {
    const created = await credit(3, 'Ստուգարք 2', '10:30')
    assert.equal(created.status, 201, JSON.stringify(created.body))
  })

  it('ուրիշ խմբին և ուրիշ օրվան կանոնը չի վերաբերում', async () => {
    const otherGroup = await credit(4, 'Ստուգարք 2', '10:00')
    assert.equal(otherGroup.status, 201, JSON.stringify(otherGroup.body))
    const otherDay = await credit(3, 'Ստուգարք 3', '10:00', { date: '2027-04-06' })
    assert.equal(otherDay.status, 201, JSON.stringify(otherDay.body))
  })

  it('հոսքի ընդհանուր ստուգարքը հաշվվում է հոսքի բոլոր խմբերի համար', async () => {
    const close = await credit(0, 'Ստուգարք 4', '10:45', { streamId: streams[1] })
    assert.equal(close.status, 400, JSON.stringify(close.body))
    const free = await credit(0, 'Ստուգարք 4', '11:00', { streamId: streams[1] })
    assert.equal(free.status, 201, JSON.stringify(free.body))
  })

  it('չփոխվող ժամը չի խանգարում մյուս վանդակները խմբագրելուն', async () => {
    const same = { stream: '4-րդ', group: '8-րդ', kind: 'credit', lecturer: '', date: '2027-04-12', startTime: '09:00' }
    const imported = await importRows([
      { ...same, subject: 'Ներմուծված ստուգարք Ա' },
      { ...same, subject: 'Ներմուծված ստուգարք Բ' },
    ])
    assert.equal(imported.status, 200, JSON.stringify(imported.body))
    const target = (await exams()).find((exam) => exam.subject === 'Ներմուծված ստուգարք Բ')
    const form = await patch(target, { form: 'written' })
    assert.equal(form.status, 200, JSON.stringify(form.body))
    const moved = await patch(form.body, { startTime: '09:15', endTime: undefined })
    assert.equal(moved.status, 400, JSON.stringify(moved.body))
  })

  it('հեռակա կուրսին կանոնը չի վերաբերում', async () => {
    for (const subject of ['Հեռակա ստուգարք Ա', 'Հեռակա ստուգարք Բ']) {
      const created = await create(
        { subject, lecturer: '', kind: 'credit', form: 'oral', date: '2027-04-05', startTime: '10:00', streamId: partTime.streams[0] },
        partTime.id,
      )
      assert.equal(created.status, 201, JSON.stringify(created.body))
    }
  })
})

describe('Դասախոս և սեմինարավար՝ դասացուցակից', () => {
  const staffOf = async (subject: string): Promise<string[]> => {
    const rows = (await exams()).filter((exam) => exam.subject === subject)
    return [5, 6].map((group) => {
      const exam = rows.find((item) => item.groupId === groups[group - 1])
      return `${exam.lecturer}/${exam.assistant}`
    })
  }
  const emptyRows = async (subject: string) => {
    for (const group of [5, 6]) {
      const created = await create(row(group, { subject, startTime: undefined }))
      assert.equal(created.status, 201, JSON.stringify(created.body))
    }
  }

  it('երկու դասախոս՝ 1-ին խմբում Ա/Ա, 2-րդ խմբում Ա/Բ', async () => {
    await emptyRows('Երկու դասախոսով առարկա')
    const saved = await saveLesson(streams[2]!, 'monday', '3-4', [
      { subject: 'Երկու դասախոսով առարկա', lecturers: ['Ա Դասախոս', 'Բ Դասախոս'] },
    ])
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    assert.deepEqual(await staffOf('Երկու դասախոսով առարկա'), ['Ա Դասախոս/Ա Դասախոս', 'Ա Դասախոս/Բ Դասախոս'])
  })

  it('երեք դասախոս՝ 1-ին խմբում Ա/Բ, 2-րդ խմբում Ա/Գ', async () => {
    await emptyRows('Երեք դասախոսով առարկա')
    const saved = await saveLesson(streams[2]!, 'tuesday', '3-4', [
      { subject: 'Երեք դասախոսով առարկա', lecturers: ['Ա Դասախոս', 'Բ Դասախոս', 'Գ Դասախոս'] },
    ])
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    assert.deepEqual(await staffOf('Երեք դասախոսով առարկա'), ['Ա Դասախոս/Բ Դասախոս', 'Ա Դասախոս/Գ Դասախոս'])
  })

  it('մեկ դասախոս՝ երկու խմբում էլ նա է', async () => {
    await emptyRows('Մեկ դասախոսով առարկա')
    const saved = await saveLesson(streams[2]!, 'wednesday', '3-4', [{ subject: 'Մեկ դասախոսով առարկա', lecturers: ['Ա Դասախոս'] }])
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    assert.deepEqual(await staffOf('Մեկ դասախոսով առարկա'), ['Ա Դասախոս/Ա Դասախոս', 'Ա Դասախոս/Ա Դասախոս'])
  })
})

describe('Ընտրովի առարկաներ', () => {
  const find = async (subject: string, group: number): Promise<any> =>
    (await exams()).find((exam) => exam.subject === subject && exam.groupId === groups[group - 1])

  it('դասախոսները գրվում են դասացուցակի հերթականությամբ՝ բոլոր խմբերում նույն ձևով', async () => {
    for (const [subject, group] of [
      ['Ընտրովի Ա', 1],
      ['Ընտրովի Ա', 2],
      ['Ընտրովի Բ', 1],
      ['Ընտրովի Գ', 1],
    ] as const) {
      const created = await create(row(group, { subject, startTime: undefined }))
      assert.equal(created.status, 201, JSON.stringify(created.body))
    }
    const saved = await saveLesson(streams[0]!, 'monday', '1-2', [
      { subject: 'Ընտրովի Ա /կ5', lecturers: ['Առաջին Ա', 'Երկրորդ Ա', 'Երրորդ Ա'] },
      { subject: 'Ընտրովի Բ /կ5', lecturers: ['Միակ Բ'] },
      { subject: 'Ընտրովի Գ /կ5', lecturers: ['Առաջին Գ', 'Երկրորդ Գ'] },
    ])
    assert.equal(saved.status, 200, JSON.stringify(saved.body))

    for (const group of [1, 2]) {
      const exam = await find('Ընտրովի Ա', group)
      assert.deepEqual([exam.lecturer, exam.assistant, exam.assistant2], ['Առաջին Ա', 'Երկրորդ Ա', 'Երրորդ Ա'])
    }
    const single = await find('Ընտրովի Բ', 1)
    assert.deepEqual([single.lecturer, single.assistant, single.assistant2], ['Միակ Բ', 'Միակ Բ', ''])
    const pair = await find('Ընտրովի Գ', 1)
    assert.deepEqual([pair.lecturer, pair.assistant, pair.assistant2], ['Առաջին Գ', 'Երկրորդ Գ', ''])
  })

  it('նույն ընտրովի խմբի առարկաները նշանակվում են նույն օրը նույն ժամին', async () => {
    for (const subject of ['Ընտրովի Ա', 'Ընտրովի Բ', 'Ընտրովի Գ']) {
      const saved = await patch(await find(subject, 1), { date: '2027-05-10', startTime: '09:00' })
      assert.equal(saved.status, 200, `${subject}: ${JSON.stringify(saved.body)}`)
    }
  })

  it('ուրիշ ընտրովի խմբի առարկան առանձին քննություն է', async () => {
    const saved = await saveLesson(streams[0]!, 'tuesday', '1-2', [
      { subject: 'Ընտրովի Դ /կ6', lecturers: ['Միակ Դ'] },
      { subject: 'Ընտրովի Ե /կ6', lecturers: ['Միակ Ե'] },
    ])
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    const adjacent = await create(row(1, { subject: 'Ընտրովի Դ', date: '2027-05-11' }))
    assert.equal(adjacent.status, 400, JSON.stringify(adjacent.body))
    assert.match(adjacent.body.message, /մեկ օր հանգիստ/)
    const free = await create(row(1, { subject: 'Ընտրովի Դ', date: '2027-05-12' }))
    assert.equal(free.status, 201, JSON.stringify(free.body))
  })

  it('անվան մեջ «(ընտրովի)» նշում ունեցող առարկաները նույնպես ընտրովի են', async () => {
    for (const subject of ['Հարկային վարչարարություն (ընտրովի)', 'Կորպորատիվ կառավարում (ընտրովի)']) {
      const created = await create(row(3, { subject, date: '2027-05-10' }))
      assert.equal(created.status, 201, `${subject}: ${JSON.stringify(created.body)}`)
    }
  })

  it('ընտրովի ստուգարքները նույն ժամին են՝ առանց 30 րոպեի պահանջի', async () => {
    for (const subject of ['Ընտրովի Ա', 'Ընտրովի Բ']) {
      const created = await create(row(4, { subject, kind: 'credit', date: '2027-05-20', startTime: '10:00' }))
      assert.equal(created.status, 201, `${subject}: ${JSON.stringify(created.body)}`)
    }
  })

  it('նույն ընտրովի առարկան նույն ժամին ընդհանուր է հոսքերի համար, մյուս առարկաները՝ ոչ', async () => {
    const shared = { lecturer: 'Առաջին Ա', date: '2027-05-10', startTime: '09:00' }
    const otherStream = await create(row(3, { ...shared, subject: 'Ընտրովի Ա' }))
    assert.equal(otherStream.status, 201, JSON.stringify(otherStream.body))
    const regular = await create(row(5, { ...shared, subject: 'Սովորական առարկա' }))
    assert.equal(regular.status, 409, JSON.stringify(regular.body))
  })
})
