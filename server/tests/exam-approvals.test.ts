import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Քննագրաֆիկի հաստատման շղթան.
 * փոխդեկան → ակադեմիական կազմի սպասարկման բաժնի պետ → պրոռեկտոր → գլխավոր ադմինի հրապարակում։
 * Մինչև հրապարակումը քննագրաֆիկը փակ է դրսի դիտողների համար։
 */
const SUPER_PASSWORD = 'SuperSecret123'
const PASSWORD = 'ChainPassword123'

let baseUrl = ''
let closeApp: () => Promise<void>
let superToken = ''
let viceDean = ''
let otherViceDean = ''
let head = ''
let staff = ''
let prorector = ''
let firstCohort = ''
let secondCohort = ''
let emptyCohort = ''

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

const login = async (username: string): Promise<string> =>
  (await api('POST', '/auth/login', { body: { username, password: PASSWORD } })).body.token

const exam = (overrides: Record<string, unknown> = {}) => ({
  subject: 'Ֆինանսների հիմունքներ',
  lecturer: 'Ա. Ադամյան',
  date: '2027-01-11',
  startTime: '09:00',
  kind: 'exam',
  form: 'oral',
  ...overrides,
})

const act = (token: string, action: string, body: Record<string, unknown> = {}, facultyId = 'finance') =>
  api('POST', `/faculties/${facultyId}/exam-approval/${action}`, { token, body })

const approval = async (token: string, facultyId = 'finance') => (await api('GET', `/faculties/${facultyId}/exam-approval`, { token })).body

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

  superToken = (await api('POST', '/auth/login', { body: { username: 'superadmin', password: SUPER_PASSWORD } })).body.token
  const users: Record<string, unknown>[] = [
    { username: 'vice.dean', role: 'ADMIN', facultyId: 'finance' },
    { username: 'other.vice.dean', role: 'ADMIN', facultyId: 'management' },
    { username: 'dept.head', role: 'ACADEMIC_STAFF', permissions: ['REVIEW_EXAMS'] },
    { username: 'dept.staff', role: 'ACADEMIC_STAFF', permissions: [] },
    { username: 'prorector', role: 'PRORECTOR' },
  ]
  for (const user of users) {
    const created = await api('POST', '/users', {
      token: superToken,
      body: { displayName: String(user.username), password: PASSWORD, ...user },
    })
    assert.equal(created.status, 201, JSON.stringify(created.body))
  }
  viceDean = await login('vice.dean')
  otherViceDean = await login('other.vice.dean')
  head = await login('dept.head')
  staff = await login('dept.staff')
  prorector = await login('prorector')

  const finance = (await api('GET', '/faculties/finance')).body
  ;[firstCohort, secondCohort, emptyCohort] = finance.cohorts.map((cohort: any) => cohort.id)
})

after(() => closeApp())

