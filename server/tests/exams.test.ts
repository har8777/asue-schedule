import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import type { Database } from '../src/core/database/database.ts'

/**
 * Քննագրաֆիկի ինտեգրացիոն թեստեր՝ ժամանակավոր (in-memory) բազայով։
 * Ստուգվում են հանրային ընթերցումը, սևագրի թաքցումը, ադմինի իրավունքները,
 * վավերացումը, դասախոսի/լսարանի բախումները և գրառումների սահմանաչափը։
 */
const SUPER_PASSWORD = 'SuperSecret123'
const ADMIN_PASSWORD = 'AdminPass123'
const MAX_EXAMS_PER_COHORT = 200

let baseUrl = ''
let db: Database
let closeApp: () => Promise<void>
let superToken = ''
let financeToken = ''
let managementToken = ''
let financeCohortId = ''
let financeCohortName = ''
/** Ֆինանսների 1-ին կուրսի հոսքերը. դասախոսը նույն ժամին կարող է լինել միայն նույն հոսքում։ */
let financeStreamIds: string[] = []
let financeSecondCohortId = ''
let managementCohortId = ''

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

const login = async (username: string, password: string): Promise<string> => {
  const { status, body } = await api('POST', '/auth/login', { body: { username, password } })
  assert.equal(status, 200, `Մուտքը ձախողվեց ${username}-ի համար`)
  return body.token
}

const exam = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  subject: 'Ֆինանսների հիմունքներ',
  lecturer: 'Ա. Ադամյան',
  room: '201',
  date: '2026-12-15',
  startTime: '09:00',
  endTime: '10:30',
  kind: 'exam',
  note: '',
  ...overrides,
})

before(async () => {
  const originalLog = console.log
  const originalTable = console.table
  console.log = () => {}
  console.table = () => {}
  const app = await createApp({
    ...APP_CONFIG,
    databaseFile: ':memory:',
    jwtSecret: 'test-secret',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password: SUPER_PASSWORD },
  })
  console.log = originalLog
  console.table = originalTable
  db = app.db

  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
  closeApp = () => new Promise((resolve) => app.server.close(() => (db.close(), resolve())))

  superToken = await login('superadmin', SUPER_PASSWORD)
  for (const [username, facultyId] of [
    ['finance.admin', 'finance'],
    ['management.admin', 'management'],
  ]) {
    const created = await api('POST', '/users', {
      token: superToken,
      body: { username, displayName: username, password: ADMIN_PASSWORD, role: 'ADMIN', facultyId },
    })
    assert.equal(created.status, 201, `Օգտատերը չստեղծվեց՝ ${username}`)
  }
  financeToken = await login('finance.admin', ADMIN_PASSWORD)
  managementToken = await login('management.admin', ADMIN_PASSWORD)

  const finance = (await api('GET', '/faculties/finance')).body
  financeCohortId = finance.cohorts[0].id
  financeCohortName = finance.cohorts[0].name
  financeStreamIds = finance.cohorts[0].settings.streams.map((stream: any) => stream.id)
  financeSecondCohortId = finance.cohorts[1].id
  managementCohortId = (await api('GET', '/faculties/management')).body.cohorts[0].id
})

after(async () => {
  await closeApp()
})

