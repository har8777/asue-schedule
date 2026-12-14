import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { APP_CONFIG } from '../src/config/app.config.ts'
import { createApp } from '../src/app.ts'
import type { Database } from '../src/core/database/database.ts'

/**
 * API-ի ինտեգրացիոն թեստեր՝ ժամանակավոր (in-memory) բազայով։
 * Գործարկում՝ npm test
 */
const SUPER_PASSWORD = 'SuperSecret123'
let baseUrl = ''
let closeApp: () => Promise<void>
let appDb: Database

interface ApiResponse<T = any> {
  status: number
  body: T
}

const api = async <T = any>(method: string, path: string, options: { token?: string; body?: unknown } = {}): Promise<ApiResponse<T>> => {
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : undefined }
}

const login = async (username: string, password: string): Promise<string> => {
  const { status, body } = await api('POST', '/auth/login', { body: { username, password } })
  assert.equal(status, 200, `Մուտքը ձախողվեց ${username}-ի համար`)
  return body.token
}

let superToken = ''
let financeToken = ''
let managementToken = ''
let financeCohortId = ''
let managementCohortId = ''

const lesson = (subject: string, lecturers: string[], rooms: string[]) => ({ subject, lecturers, rooms })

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
  appDb = db
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  closeApp = () =>
    new Promise((resolve) =>
      server.close(() => {
        db.close()
        resolve()
      }),
    )

  superToken = await login('superadmin', SUPER_PASSWORD)
  for (const [username, facultyId] of [
    ['finance.admin', 'finance'],
    ['management.admin', 'management'],
  ]) {
    const created = await api('POST', '/users', {
      token: superToken,
      body: { username, displayName: username, password: 'AdminPass123', role: 'ADMIN', facultyId },
    })
    assert.equal(created.status, 201)
  }
  financeToken = await login('finance.admin', 'AdminPass123')
  managementToken = await login('management.admin', 'AdminPass123')

  const faculties = (await api('GET', '/faculties')).body
  financeCohortId = faculties.find((f: any) => f.id === 'finance').cohorts[0].id
  managementCohortId = faculties.find((f: any) => f.id === 'management').cohorts[0].id
})

after(async () => {
  await closeApp()
})

describe('Հանրային API', () => {
  it('վերադարձնում է ֆակուլտետները կուրսերով', async () => {
    const { status, body } = await api('GET', '/faculties')
    assert.equal(status, 200)
    assert.equal(body.length, 6)
    const management = body.find((f: any) => f.id === 'management')
    assert.ok(management.cohorts.some((c: any) => c.name === 'Սերվիս'))
    assert.equal(management.cohorts.filter((c: any) => c.kind === 'year').length, 5)
  })

  it('տալիս է կարգավորումները առանց մուտքի', async () => {
    const { status, body } = await api('GET', '/settings')
    assert.equal(status, 200)
    assert.equal(body.slotTimes['1-2'].start, '09:30')
  })
})

describe('Մուտք և դերեր', () => {
  it('մերժում է սխալ գաղտնաբառը', async () => {
    const { status } = await api('POST', '/auth/login', { body: { username: 'superadmin', password: 'wrong' } })
    assert.equal(status, 401)
  })

  it('/auth/me-ն վերադարձնում է օգտատիրոջ դերը և ֆակուլտետը', async () => {
    const { body } = await api('GET', '/auth/me', { token: financeToken })
    assert.equal(body.role, 'ADMIN')
    assert.equal(body.facultyId, 'finance')
  })

  it('առանց մուտքի չի թույլատրում խմբագրել', async () => {
    const { status } = await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      body: { day: 'monday', slot: '1-2', streamId: 'stream-1', parts: [lesson('Բանկային գործ', [], [])] },
    })
    assert.equal(status, 401)
  })

  it('ադմինը չի կարող խմբագրել այլ ֆակուլտետի դասացուցակը', async () => {
    const { status } = await api('PUT', `/cohorts/${managementCohortId}/lessons`, {
      token: financeToken,
      body: { day: 'monday', slot: '1-2', streamId: 'stream-1', parts: [lesson('Մենեջմենթ', [], [])] },
    })
    assert.equal(status, 403)
  })

  it('ադմինը չի կարող կառավարել օգտատերերին', async () => {
    assert.equal((await api('GET', '/users', { token: financeToken })).status, 403)
  })

  it('չի թույլատրում ջնջել վերջին գլխավոր ադմինին', async () => {
    const users = (await api('GET', '/users', { token: superToken })).body
    const superAdmin = users.find((u: any) => u.role === 'SUPER_ADMIN')
    const { status } = await api('PATCH', `/users/${superAdmin.id}`, { token: superToken, body: { role: 'ADMIN', facultyId: 'it' } })
    assert.equal(status, 400)
  })
})

