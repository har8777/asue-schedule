import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Ընդհանուր ընտրովի (2026-12-27). ընտրովի խումբը («/կN», ոչ օտար լեզու) մեկ
 * հոսքում դնելիս գրվում է կուրսի բոլոր հոսքերում նույն օրը, նույն ժամին,
 * փոխվում և ջնջվում է միասին, իսկ հոսքերի միջև նույն դասախոսը/լսարանը բախում չէ։
 */
const SUPER_PASSWORD = 'SuperSecret123'

let baseUrl = ''
let close: () => Promise<void> = async () => undefined
let token = ''
let cohortId = ''
let otherCohortId = ''

const api = async <T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text) as T) : (undefined as T) }
}

const ELECTIVE = [
  { subject: 'Արժեթղթավորում /կ5', lecturers: ['Աբրահամյան Մարինա'], rooms: ['201'] },
  { subject: 'Բանկային նորագույն տեխնոլոգիաներ /կ5', lecturers: ['Ալավերդյան Հեղինե'], rooms: ['212'] },
]
const key = (streamId: string, day = 'monday', slot = '3-4') => ({ day, slot, streamId })
const lessonsAt = async (day = 'monday', slot = '3-4') => {
  const schedule = (await api('GET', `/cohorts/${cohortId}/schedule`)).body
  return (schedule.lessons as any[]).filter((lesson) => lesson.day === day && lesson.slot === slot)
}