describe('Քննագրաֆիկ', () => {
  it('չհրապարակված քննագրաֆիկը փակ է դրսի դիտողին և հասանելի է ֆակուլտետի ադմինին', async () => {
    assert.equal(
      (await api('GET', `/cohorts/${financeCohortId}/exams`)).status,
      404,
      'Մինչև հրապարակումը քննագրաֆիկը դրսի դիտողին չի տրվում',
    )
    const { status, body } = await api('GET', `/cohorts/${financeCohortId}/exams`, { token: financeToken })
    assert.equal(status, 200)
    assert.equal(body.faculty.id, 'finance')
    assert.equal(body.cohort.id, financeCohortId)
    assert.deepEqual(body.exams, [])
  })

  it('ֆակուլտետի ադմինը ստեղծում, խմբագրում և ջնջում է իր քննությունը', async () => {
    const created = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({ subject: 'Ֆինանսների հիմունքներ', lecturer: 'Ա. Ադամյան', room: '201' }),
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.subject, 'Ֆինանսների հիմունքներ')
    assert.equal(created.body.kind, 'exam')
    assert.equal(created.body.streamId, null, 'Առանց հոսքի քննությունը ընդհանուր է կուրսի համար')

    const afterCreate = await api('GET', `/cohorts/${financeCohortId}/exams`, { token: financeToken })
    assert.equal(afterCreate.body.exams.length, 1)
    assert.equal(afterCreate.body.exams[0].id, created.body.id)

    const updated = await api('PATCH', `/cohorts/${financeCohortId}/exams/${created.body.id}`, {
      token: financeToken,
      body: exam({
        subject: 'Ֆինանսների հիմունքներ',
        lecturer: 'Ա. Ադամյան',
        room: '202',
        startTime: '10:00',
        endTime: '11:30',
        kind: 'credit',
        note: 'Գրավոր աշխատանք',
      }),
    })
    assert.equal(updated.status, 200)
    assert.equal(updated.body.room, '202')
    assert.equal(updated.body.kind, 'credit')
    assert.equal(updated.body.note, 'Գրավոր աշխատանք')

    const removed = await api('DELETE', `/cohorts/${financeCohortId}/exams/${created.body.id}`, { token: financeToken })
    assert.equal(removed.status, 204)
    assert.equal((await api('GET', `/cohorts/${financeCohortId}/exams`, { token: financeToken })).body.exams.length, 0)
  })

  it('պահպանում է կուրսի ընտրված հոսքը', async () => {
    const created = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({ subject: 'Հոսքով քննություն', streamId: 'stream-1', date: '2026-12-18' }),
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.streamId, 'stream-1')

    const savedExams = (await api('GET', `/cohorts/${financeCohortId}/exams`, { token: financeToken })).body.exams
    assert.equal(savedExams.find((item: any) => item.id === created.body.id)?.streamId, 'stream-1')

    assert.equal(
      (await api('DELETE', `/cohorts/${financeCohortId}/exams/${created.body.id}`, { token: financeToken })).status,
      204,
    )
  })

  it('այլ ֆակուլտետի ադմինը չի կարող փոփոխել քննագրաֆիկը', async () => {
    const own = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({ subject: 'Կառավարում', lecturer: 'Բ. Բաբայան', room: '301', date: '2026-12-16' }),
    })
    assert.equal(own.status, 201)

    const foreignCreate = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: managementToken,
      body: exam({ subject: 'Ուրիշ ֆակուլտետ', date: '2026-12-17' }),
    })
    assert.equal(foreignCreate.status, 403)

    const foreignUpdate = await api('PATCH', `/cohorts/${financeCohortId}/exams/${own.body.id}`, {
      token: managementToken,
      body: exam({ subject: 'Փոփոխված', date: '2026-12-16' }),
    })
    assert.equal(foreignUpdate.status, 403)

    const foreignDelete = await api('DELETE', `/cohorts/${financeCohortId}/exams/${own.body.id}`, {
      token: managementToken,
    })
    assert.equal(foreignDelete.status, 403)

    assert.equal(
      (await api('DELETE', `/cohorts/${financeCohortId}/exams/${own.body.id}`, { token: financeToken })).status,
      204,
    )
  })

  it('մերժում է անվավեր կամ թերի դաշտերը', async () => {
    const invalid = [
      exam({ subject: '   ' }),
      exam({ date: '2026-02-31' }),
      exam({ date: '15.12.2026' }),
      exam({ startTime: '9:00' }),
      exam({ endTime: '24:00' }),
      exam({ startTime: '12:00', endTime: '10:00' }),
      exam({ startTime: '09:00', endTime: '09:00' }),
      exam({ kind: 'unknown' }),
      exam({ streamId: 'stream-99' }),
      exam({ lecturer: 'Դ'.repeat(101) }),
      exam({ subject: 'Ա'.repeat(151) }),
      exam({ room: 'Ս'.repeat(51) }),
      exam({ form: 'unknown' }),
      exam({ retake1Date: '31.01.2027' }),
      exam({ retake1Time: '9:00' }),
      exam({ groupId: 'group-99' }),
      exam({ assistant: 'Ս'.repeat(101) }),
    ]
    for (const body of invalid) {
      const response = await api('POST', `/cohorts/${financeCohortId}/exams`, { token: financeToken, body })
      assert.equal(response.status, 400, `Պետք է մերժվեր՝ ${JSON.stringify(body)}`)
    }
  })

  it('մերժում է դասախոսի և լսարանի կրկնությունը նույն ժամին', async () => {
    // Առկա բակալավրիատ. նույն ուսանողները նույն օրը երկու քննություն չեն ունենում,
    // ուստի համընկնող քննությունները ուրիշ հոսքում են
    const [firstStream, otherStream] = financeStreamIds
    const base = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({
        streamId: firstStream,
        subject: 'Միկրոտնտեսագիտություն',
        lecturer: 'Գ. Գրիգորյան',
        room: '201',
        date: '2026-12-20',
        startTime: '09:00',
        endTime: '10:30',
      }),
    })
    assert.equal(base.status, 201)

    const sameLecturer = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({
        streamId: otherStream,
        subject: 'Մակրոտնտեսագիտություն',
        lecturer: 'Գ. Գրիգորյան',
        room: '305',
        date: '2026-12-20',
        startTime: '10:00',
        endTime: '11:00',
      }),
    })
    assert.equal(sameLecturer.status, 409, 'Նույն դասախոսը համընկնող ժամին ուրիշ հոսքում չի թույլատրվում')
    assert.ok(
      sameLecturer.body.details.conflicts.some((conflict: any) => conflict.kind === 'lecturer'),
      'Պատասխանը պետք է պարունակի դասախոսի բախումը',
    )
    assert.match(sameLecturer.body.message, /Միկրոտնտեսագիտություն/, 'Հաղորդագրությունը նշում է զբաղված առարկան')
    assert.ok(sameLecturer.body.message.includes(financeCohortName), 'Հաղորդագրությունը նշում է զբաղված կուրսը')

    const sameRoom = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({
        streamId: otherStream,
        subject: 'Վիճակագրություն',
        lecturer: 'Դ. Դանիելյան',
        room: '201',
        date: '2026-12-20',
        startTime: '10:15',
        endTime: '11:15',
      }),
    })
    assert.equal(sameRoom.status, 409, 'Նույն լսարանը համընկնող ժամին չի թույլատրվում')
    assert.ok(sameRoom.body.details.conflicts.some((conflict: any) => conflict.kind === 'room'))

    const sameFacultyOtherCohort = await api('POST', `/cohorts/${financeSecondCohortId}/exams`, {
      token: financeToken,
      body: exam({
        subject: 'Հաշվապահություն',
        lecturer: 'Ե. Եսայան',
        room: '201',
        date: '2026-12-20',
        startTime: '09:30',
        endTime: '10:00',
      }),
    })
    assert.equal(sameFacultyOtherCohort.status, 409, 'Բախումը ստուգվում է ամբողջ ֆակուլտետի համար')

    const later = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({
        streamId: otherStream,
        subject: 'Ֆինանսական վերլուծություն',
        lecturer: 'Գ. Գրիգորյան',
        room: '201',
        date: '2026-12-20',
        startTime: '10:30',
        endTime: '11:30',
      }),
    })
    assert.equal(later.status, 201, 'Չհամընկնող ժամերին նույն դասախոսն ու լսարանը թույլատրվում են')

    const updateIntoConflict = await api('PATCH', `/cohorts/${financeCohortId}/exams/${later.body.id}`, {
      token: financeToken,
      body: exam({
        streamId: otherStream,
        subject: 'Ֆինանսական վերլուծություն',
        lecturer: 'Գ. Գրիգորյան',
        room: '201',
        date: '2026-12-20',
        startTime: '09:30',
        endTime: '10:40',
      }),
    })
    assert.equal(updateIntoConflict.status, 409, 'Խմբագրելիս նույնպես ստուգվում է բախումը')

    const otherFaculty = await api('POST', `/cohorts/${managementCohortId}/exams`, {
      token: managementToken,
      body: exam({
        subject: 'Մենեջմենթ',
        lecturer: 'Գ. Գրիգորյան',
        room: '201',
        date: '2026-12-20',
        startTime: '09:00',
        endTime: '10:30',
      }),
    })
    assert.equal(otherFaculty.status, 201, 'Այլ ֆակուլտետում նույն դասախոսն ու լսարանը չեն բախվում')

    for (const [cohortId, examId, token] of [
      [financeCohortId, base.body.id, financeToken],
      [financeCohortId, later.body.id, financeToken],
      [managementCohortId, otherFaculty.body.id, managementToken],
    ] as const) {
      assert.equal((await api('DELETE', `/cohorts/${cohortId}/exams/${examId}`, { token })).status, 204)
    }
  })

  it('սևագիր կուրսի քննագրաֆիկը թաքնված է հանրությունից', async () => {
    const created = await api('POST', '/faculties/finance/cohorts', {
      token: superToken,
      body: { name: 'Քննագրաֆիկի փորձնական կուրս', kind: 'program' },
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.isPublished, false)
    const draftCohortId = created.body.id

    const saved = await api('POST', `/cohorts/${draftCohortId}/exams`, {
      token: superToken,
      body: exam({ subject: 'Սևագիր քննություն', date: '2026-12-25' }),
    })
    assert.equal(saved.status, 201, 'Գլխավոր ադմինը կարող է լրացնել սևագիր կուրսը')

    assert.equal(
      (await api('GET', `/cohorts/${draftCohortId}/exams`)).status,
      404,
      'Առանց մուտքի սևագիրը չի տրվում',
    )
    assert.equal(
      (await api('GET', `/cohorts/${draftCohortId}/exams`, { token: superToken })).status,
      200,
      'Գլխավոր ադմինը տեսնում է սևագիրը',
    )
    assert.equal(
      (await api('GET', `/cohorts/${draftCohortId}/exams`, { token: financeToken })).status,
      200,
      'Ֆակուլտետի ադմինը տեսնում է իր ֆակուլտետի սևագիրը',
    )
    assert.equal(
      (await api('GET', `/cohorts/${draftCohortId}/exams`, { token: managementToken })).status,
      404,
      'Այլ ֆակուլտետի ադմինը սևագիրը չի տեսնում',
    )

    assert.equal((await api('POST', `/cohorts/${draftCohortId}/publish`, { token: superToken })).status, 200)
    // Կուրսի (դասացուցակի) հրապարակումը բավարար չէ. քննագրաֆիկը բացվում է միայն
    // հաստատման շղթայից և գլխավոր ադմինի «Հրապարակել»-ից հետո (տե՛ս exam-approvals.test.ts)
    const afterPublish = await api('GET', `/cohorts/${draftCohortId}/exams`, { token: managementToken })
    assert.equal(afterPublish.status, 404, 'Քննագրաֆիկը դեռ հրապարակված չէ')
  })

  it('քննության ստեղծումը, խմբագրումը և ջնջումը գրանցվում են պատմության մեջ', async () => {
    const created = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({ subject: 'Պատմության քննություն', date: '2026-12-22', startTime: '13:00', endTime: '14:30' }),
    })
    assert.equal(created.status, 201)

    const updated = await api('PATCH', `/cohorts/${financeCohortId}/exams/${created.body.id}`, {
      token: financeToken,
      body: exam({
        subject: 'Պատմության քննություն (թարմացված)',
        date: '2026-12-22',
        startTime: '13:00',
        endTime: '15:00',
      }),
    })
    assert.equal(updated.status, 200)

    const removed = await api('DELETE', `/cohorts/${financeCohortId}/exams/${created.body.id}`, {
      token: financeToken,
    })
    assert.equal(removed.status, 204)

    const log = (await api('GET', '/change-log?limit=500', { token: superToken })).body
    const entries = log.filter((entry: any) => entry.action.startsWith('exam.'))
    assert.deepEqual(
      new Set(entries.map((entry: any) => entry.action)),
      new Set(['exam.create', 'exam.update', 'exam.delete']),
      'Երեք գործողություններն էլ գրանցված են',
    )

    const deleted = entries.find((entry: any) => entry.action === 'exam.delete')
    assert.equal(deleted.cohortId, financeCohortId)
    assert.equal(deleted.cohortName, financeCohortName)
    assert.equal(deleted.facultyId, 'finance')
    assert.equal(deleted.day, '2026-12-22', 'Ամսաթիվը գրվում է day դաշտում')
    assert.match(deleted.slot, /13:00/, 'Ժամերը գրվում են slot դաշտում')
  })

  it('սահմանափակում է մեկ կուրսի քննությունների քանակը', async () => {
    db.run('DELETE FROM cohort_exams WHERE cohort_id = ?', financeCohortId)
    const now = new Date().toISOString()
    for (let index = 0; index < MAX_EXAMS_PER_COHORT - 1; index++) {
      db.run(
        `INSERT INTO cohort_exams (id, cohort_id, stream_id, subject, lecturer, room, exam_date, start_time, end_time, kind, note, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `cap-exam-${index}`,
        financeCohortId,
        null,
        `Առարկա ${index}`,
        `Դասախոս ${index}`,
        `Սենյակ ${index}`,
        '2027-01-15',
        '09:00',
        '10:00',
        'exam',
        '',
        now,
        null,
      )
    }

    const allowed = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({ subject: 'Վերջին քննությունը', lecturer: 'Վերջին դասախոս', room: '999', date: '2030-01-01' }),
    })
    assert.equal(allowed.status, 201, `Մինչև ${MAX_EXAMS_PER_COHORT} գրառումը թույլատրվում է`)

    const rejected = await api('POST', `/cohorts/${financeCohortId}/exams`, {
      token: financeToken,
      body: exam({ subject: 'Ավելորդ քննություն', lecturer: 'Ավելորդ դասախոս', room: '998', date: '2030-01-02' }),
    })
    assert.equal(rejected.status, 400)
    assert.match(rejected.body.message, new RegExp(String(MAX_EXAMS_PER_COHORT)))
    assert.equal(
      db.get<{ value: number }>('SELECT COUNT(*) AS value FROM cohort_exams WHERE cohort_id = ?', financeCohortId)?.value,
      MAX_EXAMS_PER_COHORT,
      'Սահմանաչափից ավել գրառում չի պահվում',
    )
  })
})

describe('Քննագրաֆիկի ցանկը (summary)', () => {
  const toCounts = (entries: { cohortId: string; count: number }[]): Map<string, number> =>
    new Map(entries.map((entry) => [entry.cohortId, entry.count]))

  it('ցանկը դրսի դիտողին ցույց է տալիս միայն հրապարակվածը, ներսի հաշիվներին՝ թույլատրված կուրսերը', async () => {
    const publicCohortId = financeSecondCohortId
    db.run('DELETE FROM cohort_exams WHERE cohort_id = ?', publicCohortId)
    for (const [date, room, lecturer] of [
      // Նույն ուսանողների քննությունների միջև մեկ օր հանգիստ է
      ['2027-03-01', '501', 'Լ. Լազարյան'],
      ['2027-03-03', '502', 'Լ. Լազարյան'],
    ] as const) {
      const saved = await api('POST', `/cohorts/${publicCohortId}/exams`, {
        token: financeToken,
        body: exam({ date, room, lecturer, subject: `Ցանկի առարկա ${room}` }),
      })
      assert.equal(saved.status, 201)
    }

    const draft = await api('POST', '/faculties/finance/cohorts', {
      token: superToken,
      body: { name: 'Ցանկի սևագիր կուրս', kind: 'year' },
    })
    assert.equal(draft.status, 201)
    const draftCohortId = draft.body.id
    const draftExam = await api('POST', `/cohorts/${draftCohortId}/exams`, {
      token: superToken,
      body: exam({ date: '2027-03-05', room: '503', lecturer: 'Ս. Սահակյան', subject: 'Սևագիր առարկա' }),
    })
    assert.equal(draftExam.status, 201)

    const anonymous = await api('GET', '/exams/summary')
    assert.equal(anonymous.status, 200)
    assert.deepEqual(anonymous.body, [], 'Դրսի դիտողը տեսնում է միայն հրապարակված քննագրաֆիկները, իսկ դրանք դեռ չկան')

    const facultyAdmin = toCounts((await api('GET', '/exams/summary', { token: financeToken })).body)
    assert.equal(facultyAdmin.get(publicCohortId), 2, 'Ֆակուլտետի ադմինը տեսնում է իր կուրսերը')
    assert.equal(facultyAdmin.get(draftCohortId), 1, 'Ֆակուլտետի ադմինը տեսնում է իր սևագիրը')

    const superAdmin = toCounts((await api('GET', '/exams/summary', { token: superToken })).body)
    assert.equal(superAdmin.get(draftCohortId), 1, 'Գլխավոր ադմինը տեսնում է բոլորը')

    const otherFacultyAdmin = toCounts((await api('GET', '/exams/summary', { token: managementToken })).body)
    assert.equal(otherFacultyAdmin.has(publicCohortId), false, 'Ուրիշ ֆակուլտետի տվյալները չեն երևում')
    assert.equal(otherFacultyAdmin.has(draftCohortId), false)
  })
})