describe('Դասեր և բախումներ', () => {
  it('ադմինը պահպանում է իր ֆակուլտետի դասը, և այն երևում է հանրային դասացուցակում', async () => {
    const saved = await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      token: financeToken,
      body: { day: 'monday', slot: '1-2', streamId: 'stream-1', parts: [lesson('Բանկային գործ', ['Սարգսյան Արամ'], ['201'])] },
    })
    assert.equal(saved.status, 200)
    const schedule = (await api('GET', `/cohorts/${financeCohortId}/schedule`)).body
    assert.equal(schedule.lessons.length, 1)
    assert.equal(schedule.lessons[0].parts[0].subject, 'Բանկային գործ')
  })

  it('նույն դասախոսը նույն ժամին այլ ֆակուլտետում արգելվում է, նույնիսկ force-ով', async () => {
    const body = { day: 'monday', slot: '1-2', streamId: 'stream-2', parts: [lesson('Մենեջմենթ', ['Սարգսյան Արամ'], ['305'])] }
    const blocked = await api('PUT', `/cohorts/${managementCohortId}/lessons`, { token: managementToken, body })
    assert.equal(blocked.status, 409)
    assert.equal(blocked.body.details.conflicts[0].kind, 'lecturer')

    const forced = await api('PUT', `/cohorts/${managementCohortId}/lessons`, { token: managementToken, body: { ...body, force: true } })
    assert.equal(forced.status, 409, 'բախումը շրջանցելու հնարավորություն չպետք է լինի')

    const otherTime = await api('PUT', `/cohorts/${managementCohortId}/lessons`, {
      token: managementToken,
      body: { ...body, slot: '3-4' },
    })
    assert.equal(otherTime.status, 200, 'այլ ժամին նույն դասախոսը ազատ է')
  })

  it('զբաղվածության ցուցակը ցույց է տալիս զբաղված դասախոսներին (ամբողջ համալսարան) և լսարանները (միայն նույն մասնաշենք)', async () => {
    const query = '?day=monday&slot=1-2&streamId=stream-2'
    const finance = (await api('GET', `/cohorts/${financeCohortId}/occupancy${query}`, { token: financeToken })).body
    assert.ok(finance.lecturers.some((o: any) => o.name === 'Սարգսյան Արամ' && o.location.streamId === 'stream-1'))
    assert.ok(finance.rooms.some((o: any) => o.name === '201'))

    const management = (await api('GET', `/cohorts/${managementCohortId}/occupancy${query}`, { token: managementToken })).body
    assert.ok(management.lecturers.some((o: any) => o.name === 'Սարգսյան Արամ'), 'դասախոսը զբաղված է ամբողջ համալսարանում')
    assert.ok(!management.rooms.some((o: any) => o.name === '201'), 'այլ ֆակուլտետի լսարանը չի ազդում')

    const own = (await api('GET', `/cohorts/${financeCohortId}/occupancy?day=monday&slot=1-2&streamId=stream-1`, { token: financeToken })).body
    assert.ok(!own.lecturers.some((o: any) => o.location.streamId === 'stream-1' && o.location.cohortId === financeCohortId), 'խմբագրվող վանդակը չի հաշվվում')
  })

  it('համարիչն ու հայտարարը չեն բախվում միմյանց հետ', async () => {
    const first = await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      token: financeToken,
      body: {
        day: 'tuesday',
        slot: '3-4',
        streamId: 'stream-1',
        parts: [lesson('Աուդիտ', ['Ադամյան Մարինե'], ['101']), lesson('Ֆինանսական հաշվառում', ['Աթոյան Վարդան'], ['102'])],
      },
    })
    assert.equal(first.status, 200)
    const check = await api('POST', `/cohorts/${financeCohortId}/lessons/check`, {
      token: financeToken,
      body: {
        day: 'tuesday',
        slot: '3-4',
        streamId: 'stream-2',
        parts: [lesson('Էկոնոմետրիկա', ['Աթոյան Վարդան'], ['103']), lesson('Աուդիտ', ['Ադամյան Մարինե'], ['104'])],
      },
    })
    assert.deepEqual(check.body, [])
  })

  it('ամբողջական դասը բախվում է համարիչի հետ', async () => {
    const check = await api('POST', `/cohorts/${financeCohortId}/lessons/check`, {
      token: financeToken,
      body: { day: 'tuesday', slot: '3-4', streamId: 'stream-3', parts: [lesson('Էկոնոմետրիկա', ['Ադամյան Մարինե'], ['110'])] },
    })
    assert.equal(check.body.length, 1)
  })

  it('նույն լսարանը համարիչում և հայտարարում թույլատրվում է, դասախոսը՝ ոչ', async () => {
    // Նույն լսարանը երկու կեսերում տարբեր շաբաթներ են, ուստի սա բախում չէ
    const sameRoom = {
      day: 'wednesday',
      slot: '1-2',
      streamId: 'stream-1',
      parts: [lesson('Աուդիտ', ['Գրիգորյան Լիլիթ'], ['101']), lesson('Աուդիտ 2', ['Մանուկյան Անի'], ['101'])],
    }
    const roomCheck = await api('POST', `/cohorts/${financeCohortId}/lessons/check`, { token: financeToken, body: sameRoom })
    assert.deepEqual(roomCheck.body, [], 'Նույն լսարանը համարիչ/հայտարարում չպետք է արգելվի')
    const roomSaved = await api('PUT', `/cohorts/${financeCohortId}/lessons`, { token: financeToken, body: sameRoom })
    assert.equal(roomSaved.status, 200)

    // Նույն դասախոսը երկու կեսերում դեռ համարվում է կրկնություն
    const sameLecturer = {
      day: 'wednesday',
      slot: '3-4',
      streamId: 'stream-1',
      parts: [lesson('Աուդիտ', ['Գրիգորյան Լիլիթ'], ['101']), lesson('Աուդիտ', ['Գրիգորյան Լիլիթ'], ['102'])],
    }
    const lecturerCheck = await api('POST', `/cohorts/${financeCohortId}/lessons/check`, {
      token: financeToken,
      body: sameLecturer,
    })
    assert.equal(lecturerCheck.body.length, 1)
    assert.ok(lecturerCheck.body.every((conflict: any) => conflict.isInternal))

    const lecturerSaved = await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      token: financeToken,
      body: { ...sameLecturer, force: true },
    })
    assert.equal(lecturerSaved.status, 409)
  })

  it('մերժում է աղյուսակից դուրս վանդակը', async () => {
    const { status } = await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      token: financeToken,
      body: { day: 'saturday', slot: '1-2', streamId: 'stream-1', parts: [lesson('Աուդիտ', [], [])] },
    })
    assert.equal(status, 400)
  })

  it('դատարկ առարկայով պահպանումը ջնջում է դասը', async () => {
    await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      token: financeToken,
      body: { day: 'friday', slot: '7-8', streamId: 'stream-1', parts: [lesson('Լոգիստիկա', [], [])] },
    })
    await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      token: financeToken,
      body: { day: 'friday', slot: '7-8', streamId: 'stream-1', parts: [lesson('', [], [])] },
    })
    const schedule = (await api('GET', `/cohorts/${financeCohortId}/schedule`)).body
    assert.ok(!schedule.lessons.some((l: any) => l.day === 'friday'))
  })

  it('նոր դասախոսը ավելանում է տեղեկատուին, իսկ ձեռքով նշված լսարանը՝ ոչ (ժամանակավոր է)', async () => {
    const saved = await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      token: financeToken,
      body: { day: 'thursday', slot: '5-6', streamId: 'stream-4', parts: [lesson('Նոր առարկա', ['Նոր Դասախոս'], ['999'])] },
    })
    assert.deepEqual(saved.body.lesson.parts[0].rooms, ['999'], 'լսարանը պահվում է դասում')
    const catalog = (await api('GET', '/faculties/finance/catalog', { token: superToken })).body
    assert.ok(catalog.lecturers.some((item: any) => item.name === 'Նոր Դասախոս'))
    assert.ok(!catalog.rooms.some((item: any) => item.name === '999'), 'լսարանը չպետք է ավելանա տեղեկատուին')
  })

  it('զբաղված լսարանը արգելվում է նույնիսկ force-ով (ROOM_OCCUPIED)', async () => {
    const { status, body } = await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      token: financeToken,
      body: { day: 'monday', slot: '1-2', streamId: 'stream-3', parts: [lesson('Աուդիտ', [], ['201'])], force: true },
    })
    assert.equal(status, 409)
    assert.equal(body.code, 'CONFLICT')
  })

  it('ձեռքով նշված զբաղված լսարանը նույնպես արգելվում է', async () => {
    const { status, body } = await api('PUT', `/cohorts/${financeCohortId}/lessons`, {
      token: financeToken,
      body: { day: 'thursday', slot: '5-6', streamId: 'stream-1', parts: [lesson('Աուդիտ', [], ['999'])], force: true },
    })
    assert.equal(status, 409)
    assert.equal(body.code, 'CONFLICT')
  })

  it('տարբեր ֆակուլտետների նույն համարով լսարանները չեն բախվում (առանձին մասնաշենքեր)', async () => {
    const { status, body } = await api('PUT', `/cohorts/${managementCohortId}/lessons`, {
      token: managementToken,
      body: { day: 'monday', slot: '1-2', streamId: 'stream-3', parts: [lesson('Մենեջմենթ', [], ['201'])] },
    })
    assert.equal(status, 200)
    assert.deepEqual(body.conflicts, [])
  })
})

