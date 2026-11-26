import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import type { Database } from '../src/core/database/database.ts'

/**
 * v2 պահուստային պատճենի թեստեր. արտահանումը պետք է պարունակի բաժինները,
 * ուսումնական պլանները և քննագրաֆիկը, իսկ վերականգնումը՝ պահպանի դրանք։
 * v1 ֆայլը (առանց նոր ցուցակների) պետք է վերականգնվի նախկին պահվածքով։
 */
const SUPER_PASSWORD = 'SuperSecret123'

let baseUrl = ''
let db: Database
let closeApp: () => Promise<void>
let superToken = ''
let divisionId = ''
let cohortId = ''
let examId = ''
let backup: any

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

const count = (table: string): number =>
  db.get<{ value: number }>(`SELECT COUNT(*) AS value FROM ${table}`)?.value ?? 0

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
})

after(async () => {
  await closeApp()
})

describe('Պահուստային պատճեն v2', () => {
  it('արտահանում է բաժինները, պլանները և քննագրաֆիկը', async () => {
    const division = await api('POST', '/faculties/finance/divisions', {
      token: superToken,
      body: { name: 'Պահուստի փորձարկում' },
    })
    assert.equal(division.status, 201)
    divisionId = division.body.id

    const finance = (await api('GET', '/faculties/finance', { token: superToken })).body
    const divisionCohort = finance.cohorts.find((item: any) => item.divisionId === divisionId)
    assert.ok(divisionCohort, 'Բաժինը պետք է ունենա կուրսեր')
    cohortId = divisionCohort.id

    const subject = await api('POST', `/cohorts/${cohortId}/plan/subjects`, {
      token: superToken,
      body: { subject: 'Պահուստային առարկա', hours: 32 },
    })
    assert.equal(subject.status, 200)
    const published = await api('POST', `/cohorts/${cohortId}/plan/publish`, { token: superToken })
    assert.equal(published.status, 200)
    assert.equal(published.body.published.subjects.length, 1)

    // Հաստատումից հետո սևագրում ավելացվում է ևս մեկ առարկա. պահուստը պահում է երկու վիճակն էլ
    const draft = await api('POST', `/cohorts/${cohortId}/plan/subjects`, {
      token: superToken,
      body: { subject: 'Սևագիր առարկա', hours: 16 },
    })
    assert.equal(draft.status, 200)
    assert.equal(draft.body.draft.subjects.length, 2)

    const exam = await api('POST', `/cohorts/${cohortId}/exams`, {
      token: superToken,
      body: {
        subject: 'Պահուստային քննություն',
        lecturer: 'Պ. Պահուստյան',
        room: '401',
        date: '2026-12-28',
        startTime: '09:00',
        endTime: '10:30',
        kind: 'exam',
        streamId: 'stream-1',
        note: 'Պահուստից հետո պետք է մնա',
      },
    })
    assert.equal(exam.status, 201)
    examId = exam.body.id

    const exported = await api('GET', '/backup', { token: superToken })
    assert.equal(exported.status, 200)
    backup = exported.body
    assert.equal(backup.version, 2, 'Նոր արտահանումը v2 է')
    assert.deepEqual(
      [backup.divisions, backup.plans, backup.exams].map((list) => Array.isArray(list)),
      [true, true, true],
      'Երեք նոր ցուցակներն էլ առկա են',
    )
    assert.ok(backup.divisions.some((item: any) => item.id === divisionId))
    assert.ok(backup.plans.some((item: any) => item.cohortId === cohortId && item.published))
    assert.ok(backup.exams.some((item: any) => item.id === examId))
    const exportedCohort = backup.cohorts.find((item: any) => item.id === cohortId)
    assert.equal(exportedCohort.divisionId, divisionId, 'Կուրսի կապը բաժնի հետ պահպանվում է ֆայլում')
  })

  it('շրջապտույտից հետո բաժինը, պլանը և քննությունը վերականգնվում են', async () => {
    // Ամբողջական մաքրում. արտաքին բանալիների կասկադը ջնջում է նաև նոր աղյուսակները
    db.run('DELETE FROM faculties')
    assert.equal(count('faculties'), 0)
    assert.equal(count('faculty_divisions'), 0)
    assert.equal(count('cohort_plans'), 0)
    assert.equal(count('cohort_exams'), 0)

    const restored = await api('POST', '/backup/restore', { token: superToken, body: backup })
    assert.equal(restored.status, 200)
    assert.equal(restored.body.mode, 'full')
    assert.ok(restored.body.divisions >= 1)
    assert.ok(restored.body.plans >= 1)
    assert.ok(restored.body.exams >= 1)

    assert.equal(count('faculty_divisions'), backup.divisions.length)
    assert.equal(count('cohort_plans'), backup.plans.length)
    assert.equal(count('cohort_exams'), backup.exams.length)
    assert.equal(
      db.get<{ division_id: string | null }>('SELECT division_id FROM cohorts WHERE id = ?', cohortId)?.division_id,
      divisionId,
      'Կուրսի կապը բաժնի հետ վերականգնվել է',
    )

    const finance = (await api('GET', '/faculties/finance', { token: superToken })).body
    assert.ok(finance.divisions.some((item: any) => item.id === divisionId), 'Բաժինը վերականգնվել է')
    assert.equal(finance.cohorts.find((item: any) => item.id === cohortId)?.divisionId, divisionId)

    const plan = (await api('GET', `/cohorts/${cohortId}/plan`, { token: superToken })).body
    assert.equal(plan.published.subjects.length, 1, 'Հաստատված պլանը վերականգնվել է')
    assert.equal(plan.draft.subjects.length, 2, 'Սևագիր պլանը վերականգնվել է')

    const exams = (await api('GET', `/cohorts/${cohortId}/exams`, { token: superToken })).body.exams
    const restoredExam = exams.find((item: any) => item.id === examId)
    assert.ok(restoredExam, 'Քննությունը վերականգնվել է')
    assert.equal(restoredExam.subject, 'Պահուստային քննություն')
    assert.equal(restoredExam.room, '401')
    assert.equal(restoredExam.streamId, 'stream-1')
    assert.equal(restoredExam.note, 'Պահուստից հետո պետք է մնա')
  })

  it('մերժում է չեղած հղումներով ֆայլը՝ չդիպչելով տվյալներին', async () => {
    const now = new Date().toISOString()
    const cases: { name: string; payload: any; problemPart: string }[] = [
      {
        name: 'բաժինը հղված է անհայտ ֆակուլտետի',
        payload: {
          ...backup,
          divisions: [
            ...backup.divisions,
            { id: 'ghost-division', facultyId: 'no-such-faculty', name: 'Ուրվական', building: '', sortOrder: 0, isPublished: true, createdAt: now },
          ],
        },
        problemPart: 'no-such-faculty',
      },
      {
        name: 'պլանը հղված է անհայտ կուրսի',
        payload: {
          ...backup,
          plans: [
            ...backup.plans,
            { cohortId: 'no-such-cohort', draft: { subjects: [], days: [], daySlotStart: {}, slotTimes: {} }, published: null, updatedAt: now, publishedAt: null, publishedBy: null },
          ],
        },
        problemPart: 'no-such-cohort',
      },
      {
        name: 'քննությունը հղված է անհայտ կուրսի',
        payload: {
          ...backup,
          exams: [
            ...backup.exams,
            { id: 'ghost-exam', cohortId: 'no-such-cohort', subject: 'Ուրվական', lecturer: 'X', room: '1', date: '2026-12-30', startTime: '09:00', endTime: '10:00', kind: 'exam', note: '' },
          ],
        },
        problemPart: 'no-such-cohort',
      },
      {
        name: 'քննությունը հղված է անհայտ հոսքի',
        payload: {
          ...backup,
          exams: [
            ...backup.exams,
            { id: 'ghost-stream-exam', cohortId, subject: 'Ուրվական հոսք', lecturer: 'X', room: '2', date: '2026-12-30', startTime: '11:00', endTime: '12:00', kind: 'exam', note: '', streamId: 'stream-99' },
          ],
        },
        problemPart: 'stream-99',
      },
    ]

    for (const item of cases) {
      const response = await api('POST', '/backup/restore', { token: superToken, body: item.payload })
      assert.equal(response.status, 400, `Պետք է մերժվեր՝ ${item.name}`)
      assert.ok(
        response.body.details.problems.some((problem: string) => problem.includes(item.problemPart)),
        `Խնդիրը պետք է նշեր «${item.problemPart}»-ը`,
      )
    }

    assert.equal(count('faculty_divisions'), backup.divisions.length, 'Մերժված վերականգնումը չի ջնջել բաժինները')
    assert.equal(count('cohort_plans'), backup.plans.length)
    assert.equal(count('cohort_exams'), backup.exams.length)
  })

  it('v1 պահուստը (առանց նոր ցուցակների) վերականգնվում է հին պահվածքով', async () => {
    const v1 = { ...backup, version: 1 }
    delete v1.divisions
    delete v1.plans
    delete v1.exams

    const restored = await api('POST', '/backup/restore', { token: superToken, body: v1 })
    assert.equal(restored.status, 200, 'v1 ֆայլը պետք է ընդունվի')
    assert.equal(restored.body.mode, 'full')

    assert.equal(count('faculty_divisions'), 0, 'v1-ում բաժիններ չկան')
    assert.equal(count('cohort_plans'), 0, 'v1-ում պլաններ չկան')
    assert.equal(count('cohort_exams'), 0, 'v1-ում քննություններ չկան')
    assert.equal(
      db.get<{ division_id: string | null }>('SELECT division_id FROM cohorts WHERE id = ?', cohortId)?.division_id,
      null,
      'v1-ում կուրսը վերականգնվում է առանց բաժնի, ինչպես նախկինում',
    )
    assert.ok(count('faculties') >= 1, 'Ֆակուլտետները վերականգնվել են')
  })
})