describe('Հաստատման շղթա՝ ամբողջ ֆակուլտետով', () => {
  it('նոր ֆակուլտետը հաստատվում է ամբողջությամբ, և քննագրաֆիկը սևագիր է', async () => {
    const state = await approval(viceDean)
    assert.equal(state.mode, 'faculty')
    assert.equal(state.status, 'draft')
    assert.deepEqual(state.actions, [], 'Դատարկ քննագրաֆիկը հաստատելու բան չունի')
  })

  it('բաց տողերով քննագրաֆիկը փոխդեկանը հաստատել չի կարող', async () => {
    const filled = await api('POST', `/cohorts/${firstCohort}/exams`, { token: viceDean, body: exam() })
    assert.equal(filled.status, 201, JSON.stringify(filled.body))
    const blank = await api('POST', `/cohorts/${secondCohort}/exams`, {
      token: viceDean,
      body: exam({ subject: 'Բաց տող', lecturer: '', date: '', startTime: '' }),
    })
    assert.equal(blank.status, 201, JSON.stringify(blank.body))

    const state = await approval(viceDean)
    assert.equal(state.incomplete, 1)
    assert.deepEqual(state.actions, ['submit'])

    const rejected = await act(viceDean, 'submit')
    assert.equal(rejected.status, 400, JSON.stringify(rejected.body))
    assert.match(rejected.body.message, /լրացրեք բաց մնացած տողերը/)

    const completed = await api('PATCH', `/cohorts/${secondCohort}/exams/${blank.body.id}`, {
      token: viceDean,
      body: exam({ subject: 'Բաց տող', lecturer: 'Բ. Բաղդասարյան', date: '2027-01-13' }),
    })
    assert.equal(completed.status, 200, JSON.stringify(completed.body))
  })

  it('ոչ ոք չի կարող շրջանցել իր հերթը', async () => {
    assert.equal((await act(head, 'review')).status, 403, 'Բաժնի պետը՝ փոխդեկանից առաջ')
    assert.equal((await act(prorector, 'approve')).status, 403, 'Պրոռեկտորը՝ բաժնի պետից առաջ')
    assert.equal((await act(superToken, 'publish')).status, 403, 'Հրապարակումը՝ պրոռեկտորից առաջ')
    assert.equal((await act(otherViceDean, 'submit')).status, 403, 'Ուրիշ ֆակուլտետի փոխդեկանը')
    assert.equal((await act(staff, 'review')).status, 403, 'Բաժնի աշխատողը՝ առանց թույլտվության')
    assert.equal((await act('', 'submit')).status, 401)
  })

  it('փոխդեկանի հաստատումից հետո նրա համար խմբագրումը փակվում է', async () => {
    const submitted = await act(viceDean, 'submit')
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body))
    assert.equal(submitted.body.status, 'submitted')
    assert.ok(submitted.body.cohorts.filter((cohort: any) => cohort.exams > 0).every((cohort: any) => cohort.status === 'submitted'))
    assert.equal(submitted.body.cohorts.find((cohort: any) => cohort.cohortId === emptyCohort).status, 'draft', 'Դատարկ կուրսը չի շարժվում')

    const blocked = await api('POST', `/cohorts/${firstCohort}/exams`, { token: viceDean, body: exam({ subject: 'Ուշացած' }) })
    assert.equal(blocked.status, 403, JSON.stringify(blocked.body))
    assert.match(blocked.body.message, /խմբագրումը փակ է/)
    assert.equal((await api('DELETE', `/cohorts/${firstCohort}/exams`, { token: viceDean })).status, 403)

    const view = (await api('GET', `/cohorts/${firstCohort}/exams`, { token: viceDean })).body
    assert.equal(view.status, 'submitted')
    assert.equal(view.canEdit, false)
    assert.deepEqual((await approval(viceDean)).actions, ['request'])
  })

  it('փոխդեկանը խնդրում է թույլտվություն, բաժնի պետը բացում է խմբագրումը առանց տվյալ կորցնելու', async () => {
    const requested = await act(viceDean, 'request', { note: 'Սխալ ամսաթիվ կա' })
    assert.equal(requested.status, 200, JSON.stringify(requested.body))
    assert.equal(requested.body.status, 'submitted', 'Խնդրանքը կարգավիճակը չի փոխում')
    assert.equal(requested.body.unlockRequest.note, 'Սխալ ամսաթիվ կա')

    const before = (await api('GET', `/cohorts/${firstCohort}/exams`, { token: head })).body.exams
    const returned = await act(head, 'return', { note: 'Ուղղեք և նորից հաստատեք' })
    assert.equal(returned.status, 200, JSON.stringify(returned.body))
    assert.equal(returned.body.status, 'draft')
    assert.equal(returned.body.unlockRequest, null)
    assert.equal(returned.body.history[0].note, 'Ուղղեք և նորից հաստատեք')

    const afterReturn = (await api('GET', `/cohorts/${firstCohort}/exams`, { token: viceDean })).body
    assert.deepEqual(afterReturn.exams, before, 'Տողերը մնում են անփոփոխ')
    assert.equal(afterReturn.canEdit, true)
    assert.equal((await act(viceDean, 'submit')).status, 200)
  })

  it('բաժնի պետը կարող է ինքը ուղղել սխալը և հաստատել', async () => {
    const list = (await api('GET', `/cohorts/${firstCohort}/exams`, { token: head })).body
    assert.equal(list.canEdit, true)
    const fixed = await api('PATCH', `/cohorts/${firstCohort}/exams/${list.exams[0].id}`, {
      token: head,
      body: { ...list.exams[0], lecturer: 'Ուղղված Դասախոս' },
    })
    assert.equal(fixed.status, 200, JSON.stringify(fixed.body))
    assert.equal((await api('PATCH', `/cohorts/${firstCohort}/exams/${list.exams[0].id}`, { token: staff, body: list.exams[0] })).status, 403)

    const reviewed = await act(head, 'review')
    assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body))
    assert.equal(reviewed.body.status, 'reviewed')
    // Հաստատելուց հետո բաժնի պետն այլևս չի խմբագրում. քննագրաֆիկը պրոռեկտորի մոտ է
    assert.equal((await api('GET', `/cohorts/${firstCohort}/exams`, { token: head })).body.canEdit, false)
  })

  it('պրոռեկտորը կարող է վերադարձնել, իսկ հաստատելուց հետո բացվում է հրապարակումը', async () => {
    const returned = await act(prorector, 'return', { note: 'Ստուգեք ժամերը' })
    assert.equal(returned.status, 200, JSON.stringify(returned.body))
    assert.equal(returned.body.status, 'draft')
    assert.equal((await act(viceDean, 'submit')).status, 200)
    assert.equal((await act(head, 'review')).status, 200)

    assert.equal((await act(head, 'approve')).status, 403, 'Պրոռեկտորի քայլը բաժնի պետը չի կատարում')
    const approved = await act(prorector, 'approve')
    assert.equal(approved.status, 200, JSON.stringify(approved.body))
    assert.equal(approved.body.status, 'approved')
    assert.equal((await act(prorector, 'publish')).status, 403, 'Հրապարակում է միայն գլխավոր ադմինը')
    assert.equal((await act(head, 'publish')).status, 403)
    assert.deepEqual((await approval(superToken)).actions, ['publish', 'return'])
  })

  it('մինչև հրապարակումը քննագրաֆիկը փակ է դրսի դիտողների համար', async () => {
    assert.equal((await api('GET', `/cohorts/${firstCohort}/exams`)).status, 404)
    assert.equal((await api('GET', `/cohorts/${firstCohort}/exams`, { token: otherViceDean })).status, 404)
    assert.deepEqual((await api('GET', '/exams/summary')).body, [])
  })

  it('գլխավոր ադմինի հրապարակումից հետո քննագրաֆիկը բաց է բոլորին՝ առանց մուտքի', async () => {
    const published = await act(superToken, 'publish')
    assert.equal(published.status, 200, JSON.stringify(published.body))
    assert.equal(published.body.status, 'published')

    const open = await api('GET', `/cohorts/${firstCohort}/exams`)
    assert.equal(open.status, 200, JSON.stringify(open.body))
    assert.equal(open.body.exams.length, 1)
    assert.equal(open.body.canEdit, false)
    const summary = (await api('GET', '/exams/summary')).body
    assert.deepEqual(
      summary.map((entry: any) => entry.cohortId).sort(),
      [firstCohort, secondCohort].sort(),
      'Ցանկում՝ միայն հրապարակված կուրսերը',
    )
    // Հրապարակվածը փոխում է միայն գլխավոր ադմինը
    assert.equal((await api('POST', `/cohorts/${firstCohort}/exams`, { token: viceDean, body: exam({ subject: 'Նոր' }) })).status, 403)
    assert.equal((await api('POST', `/cohorts/${firstCohort}/exams`, { token: head, body: exam({ subject: 'Նոր' }) })).status, 403)
  })

  it('հրապարակվածը հետ է բերում միայն գլխավոր ադմինը, և այն նորից փակվում է', async () => {
    assert.equal((await act(head, 'return')).status, 403)
    const returned = await act(superToken, 'return', { note: 'Փոփոխություն կա' })
    assert.equal(returned.status, 200, JSON.stringify(returned.body))
    assert.equal(returned.body.status, 'draft')
    assert.equal((await api('GET', `/cohorts/${firstCohort}/exams`)).status, 404)
    assert.equal((await api('GET', `/cohorts/${firstCohort}/exams`, { token: viceDean })).body.exams.length, 1, 'Տվյալները չեն կորել')
  })

  it('ցանկում երևում է, թե ում հերթն է', async () => {
    assert.equal((await act(viceDean, 'submit')).status, 200)
    const forHead = (await api('GET', '/exam-approvals', { token: head })).body.find((item: any) => item.facultyId === 'finance')
    assert.equal(forHead.status, 'submitted')
    assert.equal(forHead.isAwaitingUser, true)
    const forProrector = (await api('GET', '/exam-approvals', { token: prorector })).body.find((item: any) => item.facultyId === 'finance')
    assert.equal(forProrector.isAwaitingUser, false)
    const forViceDean = (await api('GET', '/exam-approvals', { token: viceDean })).body
    assert.deepEqual(forViceDean.map((item: any) => item.facultyId), ['finance'], 'Փոխդեկանը տեսնում է միայն իր ֆակուլտետը')
    assert.equal((await api('GET', '/exam-approvals')).status, 401)
    assert.equal((await api('GET', '/faculties/finance/exam-approval', { token: otherViceDean })).status, 403)
  })

  it('հաստատման ուղարկված քննագրաֆիկը պլանից և դասացուցակից ինքնաշխատ չի փոխվում', async () => {
    const before = (await api('GET', `/cohorts/${firstCohort}/exams`, { token: superToken })).body.exams.length
    await api('POST', `/cohorts/${firstCohort}/plan/subjects`, {
      token: superToken,
      body: { subject: 'Պլանի նոր առարկա', hours: 32, semester: 1, assessment: 'exam' },
    })
    const published = await api('POST', `/cohorts/${firstCohort}/plan/publish`, { token: superToken })
    assert.equal(published.status, 200, JSON.stringify(published.body))
    assert.equal(published.body.createdExams, 0)
    assert.equal((await api('GET', `/cohorts/${firstCohort}/exams`, { token: superToken })).body.exams.length, before)
  })
})

