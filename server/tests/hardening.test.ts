import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import type { Database } from '../src/core/database/database.ts'
import { getClientIp } from '../src/core/http/http-server.ts'
import { StaticFiles } from '../src/core/http/static-files.ts'

/**
 * Անվտանգության և ամրության ամրապնդումների թեստեր՝
 * մասերի սահմանը, բախումները, պլանի ժամաքանակը հաստատելիս, պահուստի վերականգնումը,
 * մուտքի սահմանափակումը, JWT-ն, տեղեկատուի/հաշվետվությունների հասանելիությունը և
 * ստատիկ ֆայլերի սպասարկումը։
 */
const SUPER_PASSWORD = 'SuperSecret123'
const ADMIN_PASSWORD = 'AdminPass123'
const JWT_SECRET = 'test-secret'

interface TestApp {
  baseUrl: string
  db: Database
  close: () => Promise<void>
}

let app: TestApp
let superToken = ''
let financeToken = ''
let managementToken = ''
let financeCohortA = ''
let financeCohortB = ''
let financeCohortC = ''
let managementCohort = ''
let superUserId = ''

const silent = async <T>(work: () => Promise<T>): Promise<T> => {
  const originalLog = console.log
  const originalTable = console.table
  console.log = () => {}
  console.table = () => {}
  try {
    return await work()
  } finally {
    console.log = originalLog
    console.table = originalTable
  }
}