describe('Կուրսի կարգավորումներ', () => {
  // Կուրսի կառուցվածքը փոխելը ֆակուլտետի կառավարում է՝ MANAGE_FACULTIES
  // թույլտվությամբ։ Դասացուցակ խմբագրելու իրավունքը բավարար չէ։
  it('հոսքը հեռացնելիս ջնջվում են նրա դասերը', async () => {
    const cohort = (await api('GET', `/cohorts/${financeCohortId}`)).body
    const settings = { ...cohort.settings, streams: cohort.settings.streams.slice(0, 3) }
    const { status, body } = await api('PATCH', `/cohorts/${financeCohortId}`, { token: superToken, body: { settings } })
    assert.equal(status, 200)
    assert.equal(body.removedLessons, 1)
  })

  it('ավելացնում է շաբաթ օրը և փոխում դասաժամերի սկիզբը', async () => {
    const cohort = (await api('GET', `/cohorts/${financeCohortId}`)).body
    const settings = { ...cohort.settings, days: [...cohort.settings.days, 'saturday'], daySlotStart: { saturday: '3-4' } }
    const { body } = await api('PATCH', `/cohorts/${financeCohortId}`, { token: superToken, body: { settings } })
    assert.ok(body.cohort.settings.days.includes('saturday'))
    assert.equal(body.cohort.settings.daySlotStart.saturday, '3-4')
  })

  it('ֆակուլտետի ադմինը չի կարող փոխել կուրսի կառուցվածքը', async () => {
    const cohort = (await api('GET', `/cohorts/${financeCohortId}`)).body
    const { status } = await api('PATCH', `/cohorts/${financeCohortId}`, {
      token: financeToken,
      body: { settings: cohort.settings },
    })
    assert.equal(status, 403, 'Պետք է պահանջվի MANAGE_FACULTIES թույլտվությունը')
  })

  it('էջերի հերթականությունը պահպանվում է ադմինի դասավորածով', async () => {
    const before = (await api('GET', '/faculties/finance', { token: superToken })).body.cohorts
    const reversed = [...before].reverse().map((cohort: any) => cohort.id)

    const saved = await api('PATCH', '/faculties/finance/cohorts/order', {
      token: superToken,
      body: { cohortIds: reversed },
    })
    assert.equal(saved.status, 200, JSON.stringify(saved.body))

    const after = (await api('GET', '/faculties/finance', { token: superToken })).body.cohorts
    assert.deepEqual(
      after.map((cohort: any) => cohort.id),
      reversed,
      'Ցանկը վերադարձվում է ուղարկված կարգով',
    )

    // Վերադարձնում ենք սկզբնական կարգը, որ մյուս թեստերը չխաթարվեն
    await api('PATCH', '/faculties/finance/cohorts/order', {
      token: superToken,
      body: { cohortIds: before.map((cohort: any) => cohort.id) },
    })
  })

  it('քննագրաֆիկի հերթականությունը առանձին է դասացուցակի հերթականությունից', async () => {
    const before = (await api('GET', '/faculties/finance', { token: superToken })).body.cohorts
    const ids = before.map((cohort: any) => cohort.id)
    const reversed = [...ids].reverse()
    const examOrder = (cohorts: any[]): string[] =>
      [...cohorts].sort((a, b) => a.examSortOrder - b.examSortOrder).map((cohort) => cohort.id)

    assert.deepEqual(examOrder(before), ids, 'Սկզբում երկու հերթականությունը նույնն է')

    // Քննագրաֆիկի կարգը փոխելիս դասացուցակինը մնում է տեղում
    const exams = await api('PATCH', '/faculties/finance/cohorts/order', {
      token: superToken,
      body: { cohortIds: reversed, scope: 'exams' },
    })
    assert.equal(exams.status, 200, JSON.stringify(exams.body))
    const afterExams = (await api('GET', '/faculties/finance', { token: superToken })).body.cohorts
    assert.deepEqual(afterExams.map((cohort: any) => cohort.id), ids, 'Դասացուցակի կարգը չի փոխվել')
    assert.deepEqual(examOrder(afterExams), reversed, 'Քննագրաֆիկի կարգը փոխվել է')

    // Եվ հակառակը. դասացուցակի կարգը փոխելիս քննագրաֆիկինը մնում է տեղում
    const rotated = [...ids.slice(1), ids[0]]
    const schedule = await api('PATCH', '/faculties/finance/cohorts/order', {
      token: superToken,
      body: { cohortIds: rotated, scope: 'schedule' },
    })
    assert.equal(schedule.status, 200, JSON.stringify(schedule.body))
    const afterSchedule = (await api('GET', '/faculties/finance', { token: superToken })).body.cohorts
    assert.deepEqual(afterSchedule.map((cohort: any) => cohort.id), rotated)
    assert.deepEqual(examOrder(afterSchedule), reversed, 'Քննագրաֆիկի կարգը չի փոխվել')

    const unknown = await api('PATCH', '/faculties/finance/cohorts/order', {
      token: superToken,
      body: { cohortIds: ids, scope: 'plans' },
    })
    assert.equal(unknown.status, 400, 'Անհայտ բաժինը մերժվում է')

    // Նոր էջը երկու ցանկում էլ վերջինն է
    const created = await api('POST', '/faculties/finance/cohorts', {
      token: superToken,
      body: { name: 'Հերթականության ստուգում', kind: 'program' },
    })
    assert.equal(created.status, 201)
    const withNew = (await api('GET', '/faculties/finance', { token: superToken })).body.cohorts
    assert.equal(withNew.at(-1).id, created.body.id)
    assert.equal(examOrder(withNew).at(-1), created.body.id)
    await api('DELETE', `/cohorts/${created.body.id}`, { token: superToken })

    // Վերադարձնում ենք սկզբնական կարգը, որ մյուս թեստերը չխաթարվեն
    await api('PATCH', '/faculties/finance/cohorts/order', { token: superToken, body: { cohortIds: ids, scope: 'exams' } })
    await api('PATCH', '/faculties/finance/cohorts/order', { token: superToken, body: { cohortIds: ids, scope: 'schedule' } })
  })

  it('հերթականությունը պահանջում է ամբողջ ցանկը և չի ընդունում օտար էջ', async () => {
    const cohorts = (await api('GET', '/faculties/finance', { token: superToken })).body.cohorts
    const partial = await api('PATCH', '/faculties/finance/cohorts/order', {
      token: superToken,
      body: { cohortIds: [cohorts[0].id] },
    })
    assert.equal(partial.status, 400)

    const duplicated = await api('PATCH', '/faculties/finance/cohorts/order', {
      token: superToken,
      body: { cohortIds: cohorts.map(() => cohorts[0].id) },
    })
    assert.equal(duplicated.status, 400)

    const forbidden = await api('PATCH', '/faculties/finance/cohorts/order', {
      token: financeToken,
      body: { cohortIds: cohorts.map((cohort: any) => cohort.id) },
    })
    assert.equal(forbidden.status, 403, 'Պահանջվում է MANAGE_FACULTIES')
  })

  it('գլխավոր ադմինը ստեղծում և ջնջում է կուրսը', async () => {
    const created = await api('POST', '/faculties/finance/cohorts', {
      token: superToken,
      body: { name: 'Ջնջվելու կուրս', kind: 'program' },
    })
    assert.equal(created.status, 201)

    const removed = await api('DELETE', `/cohorts/${created.body.id}`, { token: superToken })
    assert.equal(removed.status, 204, 'Ջնջումը պետք է հաջողվի')

    const after = await api('GET', `/cohorts/${created.body.id}`, { token: superToken })
    assert.equal(after.status, 404, 'Ջնջվածը այլևս չպետք է գտնվի')
  })

  it('ֆակուլտետի ադմինը չի կարող կուրս ստեղծել կամ ջնջել', async () => {
    const created = await api('POST', '/faculties/finance/cohorts', {
      token: financeToken,
      body: { name: 'Արգելված կուրս', kind: 'program' },
    })
    assert.equal(created.status, 403)

    const removed = await api('DELETE', `/cohorts/${financeCohortId}`, { token: financeToken })
    assert.equal(removed.status, 403)
  })
})