describe('Հաստատման շղթա՝ ամեն կուրս առանձին', () => {
  it('ռեժիմը փոխում է ֆակուլտետների կառավարիչը, կարգավիճակները մնում են', async () => {
    assert.equal(
      (await api('PATCH', '/faculties/finance', { token: viceDean, body: { examApprovalMode: 'cohort' } })).status,
      403,
    )
    const changed = await api('PATCH', '/faculties/finance', { token: superToken, body: { examApprovalMode: 'cohort' } })
    assert.equal(changed.status, 200, JSON.stringify(changed.body))
    assert.equal(changed.body.examApprovalMode, 'cohort')
    assert.equal(
      (await api('PATCH', '/faculties/finance', { token: superToken, body: { examApprovalMode: 'everything' } })).status,
      400,
    )

    const state = await approval(head)
    assert.equal(state.mode, 'cohort')
    assert.deepEqual(state.actions, [], 'Ֆակուլտետի մակարդակով գործողություն չկա')
    const first = state.cohorts.find((cohort: any) => cohort.cohortId === firstCohort)
    assert.equal(first.status, 'submitted')
    assert.deepEqual(first.actions, ['review', 'return'])
  })

  it('ամեն կուրս անցնում է շղթան առանձին', async () => {
    assert.equal((await act(head, 'review')).status, 400, 'Պետք է նշել կուրսը')
    const reviewed = await act(head, 'review', { cohortId: firstCohort })
    assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body))
    const byId = new Map(reviewed.body.cohorts.map((cohort: any) => [cohort.cohortId, cohort.status]))
    assert.equal(byId.get(firstCohort), 'reviewed')
    assert.equal(byId.get(secondCohort), 'submitted', 'Մյուս կուրսը մնում է իր քայլում')
    assert.equal(reviewed.body.history[0].cohortId, firstCohort)

    assert.equal((await act(prorector, 'approve', { cohortId: firstCohort })).status, 200)
    assert.equal((await act(superToken, 'publish', { cohortId: firstCohort })).status, 200)
    assert.equal((await api('GET', `/cohorts/${firstCohort}/exams`)).status, 200, 'Հրապարակված կուրսը բաց է')
    assert.equal((await api('GET', `/cohorts/${secondCohort}/exams`)).status, 404, 'Չհրապարակվածը՝ փակ')
    assert.equal((await act(head, 'review', { cohortId: 'unknown' })).status, 404)
  })

  it('ամբողջ ֆակուլտետով ռեժիմում կուրս նշել չի կարելի', async () => {
    await api('PATCH', '/faculties/finance', { token: superToken, body: { examApprovalMode: 'faculty' } })
    assert.equal((await act(head, 'review', { cohortId: secondCohort })).status, 400)
    // Ֆակուլտետի ընդհանուր քայլը՝ ամենահետ մնացած կուրսինը
    assert.equal((await approval(head)).status, 'submitted')
    const reviewed = await act(head, 'review')
    assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body))
    assert.equal(reviewed.body.status, 'reviewed')
  })
})