const startApp = async (databaseFile = ':memory:'): Promise<TestApp> => {
  const created = await silent(() =>
    createApp({
      ...APP_CONFIG,
      databaseFile,
      jwtSecret: JWT_SECRET,
      clientDistDir: '/nonexistent',
      trustProxy: true,
      superAdmin: { username: 'superadmin', password: SUPER_PASSWORD },
    }),
  )
  await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${(created.server.address() as AddressInfo).port}/api/v1`
  return {
    baseUrl,
    db: created.db,
    close: () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve()))),
  }
}

const api = async <T = any>(
  baseUrl: string,
  method: string,
  path: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text) as T) : (undefined as T) }
}

const login = async (baseUrl: string, username: string, password: string): Promise<string> => {
  const { status, body } = await api(baseUrl, 'POST', '/auth/login', { body: { username, password } })
  assert.equal(status, 200, `Մուտքը ձախողվեց ${username}-ի համար`)
  return body.token
}

const lesson = (subject: string, lecturers: string[], rooms: string[]) => ({ subject, lecturers, rooms })

before(async () => {
  app = await startApp()
  const call = <T = any>(method: string, path: string, options?: { token?: string; body?: unknown }) =>
    api<T>(app.baseUrl, method, path, options)

  superToken = await login(app.baseUrl, 'superadmin', SUPER_PASSWORD)
  for (const [username, facultyId] of [
    ['finance.admin', 'finance'],
    ['management.admin', 'management'],
  ]) {
    const created = await call('POST', '/users', {
      token: superToken,
      body: { username, displayName: username, password: ADMIN_PASSWORD, role: 'ADMIN', facultyId },
    })
    assert.equal(created.status, 201)
  }
  financeToken = await login(app.baseUrl, 'finance.admin', ADMIN_PASSWORD)
  managementToken = await login(app.baseUrl, 'management.admin', ADMIN_PASSWORD)

  const faculties = (await call('GET', '/faculties')).body
  const finance = faculties.find((faculty: any) => faculty.id === 'finance')
  const management = faculties.find((faculty: any) => faculty.id === 'management')
  financeCohortA = finance.cohorts[0].id
  financeCohortB = finance.cohorts[1].id
  financeCohortC = finance.cohorts[2].id
  managementCohort = management.cohorts[0].id
  const users = (await call('GET', '/users', { token: superToken })).body
  superUserId = users.find((user: any) => user.role === 'SUPER_ADMIN').id
})

after(async () => {
  await app.close()
})

describe('Դասի մասեր և բախումներ', () => {
  it('երեք մասով դաս չի ընդունվում (մոդելը՝ երկու կես)', async () => {
    const three = await api(app.baseUrl, 'PUT', `/cohorts/${financeCohortA}/lessons`, {
      token: financeToken,
      body: {
        day: 'friday',
        slot: '1-2',
        streamId: 'stream-1',
        parts: [lesson('Ա', [], []), lesson('Բ', [], []), lesson('Գ', [], [])],
      },
    })
    assert.equal(three.status, 400)

    const two = await api(app.baseUrl, 'PUT', `/cohorts/${financeCohortA}/lessons`, {
      token: financeToken,
      body: {
        day: 'friday',
        slot: '1-2',
        streamId: 'stream-1',
        parts: [lesson('Կես դաս', [], []), lesson('', [], [])],
      },
    })
    assert.equal(two.status, 200, 'Երկու մաս (համարիչ/հայտարար) թույլատրելի է')
  })

  it('նույն դասախոսը չի կրկնվում նույն ժամին նույն ֆակուլտետի երկու կուրսում', async () => {
    const first = await api(app.baseUrl, 'PUT', `/cohorts/${financeCohortA}/lessons`, {
      token: financeToken,
      body: { day: 'friday', slot: '7-8', streamId: 'stream-1', parts: [lesson('Առաջին', ['Կրկնակի Դասախոս'], ['701'])] },
    })
    assert.equal(first.status, 200)

    const sameLecturer = await api(app.baseUrl, 'PUT', `/cohorts/${financeCohortB}/lessons`, {
      token: financeToken,
      body: {
        day: 'friday',
        slot: '7-8',
        streamId: 'stream-1',
        parts: [lesson('Երկրորդ', ['Կրկնակի Դասախոս'], ['702'])],
        force: true,
      },
    })
    assert.equal(sameLecturer.status, 409, 'Կրկնակի դասախոսը չպետք է անցնի, նույնիսկ force-ով')
    assert.ok(sameLecturer.body.details.conflicts.some((conflict: any) => conflict.kind === 'lecturer'))

    const sameRoom = await api(app.baseUrl, 'PUT', `/cohorts/${financeCohortB}/lessons`, {
      token: financeToken,
      body: { day: 'friday', slot: '7-8', streamId: 'stream-1', parts: [lesson('Երկրորդ', ['Այլ Դասախոս'], ['701'])], force: true },
    })
    assert.equal(sameRoom.status, 409, 'Նույն լսարանը չպետք է անցնի')
    assert.ok(sameRoom.body.details.conflicts.some((conflict: any) => conflict.kind === 'room'))

    const otherRoom = await api(app.baseUrl, 'PUT', `/cohorts/${financeCohortB}/lessons`, {
      token: financeToken,
      body: { day: 'friday', slot: '7-8', streamId: 'stream-1', parts: [lesson('Երկրորդ', ['Այլ Դասախոս'], ['702'])] },
    })
    assert.equal(otherRoom.status, 200)

    const otherTime = await api(app.baseUrl, 'PUT', `/cohorts/${financeCohortB}/lessons`, {
      token: financeToken,
      body: { day: 'friday', slot: '5-6', streamId: 'stream-1', parts: [lesson('Երրորդ', ['Կրկնակի Դասախոս'], ['703'])] },
    })
    assert.equal(otherTime.status, 200, 'Այլ ժամին նույն դասախոսը ազատ է')
  })
})

describe('Կուրսի բաժինը պետք է պատկաներ նույն ֆակուլտետին', () => {
  it('այլ ֆակուլտետի կամ անհայտ բաժինով կուրս չի ստեղծվում', async () => {
    const managementDivision = await api(app.baseUrl, 'POST', '/faculties/management/divisions', {
      token: superToken,
      body: { name: 'Կցված փորձարկում' },
    })
    assert.equal(managementDivision.status, 201)

    const crossFaculty = await api(app.baseUrl, 'POST', '/faculties/finance/cohorts', {
      token: financeToken,
      body: { name: 'Խորհրդավոր կուրս', divisionId: managementDivision.body.id },
    })
    assert.equal(crossFaculty.status, 400, 'Այլ ֆակուլտետի բաժինը չպետք է կցվի')

    const unknown = await api(app.baseUrl, 'POST', '/faculties/finance/cohorts', {
      token: financeToken,
      body: { name: 'Անհայտ բաժնով կուրս', divisionId: 'no-such-division' },
    })
    assert.equal(unknown.status, 400)

    const ownDivision = await api(app.baseUrl, 'POST', '/faculties/finance/divisions', {
      token: superToken,
      body: { name: 'Սեփական փորձարկում' },
    })
    const own = await api(app.baseUrl, 'POST', '/faculties/finance/cohorts', {
      token: financeToken,
      body: { name: 'Սեփական կուրս', divisionId: ownDivision.body.id },
    })
    assert.equal(own.status, 201, 'Սեփական ֆակուլտետի բաժինը թույլատրելի է')
    assert.equal(own.body.divisionId, ownDivision.body.id)
  })
})

describe('Պլանի հաստատումը ենթարկվում է ժամաքանակին', () => {
  it('ժամաքանակը գերազանցող դասերի դեպքում հաստատումը մերժվում է 409-ով', async () => {
    for (const [day, slot] of [
      ['monday', '1-2'],
      ['tuesday', '3-4'],
    ]) {
      const saved = await api(app.baseUrl, 'PUT', `/cohorts/${financeCohortC}/lessons`, {
        token: financeToken,
        body: { day, slot, streamId: 'stream-1', parts: [lesson('Ժամավճար', [], [])] },
      })
      assert.equal(saved.status, 200)
    }

    const plan = await api(app.baseUrl, 'POST', `/cohorts/${financeCohortC}/plan/subjects`, {
      token: superToken,
      body: { subject: 'Ժամավճար', hours: 16 },
    })
    assert.equal(plan.status, 200)

    const publish = await api(app.baseUrl, 'POST', `/cohorts/${financeCohortC}/plan/publish`, { token: superToken })
    assert.equal(publish.status, 409, '16 ժամը (0,5 մուտք) չի կարող ծածկել 2 մուտք')
    assert.equal(publish.body.code, 'CONFLICT')
    assert.equal(publish.body.details.subject, 'Ժամավճար')
    assert.equal(publish.body.details.maxEntries, 0.5)
    assert.equal(publish.body.details.usedEntries, 2)
    assert.equal(publish.body.details.streamId, 'stream-1')

    const asGuest = await api(app.baseUrl, 'GET', `/cohorts/${financeCohortC}/plan`)
    assert.equal(asGuest.body.published, null, 'Մերժված հաստատումը չպետք է փոխեր պլանը')

    const fixed = await api(app.baseUrl, 'POST', `/cohorts/${financeCohortC}/plan/subjects`, {
      token: superToken,
      body: { subject: 'Ժամավճար', hours: 64 },
    })
    assert.equal(fixed.status, 200)
    const published = await api(app.baseUrl, 'POST', `/cohorts/${financeCohortC}/plan/publish`, { token: superToken })
    assert.equal(published.status, 200)
    assert.equal(published.body.published.subjects[0].hours, 64)
  })
})

describe('Պահուստային պատճենի վերականգնում', () => {
  it('թերի ֆայլը չի ջնջում տվյալները', async () => {
    const backup = (await api(app.baseUrl, 'GET', '/backup', { token: superToken })).body
    const before = (await api(app.baseUrl, 'GET', '/faculties')).body.length

    const empty = await api(app.baseUrl, 'POST', '/backup/restore', {
      token: superToken,
      body: { ...backup, faculties: [], cohorts: [], lessons: [], catalog: [] },
    })
    assert.equal(empty.status, 400, 'Դատարկ ցուցակներով «պահուստը» պետք է մերժվի')

    const version = await api(app.baseUrl, 'POST', '/backup/restore', {
      token: superToken,
      body: { ...backup, version: 99 },
    })
    assert.equal(version.status, 400)

    const unknownCohort = await api(app.baseUrl, 'POST', '/backup/restore', {
      token: superToken,
      body: {
        ...backup,
        lessons: [
          ...backup.lessons,
          {
            id: 'ghost-lesson',
            cohortId: 'no-such-cohort',
            day: 'monday',
            slot: '1-2',
            streamId: 'stream-1',
            parts: [lesson('Ուրվական', [], [])],
          },
        ],
      },
    })
    assert.equal(unknownCohort.status, 400)
    assert.ok(Array.isArray(unknownCohort.body.details.problems))
    assert.ok(unknownCohort.body.details.problems.some((problem: string) => problem.includes('no-such-cohort')))

    const after = (await api(app.baseUrl, 'GET', '/faculties')).body.length
    assert.equal(after, before, 'Մերժված վերականգնումը չպետք է դիպչեր տվյալներին')

    const restored = await api(app.baseUrl, 'POST', '/backup/restore', { token: superToken, body: backup })
    assert.equal(restored.status, 200, 'Ճիշտ ֆայլը պետք է վերականգնվի')
  })

  it('վերականգնումից առաջ ստեղծում է բազայի ֆայլի պատճեն', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'asue-backup-'))
    const fileApp = await startApp(join(dir, 'schedule.db'))
    try {
      const token = await login(fileApp.baseUrl, 'superadmin', SUPER_PASSWORD)
      const backup = (await api(fileApp.baseUrl, 'GET', '/backup', { token })).body
      const restored = await api(fileApp.baseUrl, 'POST', '/backup/restore', { token, body: backup })
      assert.equal(restored.status, 200)
      assert.equal(typeof restored.body.snapshot, 'string')
      assert.ok(existsSync(restored.body.snapshot), 'Պատճենի ֆայլը պետք է գոյություն ունենա')
    } finally {
      await fileApp.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('Մուտքի սահմանափակում', () => {
  const attempt = (username: string, forwardedFor?: string) =>
    api(app.baseUrl, 'POST', '/auth/login', {
      body: { username, password: 'wrong-password' },
      headers: forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {},
    })

  it('նույն IP-ից կրկնվող փորձերը արգելվում են', async () => {
    const statuses: number[] = []
    for (let index = 0; index < 12; index++) statuses.push((await attempt('ghost-fixed', '10.10.10.10')).status)
    assert.equal(statuses.filter((status) => status === 401).length, 10)
    assert.equal(statuses.filter((status) => status === 429).length, 2)
  })

  it('IP-ն փոխելով հնարավոր չէ շրջանցել սահմանը', async () => {
    const statuses: number[] = []
    for (let index = 0; index < 12; index++) {
      statuses.push((await attempt('ghost-rotate', `10.20.${index}.1`)).status)
    }
    assert.equal(statuses.filter((status) => status === 401).length, 10, 'Առաջին 10-ը՝ սխալ գաղտնաբառ')
    assert.equal(statuses.filter((status) => status === 429).length, 2, 'Մուտքանվան հաշվիչը պետք է կանգնեցնի')
  })

  it('X-Forwarded-For-ից վերցվում է միայն ամենաաջ hop-ը', () => {
    const request = (forwardedFor: string | string[] | undefined) =>
      ({
        headers: forwardedFor === undefined ? {} : { 'x-forwarded-for': forwardedFor },
        socket: { remoteAddress: '9.9.9.9' },
      }) as unknown as IncomingMessage

    // Առանց TRUST_PROXY-ի գլխագիրը անտեսվում է
    assert.equal(getClientIp(request('1.1.1.1, 2.2.2.2'), false), '9.9.9.9')
    // Կեղծ ձախ արժեքը չի ազդում. IP-ն վերցվում է աջից
    assert.equal(getClientIp(request('1.1.1.1, 2.2.2.2'), true), '2.2.2.2')
    assert.equal(getClientIp(request(undefined), true), '9.9.9.9')
    assert.equal(getClientIp(request(['1.1.1.1', '3.3.3.3']), true), '3.3.3.3')
  })
})

describe('JWT', () => {
  it('HS256-ից տարբեր alg-ով token չի ընդունվում', async () => {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const now = Math.floor(Date.now() / 1000)
    const header = encode({ alg: 'HS512', typ: 'JWT' })
    const payload = encode({ sub: superUserId, role: 'SUPER_ADMIN', iat: now, exp: now + 3600 })
    // Ստորագրությունը ճիշտ HMAC-SHA256 է, բայց header-ը՝ այլ ալգորիթմ
    const signature = createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64url')

    const me = await api(app.baseUrl, 'GET', '/auth/me', { token: `${header}.${payload}.${signature}` })
    assert.equal(me.status, 401, 'Այլ alg-ով token-ը պետք է մերժվի')

    assert.equal((await api(app.baseUrl, 'GET', '/auth/me', { token: superToken })).status, 200)
  })
})

describe('Տեղեկատուի և հաշվետվությունների հասանելիությունը', () => {
  it('տեղեկատուն փակ է անանուն և այլ ֆակուլտետի ադմինի համար', async () => {
    assert.equal((await api(app.baseUrl, 'GET', '/faculties/finance/catalog')).status, 401)

    const own = await api(app.baseUrl, 'GET', '/faculties/finance/catalog', { token: financeToken })
    assert.equal(own.status, 200)
    assert.ok(Array.isArray(own.body.subjects))

    const other = await api(app.baseUrl, 'GET', '/faculties/management/catalog', { token: financeToken })
    assert.equal(other.status, 403)

    // Դասախոսների անունները փակ են անանունին (էջը մուտք է պահանջում)
    assert.equal((await api(app.baseUrl, 'GET', '/catalog/lecturers')).status, 401)
    const lecturers = await api(app.baseUrl, 'GET', '/catalog/lecturers', { token: financeToken })
    assert.equal(lecturers.status, 200)
    assert.ok(Array.isArray(lecturers.body))
  })

  it('ազատ լսարաններն ու բախումները սահմանափակված են սեփական ֆակուլտետով', async () => {
    const ownRooms = await api(app.baseUrl, 'GET', '/reports/free-rooms?facultyId=finance&day=monday&slot=1-2', {
      token: financeToken,
    })
    assert.equal(ownRooms.status, 200)

    const otherRooms = await api(app.baseUrl, 'GET', '/reports/free-rooms?facultyId=management&day=monday&slot=1-2', {
      token: financeToken,
    })
    assert.equal(otherRooms.status, 403, 'Այլ ֆակուլտետի լսարանները չպետք է երևան')

    const otherConflicts = await api(app.baseUrl, 'GET', '/reports/conflicts?facultyId=management', { token: financeToken })
    assert.equal(otherConflicts.status, 403)

    const ownConflicts = await api(app.baseUrl, 'GET', '/reports/conflicts', { token: financeToken })
    assert.equal(ownConflicts.status, 200)
    assert.ok(ownConflicts.body.every((conflict: any) => conflict.locations.some((location: any) => location.facultyId === 'finance')))

    const asSuper = await api(app.baseUrl, 'GET', '/reports/conflicts?facultyId=management', { token: superToken })
    assert.equal(asSuper.status, 200, 'Գլխավոր ադմինը տեսնում է բոլորին')
  })

  it('որոնումը չի ցույց տալիս այլ ֆակուլտետի դասերը ադմինին', async () => {
    const saved = await api(app.baseUrl, 'PUT', `/cohorts/${managementCohort}/lessons`, {
      token: managementToken,
      body: { day: 'monday', slot: '3-4', streamId: 'stream-1', parts: [lesson('Կառավարման որոնված', ['Որոնման Դասախոս'], [])] },
    })
    assert.equal(saved.status, 200)

    const asFinance = await api(app.baseUrl, 'GET', `/reports/search?q=${encodeURIComponent('Կառավարման որոնված')}`, {
      token: financeToken,
    })
    assert.equal(asFinance.body.lessons.length, 0)

    const asSuper = await api(app.baseUrl, 'GET', `/reports/search?q=${encodeURIComponent('Կառավարման որոնված')}`, {
      token: superToken,
    })
    assert.ok(asSuper.body.lessons.length >= 1)
  })

  it('սևագիր կուրսի պլանն ու դասերը չեն արտահոսում', async () => {
    const created = await api(app.baseUrl, 'POST', '/faculties', { token: superToken, body: { name: 'Սևագիր փորձ' } })
    assert.equal(created.status, 201)
    const draftCohortId = created.body.cohorts[0].id
    const saved = await api(app.baseUrl, 'PUT', `/cohorts/${draftCohortId}/lessons`, {
      token: superToken,
      body: { day: 'monday', slot: '1-2', streamId: 'stream-1', parts: [lesson('Սևագիր առարկա', [], [])] },
    })
    assert.equal(saved.status, 200)

    const guestPlan = await api(app.baseUrl, 'GET', `/cohorts/${draftCohortId}/plan`)
    assert.equal(guestPlan.status, 404, 'Սևագիր կուրսի պլանը հանրային չէ')
    assert.equal((await api(app.baseUrl, 'GET', `/cohorts/${draftCohortId}/plan`, { token: financeToken })).status, 404)

    const asFinance = await api(app.baseUrl, 'GET', `/reports/search?q=${encodeURIComponent('Սևագիր առարկա')}`, {
      token: financeToken,
    })
    assert.equal(asFinance.body.lessons.length, 0, 'Սևագիր դասը չպետք է երևա ադմինի որոնման մեջ')

    const asSuper = await api(app.baseUrl, 'GET', `/reports/search?q=${encodeURIComponent('Սևագիր առարկա')}`, {
      token: superToken,
    })
    assert.ok(asSuper.body.lessons.length >= 1, 'Գլխավոր ադմինը տեսնում է սևագիրը')
  })
})

describe('Փոփոխությունների մատյան', () => {
  it('limit-ը սեղմվում է թույլատրելի սահմանի մեջ', async () => {
    for (const value of ['-5', '0', '999999', 'abc']) {
      const { status, body } = await api(app.baseUrl, 'GET', `/change-log?limit=${value}`, { token: superToken })
      assert.equal(status, 200)
      assert.ok(Array.isArray(body))
      assert.ok(body.length <= 500)
    }
  })
})

describe('Ստատիկ ֆայլեր', () => {
  const createResponse = () => {
    const chunks: Buffer[] = []
    const state = { status: 0, headers: {} as Record<string, string> }
    const writable = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk))
        callback()
      },
    })
    const res = writable as unknown as ServerResponse
    ;(res as any).writeHead = (status: number, headers?: Record<string, string>) => {
      state.status = status
      state.headers = headers ?? {}
      return res
    }
    ;(res as any).headersSent = false
    return {
      res,
      state,
      finished: () => new Promise<void>((resolve) => writable.once('finish', () => resolve())),
      body: () => Buffer.concat(chunks).toString('utf8'),
    }
  }

  it('HEAD-ը վերադարձնում է գլխագրերը՝ առանց մարմնի', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'asue-static-head-'))
    try {
      writeFileSync(join(dir, 'index.html'), '<!doctype html><title>t</title>')
      const script = 'console.log(1)'
      writeFileSync(join(dir, 'app.js'), script)
      const files = new StaticFiles(dir)
      const response = createResponse()
      const finished = response.finished()
      files.serve('/app.js', response.res, 'HEAD')
      await finished
      assert.equal(response.state.status, 200)
      assert.equal(response.state.headers['Content-Length'], String(Buffer.byteLength(script)))
      assert.equal(response.body(), '', 'HEAD-ը մարմին չի վերադարձնում')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('բացակայող asset-ը 404 է, իսկ անհայտ էջը՝ index.html', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'asue-static-assets-'))
    try {
      writeFileSync(join(dir, 'index.html'), '<!doctype html><title>t</title>')
      const files = new StaticFiles(dir)

      const asset = createResponse()
      const assetFinished = asset.finished()
      files.serve('/assets/missing-hash.js', asset.res)
      await assetFinished
      assert.equal(asset.state.status, 404, 'թերի կառուցումը չպետք է քողարկվի index.html-ով')

      const page = createResponse()
      const pageFinished = page.finished()
      files.serve('/schedule/some-cohort', page.res)
      await pageFinished
      assert.equal(page.state.status, 200)
      assert.match(page.body(), /<title>t<\/title>/, 'SPA երթուղիները մատուցում են index.html')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('անհետացած index.html-ը 404 է, ոչ թե սերվերի խափանում', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'asue-static-gone-'))
    try {
      const indexPath = join(dir, 'index.html')
      writeFileSync(indexPath, '<!doctype html><title>t</title>')
      const files = new StaticFiles(dir)
      assert.equal(files.isEnabled, true)
      // Ֆայլը անհետանում է սերվերի մեկնարկից հետո (օր.՝ dist-ը վերակառուցվում է)
      unlinkSync(indexPath)
      const response = createResponse()
      const finished = response.finished()
      files.serve('/missing-page', response.res)
      await finished
      assert.equal(response.state.status, 404)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('Կուրսի կարգավորումները պահպանում են հեռակա ռեժիմը', () => {
  it('անհայտ (session) դաշտերը չեն կորչում, հայտնիները՝ թարմացվում են', async () => {
    const created = await api(app.baseUrl, 'POST', '/faculties/finance/cohorts', {
      token: superToken,
      body: { name: 'Հեռակա ռեժիմի փորձարկում', studyForm: 'part_time' },
    })
    assert.equal(created.status, 201)
    const cohortId = created.body.id

    // Այս դաշտերը գրում է հեռակա դասացուցակի ներմուծումը (import-distance-schedules.ts)
    const sessionSettings = {
      streams: [{ id: 'stream-1', name: '1-ին հոսք' }],
      days: [],
      daySlotStart: {},
      slotTimes: { '1-2': { start: '09:00', end: '10:20' } },
      mode: 'session',
      sessionDates: ['2026-11-09', '2026-11-10', '2026-11-11'],
      sessionSlotStart: '5-6',
    }
    app.db.run('UPDATE cohorts SET settings = ? WHERE id = ?', JSON.stringify(sessionSettings), cohortId)

    const updated = await api(app.baseUrl, 'PATCH', `/cohorts/${cohortId}`, {
      token: financeToken,
      body: {
        settings: {
          streams: [
            { id: 'stream-1', name: 'Հիմնական հոսք' },
            { id: 'stream-2', name: '2-րդ հոսք' },
          ],
          days: ['monday', 'tuesday'],
          daySlotStart: { tuesday: '3-4' },
        },
      },
    })
    assert.equal(updated.status, 200)
    // Հայտնի դաշտերը թարմացել են, պատասխանի ձևը՝ նույնը
    assert.deepEqual(updated.body.cohort.settings.days, ['monday', 'tuesday'])
    assert.equal(updated.body.cohort.settings.streams.length, 2)
    assert.equal(updated.body.cohort.settings.streams[1].name, '2-րդ հոսք')
    assert.equal(updated.body.cohort.settings.daySlotStart.tuesday, '3-4')
    assert.equal(typeof updated.body.removedLessons, 'number')
    // Հայտնի չեղած դաշտերը մնում են
    assert.equal(updated.body.cohort.settings.mode, 'session')

    const row = app.db.get<{ settings: string }>('SELECT settings FROM cohorts WHERE id = ?', cohortId)
    assert.ok(row)
    const stored = JSON.parse(row.settings) as Record<string, any>
    assert.equal(stored.mode, 'session', 'Հեռակա ռեժիմը չպետք է կորչի')
    assert.deepEqual(stored.sessionDates, ['2026-11-09', '2026-11-10', '2026-11-11'])
    assert.equal(stored.sessionSlotStart, '5-6')
    assert.deepEqual(stored.slotTimes, { '1-2': { start: '09:00', end: '10:20' } }, 'Ժամերը պահպանվում են')
    assert.deepEqual(stored.days, ['monday', 'tuesday'])
    assert.equal(stored.streams.length, 2, 'Հոսքերի փոփոխությունը պետք է կիրառվի')
  })
})

describe('Կուրսի հրապարակումը պահանջում է հրապարակված ֆակուլտետ', () => {
  it('սևագիր ֆակուլտետի կուրսը չի հրապարակվում, իսկ ֆակուլտետից հետո՝ հրապարակվում է', async () => {
    const faculty = await api(app.baseUrl, 'POST', '/faculties', {
      token: superToken,
      body: { name: 'Սևագիր ֆակուլտետ՝ կուրսի հրապարակման համար' },
    })
    assert.equal(faculty.status, 201)
    assert.equal(faculty.body.isPublished, false)
    const cohortId = faculty.body.cohorts[0].id

    const rejected = await api(app.baseUrl, 'POST', `/cohorts/${cohortId}/publish`, { token: superToken })
    assert.equal(rejected.status, 400, 'Սևագիր ֆակուլտետի կուրսը չպետք է հրապարակվի')
    assert.match(rejected.body.message, /ֆակուլտետ/)

    const stillDraft = await api(app.baseUrl, 'GET', `/cohorts/${cohortId}`, { token: superToken })
    assert.equal(stillDraft.body.isPublished, false, 'Մերժված հրապարակումը չպետք է փոխեր վիճակը')

    const publishedFaculty = await api(app.baseUrl, 'POST', `/faculties/${faculty.body.id}/publish`, { token: superToken })
    assert.equal(publishedFaculty.status, 200)
    assert.equal(
      publishedFaculty.body.cohorts.find((cohort: any) => cohort.id === cohortId).isPublished,
      true,
      'Ֆակուլտետի հրապարակմամբ հրապարակվում են նաև նրա կուրսերը',
    )

    const again = await api(app.baseUrl, 'POST', `/cohorts/${cohortId}/publish`, { token: superToken })
    assert.equal(again.status, 200, 'Հրապարակված ֆակուլտետի կուրսը կարելի է հրապարակել')
    assert.equal(again.body.isPublished, true)
  })
})
