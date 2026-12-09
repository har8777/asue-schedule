import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Պաշտոնական քննագրաֆիկի ներմուծումը։ Ֆայլում հոսքն ու խումբը **անուններով** են,
 * ուստի ստուգվում է համընկեցումը, բացակայողների ստեղծումը և «փոխարինել» ռեժիմը։
 */
const SUPER_PASSWORD = 'SuperSecret123'

let baseUrl = ''
let closeApp: () => Promise<void>
let token = ''
let facultyId = ''
let cohortId = ''
let otherCohortId = ''

const api = async <T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : (undefined as T) }
}

const row = (overrides: Record<string, unknown> = {}) => ({
  stream: '1-ին',
  group: '1-ին',
  kind: 'credit',
  subject: 'ԱԻՔՊ և ԲՕ',
  lecturer: 'Հարությունյան Սիրանուշ',
  assistant: 'Հարությունյան Սիրանուշ',
  assistant2: '',
  date: '2026-12-25',
  startTime: '10:30',
  retake1Date: '2027-01-22',
  retake1Time: '12:00',
  retake2Date: '2027-02-05',
  retake2Time: '15:00',
  form: 'oral',
  ...overrides,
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
  const faculty = (await api('GET', '/faculties')).body[0]
  facultyId = faculty.id
  cohortId = faculty.cohorts[0].id
  otherCohortId = faculty.cohorts[1].id
})

after(() => closeApp())