describe('«Պրոռեկտոր» դերը', () => {
  it('տեսնում է ամբողջ համալսարանը, բայց ոչինչ չի խմբագրում', async () => {
    const faculties = await api('GET', '/faculties', { token: prorector })
    assert.equal(faculties.status, 200)
    assert.ok(faculties.body.length > 1)
    const cohortId = faculties.body[0].cohorts[0].id
    const lesson = await api('PUT', `/cohorts/${cohortId}/lessons`, {
      token: prorector,
      body: { day: 'monday', slot: '1-2', streamId: 'stream-1', parts: [{ subject: 'Փորձ', lecturers: [], rooms: [] }] },
    })
    assert.equal(lesson.status, 403)
    assert.equal((await api('GET', '/users', { token: prorector })).status, 403)
    const draft = await api('POST', `/cohorts/${cohortId}/exams`, { token: prorector, body: exam() })
    assert.equal(draft.status, 403, 'Լրացման քայլում պրոռեկտորը չի խմբագրում')
  })

  it('պրոռեկտորին թույլտվություններ չեն տրվում, և հաշիվը փոխում է միայն գլխավոր ադմինը', async () => {
    const users = (await api('GET', '/users', { token: superToken })).body
    const account = users.find((user: any) => user.username === 'prorector')
    assert.equal(account.role, 'PRORECTOR')
    assert.deepEqual(account.permissions, [])
    assert.equal(account.facultyId, null)
  })
})