before(async () => {
  const originalLog = console.log
  console.log = () => {}
  const created = await createApp({
    ...APP_CONFIG,
    databaseFile: ':memory:',
    jwtSecret: 'shared-electives-secret',
    clientDistDir: '/nonexistent',
    superAdmin: { username: 'superadmin', password: SUPER_PASSWORD },
  }).finally(() => (console.log = originalLog))
  await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(created.server.address() as AddressInfo).port}/api/v1`
  close = () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve())))

  const login = await api('POST', '/auth/login', { username: 'superadmin', password: SUPER_PASSWORD })
  token = login.body.token
  const faculties = (await api('GET', '/faculties')).body
  const finance = faculties.find((f: any) => f.id === 'finance')
  cohortId = finance.cohorts[0].id
  otherCohortId = finance.cohorts[1].id
})

after(async () => {
  await close()
})

describe('Ընդհանուր ընտրովի', () => {
  beforeEach(async () => {
    await api('DELETE', `/cohorts/${cohortId}/lessons`)
    await api('DELETE', `/cohorts/${otherCohortId}/lessons`)
  })

  it('մեկ հոսքում դնելիս գրվում է բոլոր հոսքերում', async () => {
    const saved = await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-1'), parts: ELECTIVE })
    assert.equal(saved.status, 200)
    const lessons = await lessonsAt()
    assert.deepEqual(lessons.map((lesson) => lesson.streamId).sort(), ['stream-1', 'stream-2', 'stream-3', 'stream-4'])
    for (const lesson of lessons) assert.deepEqual(lesson.parts, ELECTIVE)
  })

  it('փոխարինում է մյուս հոսքերի հին դասը', async () => {
    const normal = [{ subject: 'Մաթեմատիկա', lecturers: ['Աբրահամյան Մարինա'], rooms: ['201'] }]
    assert.equal((await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-2'), parts: normal })).status, 200)
    // Նույն դասախոսը/լսարանը հին դասում բախում չէ, քանի որ այն փոխարինվում է
    assert.equal((await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-1'), parts: ELECTIVE })).status, 200)
    const stream2 = (await lessonsAt()).find((lesson) => lesson.streamId === 'stream-2')
    assert.deepEqual(stream2.parts, ELECTIVE)
  })

  it('փոփոխությունը և ջնջումը կիրառվում են բոլոր հոսքերում', async () => {
    await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-1'), parts: ELECTIVE })
    const changed = [ELECTIVE[0], { ...ELECTIVE[1], rooms: ['311'] }]
    assert.equal((await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-3'), parts: changed })).status, 200)
    for (const lesson of await lessonsAt()) assert.deepEqual(lesson.parts, changed)

    assert.equal((await api('POST', `/cohorts/${cohortId}/lessons/delete`, key('stream-4'))).status, 204)
    assert.equal((await lessonsAt()).length, 0)
  })

  it('սովորական դասով փոխարինելիս ընտրովին հանվում է բոլոր հոսքերից', async () => {
    await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-1'), parts: ELECTIVE })
    const normal = [{ subject: 'Մաթեմատիկա', lecturers: [], rooms: [] }]
    assert.equal((await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-2'), parts: normal })).status, 200)
    const lessons = await lessonsAt()
    assert.equal(lessons.length, 1)
    assert.equal(lessons[0].streamId, 'stream-2')
  })

  it('հոսքերի միջև բախում չէ, իսկ ուրիշ կուրսի հետ՝ բախում է', async () => {
    await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-1'), parts: ELECTIVE })
    const report = (await api('GET', '/reports/conflicts')).body as any[]
    assert.equal(report.length, 0)

    // Ուրիշ կուրսում նույն դասախոսը նույն ժամին՝ բախում
    const clash = [{ subject: 'Մաթեմատիկա', lecturers: ['Աբրահամյան Մարինա'], rooms: [] }]
    const result = await api('PUT', `/cohorts/${otherCohortId}/lessons`, { ...key('stream-1'), parts: clash })
    assert.equal(result.status, 409)

    // Խմբագրիչում մյուս հոսքերի օրինակները զբաղված չեն համարվում
    const occupancy = (await api('GET', `/cohorts/${cohortId}/occupancy?day=monday&slot=3-4&streamId=stream-2`)).body
    assert.equal(occupancy.lecturers.length, 0)
  })

  it('օտար լեզուն և սովորական դասը չեն պատճենվում', async () => {
    const language = [{ subject: 'Անգլերեն /կ7', lecturers: [], rooms: [] }]
    await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-1'), parts: language })
    const normal = [{ subject: 'Մաթեմատիկա', lecturers: [], rooms: [] }]
    await api('PUT', `/cohorts/${cohortId}/lessons`, { ...key('stream-1', 'tuesday'), parts: normal })
    assert.equal((await lessonsAt()).length, 1)
    assert.equal((await lessonsAt('tuesday')).length, 1)
  })
})

describe('Ընտրովի խմբում կրկնվող առարկա և անվան փոփոխություն', () => {
  const X = 'Ֆինանսական պլանավորումը առևտրային կազմակերպություններում'
  const draftNames = async () => {
    const view = (await api('GET', `/cohorts/${otherCohortId}/plan`)).body
    return {
      draft: (view.draft.subjects as any[]).map((item) => item.subject).sort(),
      published: ((view.published?.subjects ?? []) as any[]).map((item) => item.subject).sort(),
      hours: Object.fromEntries((view.draft.subjects as any[]).map((item) => [item.subject, item.hours])),
    }
  }

  it('նույն անունը երկրորդ անգամ ստանում է «(2-րդ հոսք)», եղածը՝ «(1-ին հոսք)»', async () => {
    for (const subject of [`${X} /կ4`, 'Բանկային հաշվապահություն /կ4']) {
      assert.equal((await api('POST', `/cohorts/${otherCohortId}/plan/subjects`, { subject, hours: 48, semester: 1 })).status, 200)
    }
    assert.equal((await api('POST', `/cohorts/${otherCohortId}/plan/publish`)).status, 200)
    // Դասացուցակում արդեն դրված է
    const parts = [
      { subject: `${X} /կ4`, lecturers: [], rooms: [] },
      { subject: 'Բանկային հաշվապահություն /կ4', lecturers: [], rooms: ['101'] },
    ]
    assert.equal((await api('PUT', `/cohorts/${otherCohortId}/lessons`, { ...key('stream-1', 'friday', '1-2'), parts })).status, 200)

    const added = await api('POST', `/cohorts/${otherCohortId}/plan/subjects/add`, { subject: `${X} /կ4`, hours: 32, semester: 1 })
    assert.equal(added.status, 200)
    const names = await draftNames()
    assert.ok(names.draft.includes(`${X} (1-ին հոսք) /կ4`))
    assert.ok(names.draft.includes(`${X} (2-րդ հոսք) /կ4`))
    assert.ok(!names.draft.includes(`${X} /կ4`))
    // Խմբի ժամաքանակը ընդհանուր է
    assert.equal(names.hours[`${X} (2-րդ հոսք) /կ4`], 48)
    // Հաստատված պլանում և դասերում (բոլոր հոսքերում) նույնպես վերանվանվել է
    assert.ok(names.published.includes(`${X} (1-ին հոսք) /կ4`))
    const schedule = (await api('GET', `/cohorts/${otherCohortId}/schedule`)).body
    const friday = (schedule.lessons as any[]).filter((lesson) => lesson.day === 'friday' && lesson.slot === '1-2')
    assert.equal(friday.length, 4)
    for (const lesson of friday) assert.equal(lesson.parts[0].subject, `${X} (1-ին հոսք) /կ4`)
  })

  it('առանց կոդի գրված նույն անունը ճանաչվում է և ստանում հաջորդ համարը', async () => {
    const added = await api('POST', `/cohorts/${otherCohortId}/plan/subjects/add`, { subject: X, hours: 48, semester: 1 })
    assert.equal(added.status, 200)
    assert.ok((await draftNames()).draft.includes(`${X} (3-րդ հոսք) /կ4`))
  })

  it('անունը փոխվում է՝ կոդը պահպանելով, դասերում նույնպես', async () => {
    const renamed = await api('POST', `/cohorts/${otherCohortId}/plan/subjects/rename`, {
      subject: `${X} (1-ին հոսք) /կ4`,
      semester: 1,
      name: `${X} (Ա խումբ)`,
    })
    assert.equal(renamed.status, 200)
    assert.ok((await draftNames()).draft.includes(`${X} (Ա խումբ) /կ4`))
    const schedule = (await api('GET', `/cohorts/${otherCohortId}/schedule`)).body
    for (const lesson of (schedule.lessons as any[]).filter((item) => item.day === 'friday')) {
      assert.equal(lesson.parts[0].subject, `${X} (Ա խումբ) /կ4`)
    }
    // Եղած անվան վրա փոխել հնարավոր չէ
    const clash = await api('POST', `/cohorts/${otherCohortId}/plan/subjects/rename`, {
      subject: `${X} (Ա խումբ) /կ4`,
      semester: 1,
      name: `${X} (2-րդ հոսք)`,
    })
    assert.equal(clash.status, 409)
  })

  it('նոր անունը ավելացվում է սովորական ձևով', async () => {
    const added = await api('POST', `/cohorts/${otherCohortId}/plan/subjects/add`, { subject: 'Ֆինանսներ', hours: 32, semester: 1 })
    assert.equal(added.status, 200)
    assert.ok((await draftNames()).draft.includes('Ֆինանսներ'))
  })
})