describe('Հաշվետվություններ', () => {
  it('կազմում է դասախոսի անհատական դասացուցակը', async () => {
    const { body } = await api('GET', `/reports/lecturer-schedule?name=${encodeURIComponent('Սարգսյան Արամ')}`, {
      token: financeToken,
    })
    assert.equal(body.length, 2)
    assert.equal(body[0].day, 'monday')
  })

  it('ցույց է տալիս զբաղված լսարանները', async () => {
    const { body } = await api('GET', '/reports/free-rooms?facultyId=finance&day=monday&slot=1-2', { token: financeToken })
    const room201 = body.flatMap((floor: any) => floor.rooms).find((room: any) => room.name === '201')
    assert.equal(room201.isFree, false)
  })

  it('համալսարանային բախումների հաշվետվությունը գտնում է ներմուծված (հին) տվյալների բախումները', async () => {
    // Բախում կարող է առաջանալ միայն հին տվյալներ ներմուծելիս, ուստի այն ավելացնում ենք ուղղակի բազայում
    appDb.run(
      `INSERT INTO lessons (id, cohort_id, day, slot, stream_id, parts, updated_at, updated_by)
       VALUES ('imported-conflict', ?, 'monday', '1-2', 'stream-4', ?, ?, NULL)`,
      managementCohortId,
      JSON.stringify([lesson('Ներմուծված դաս', ['Սարգսյան Արամ'], [])]),
      new Date().toISOString(),
    )
    const { body } = await api('GET', '/reports/conflicts', { token: superToken })
    assert.ok(body.some((conflict: any) => conflict.name === 'Սարգսյան Արամ'))
  })

  it('որոնումը գտնում է դասերը և տեղեկատուի տարրերը', async () => {
    const { body } = await api('GET', `/reports/search?q=${encodeURIComponent('բանկային')}`, { token: financeToken })
    assert.ok(body.lessons.length >= 1)
    assert.ok(body.catalog.length >= 1)
  })

  // 2026-12-14-ից փոփոխությունների պատմությունը ֆակուլտետի ադմինին փակ է
  it('ֆակուլտետի ադմինը փոփոխությունների պատմությունը չի տեսնում', async () => {
    const { status } = await api('GET', '/change-log', { token: financeToken })
    assert.equal(status, 403)
  })
})