describe('Քննագրաֆիկի ներմուծում', () => {
  it('ստեղծում է քննությունները և բացակայող խմբերը', async () => {
    const response = await api('POST', `/faculties/${facultyId}/exams/import`, {
      mode: 'replace',
      sheets: [
        {
          cohortId,
          rows: [
            row(),
            row({ group: '2-րդ', lecturer: 'Կարախանյան Սեդա' }),
            row({ subject: 'Բիզնես էթիկա', kind: 'exam', date: '2026-12-23', form: 'computer' }),
          ],
        },
      ],
    })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    assert.equal(response.body.totalCreated, 3)
    const result = response.body.cohorts[0]
    assert.equal(result.created, 3)
    // «1-ին» և «2-րդ» խմբերը ֆայլից են եկել
    assert.equal(result.groupsCreated.length, 2)
  })

  it('խմբերը հայտնվում են կուրսի կարգավորումներում', async () => {
    const cohort = (await api('GET', `/cohorts/${cohortId}`)).body
    const stream = cohort.settings.streams.find((item: any) => item.name.startsWith('1-ին'))
    assert.ok(stream, 'առաջին հոսքը պետք է գտնվի')
    assert.deepEqual(
      stream.groups.map((group: any) => group.name),
      ['1-ին', '2-րդ'],
    )
  })

  it('քննությունները կապվել են ճիշտ հոսքին և խմբին', async () => {
    const schedule = (await api('GET', `/cohorts/${cohortId}/exams`)).body
    assert.equal(schedule.exams.length, 3)
    const groups = new Set(schedule.exams.map((exam: any) => exam.groupId))
    assert.equal(groups.size, 2)
    const first = schedule.exams.find((exam: any) => exam.subject === 'ԱԻՔՊ և ԲՕ')
    assert.equal(first.assistant, 'Հարությունյան Սիրանուշ')
    assert.equal(first.retake1Date, '2027-01-22')
    assert.equal(first.endTime, '12:30', 'ավարտը սկզբից 2 ժամ հետո է')
  })

  it('նույն դասախոսը նույն ժամին մի քանի խմբի համար բախում չէ', async () => {
    const schedule = (await api('GET', `/cohorts/${cohortId}/exams`)).body
    const sameTime = schedule.exams.filter((exam: any) => exam.date === '2026-12-25' && exam.startTime === '10:30')
    assert.equal(sameTime.length, 2, 'երկու խմբի տողերն էլ պահպանվել են')
  })

  it('«փոխարինել» ռեժիմը ջնջում է հինը', async () => {
    const response = await api('POST', `/faculties/${facultyId}/exams/import`, {
      mode: 'replace',
      sheets: [{ cohortId, rows: [row({ subject: 'Միակ առարկա' })] }],
    })
    assert.equal(response.body.cohorts[0].removed, 3)
    assert.equal(response.body.cohorts[0].created, 1)
    const schedule = (await api('GET', `/cohorts/${cohortId}/exams`)).body
    assert.equal(schedule.exams.length, 1)
    assert.equal(schedule.exams[0].subject, 'Միակ առարկա')
  })

  it('«ավելացնել» ռեժիմը պահպանում է եղածը', async () => {
    const response = await api('POST', `/faculties/${facultyId}/exams/import`, {
      mode: 'append',
      sheets: [{ cohortId, rows: [row({ subject: 'Երկրորդ առարկա', date: '2026-12-26' })] }],
    })
    assert.equal(response.body.cohorts[0].removed, 0)
    const schedule = (await api('GET', `/cohorts/${cohortId}/exams`)).body
    assert.equal(schedule.exams.length, 2)
  })

  it('արդեն գոյություն ունեցող խումբը կրկին չի ստեղծվում', async () => {
    const response = await api('POST', `/faculties/${facultyId}/exams/import`, {
      mode: 'replace',
      sheets: [{ cohortId, rows: [row()] }],
    })
    assert.deepEqual(response.body.cohorts[0].groupsCreated, [])
  })

  it('մի քանի կուրս մեկ ֆայլից', async () => {
    const response = await api('POST', `/faculties/${facultyId}/exams/import`, {
      mode: 'replace',
      sheets: [
        { cohortId, rows: [row()] },
        { cohortId: otherCohortId, rows: [row({ subject: 'Երկրորդ կուրսի առարկա' }), row({ subject: 'Եվս մեկը' })] },
      ],
    })
    assert.equal(response.body.totalCreated, 3)
    assert.equal(response.body.cohorts.length, 2)
  })

  it('նույն էջին ուղղված երկու թերթը միավորվում են', async () => {
    const response = await api('POST', `/faculties/${facultyId}/exams/import`, {
      mode: 'replace',
      sheets: [
        { cohortId, rows: [row({ subject: 'Առաջին թերթից' })] },
        { cohortId, rows: [row({ subject: 'Երկրորդ թերթից', date: '2026-12-26' })] },
      ],
    })
    assert.equal(response.status, 200, JSON.stringify(response.body))
    assert.equal(response.body.cohorts.length, 1, 'Կուրսը մեկ անգամ է մշակվում')
    assert.equal(response.body.totalCreated, 2)

    const schedule = (await api('GET', `/cohorts/${cohortId}/exams`)).body
    const subjects = schedule.exams.map((exam: any) => exam.subject).sort()
    assert.deepEqual(subjects, ['Առաջին թերթից', 'Երկրորդ թերթից'], 'Երկրորդ թերթը չի ջնջում առաջինը')
  })

  it('ուրիշ ֆակուլտետի կուրսը մերժվում է', async () => {
    const faculties = (await api('GET', '/faculties')).body
    const other = faculties.find((item: any) => item.id !== facultyId)
    const response = await api('POST', `/faculties/${facultyId}/exams/import`, {
      mode: 'replace',
      sheets: [{ cohortId: other.cohorts[0].id, rows: [row()] }],
    })
    assert.equal(response.status, 400)
  })

  it('անվավեր ամսաթիվը մերժվում է', async () => {
    const response = await api('POST', `/faculties/${facultyId}/exams/import`, {
      mode: 'append',
      sheets: [{ cohortId, rows: [row({ date: '25.12.2026' })] }],
    })
    assert.equal(response.status, 400)
  })

  it('ներմուծումը գրանցվում է փոփոխությունների պատմության մեջ', async () => {
    const response = await api('GET', '/change-log')
    assert.equal(response.status, 200, JSON.stringify(response.body))
    const list = Array.isArray(response.body) ? response.body : (response.body.entries ?? [])
    const entries = list.filter((entry: any) => entry.action === 'exam.import')
    assert.ok(entries.length > 0, 'գրանցում պետք է լինի')
  })
})