describe('Պահուստավորում', () => {
  it('արտահանում և վերականգնում է ամբողջ բազան', async () => {
    const response = await fetch(`${baseUrl}/api/v1/backup`, { headers: { Authorization: `Bearer ${superToken}` } })
    const backup = (await response.json()) as { lessons: unknown[] }
    const lessonsBefore = backup.lessons.length

    await api('DELETE', '/lessons', { token: superToken })
    const restored = await api('POST', '/backup/restore', { token: superToken, body: backup })
    assert.equal(restored.status, 200)
    assert.equal(restored.body.lessons, lessonsBefore)

    const me = await api('GET', '/auth/me', { token: financeToken })
    assert.equal(me.body.facultyId, 'finance', 'ադմինի կապը ֆակուլտետի հետ պետք է պահպանվի')
  })

  it('ներմուծում է հին տարբերակի Backup JSON ֆայլը', async () => {
    const legacy = {
      version: '8.0',
      allSchedules: {
        'Տնտեսագիտական ֆակուլտետ': {
          '2-րդ կուրս': {
            'monday-1-2-stream-5': { course: 'Էկոնոմետրիկա', prof: 'Բարսեղյան Վահե, Ադամյան Մարինե', room: '301' },
            'tuesday-9-10-stream-1': {
              course: { type: 'split', items: ['Մակրո', 'Միկրո'], part1: 'Մակրո', part2: 'Միկրո' },
              prof: { type: 'split', part1: 'Աթոյան Վարդան', part2: '' },
              room: { type: 'split', part1: '201', part2: '202' },
            },
          },
        },
      },
    }
    const { status, body } = await api('POST', '/backup/restore', { token: superToken, body: legacy })
    assert.equal(status, 200)
    assert.equal(body.lessons, 2)

    const economics = (await api('GET', '/faculties/economics')).body
    const cohort = economics.cohorts.find((c: any) => c.name === '2-րդ կուրս')
    assert.equal(cohort.settings.streams.length, 5)
    assert.equal(cohort.settings.daySlotStart.tuesday, undefined)
    const schedule = (await api('GET', `/cohorts/${cohort.id}/schedule`)).body
    const split = schedule.lessons.find((l: any) => l.day === 'tuesday')
    assert.equal(split.parts.length, 2)
    assert.deepEqual(split.parts[0].lecturers, ['Աթոյան Վարդան'])
    const whole = schedule.lessons.find((l: any) => l.day === 'monday')
    assert.deepEqual(whole.parts[0].lecturers, ['Բարսեղյան Վահե', 'Ադամյան Մարինե'])
  })
})
