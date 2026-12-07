import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import { withGroups } from '../src/modules/curriculum/curriculum.service.ts'

/**
 * Ընտրովի և լեզվի խմբերը («/կ5»)՝ ընդհանուր ժամաքանակ և ընդհանուր քվոտա։
 */
const SUPER_PASSWORD = 'SuperSecret123'

let baseUrl = ''
let closeApp: () => Promise<void>
let superToken = ''
let cohortId = ''
let streamId = ''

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

  const login = await api('POST', '/auth/login', { body: { username: 'superadmin', password: SUPER_PASSWORD } })
  superToken = login.body.token
  const faculties = (await api('GET', '/faculties')).body
  const cohort = faculties.find((item: any) => item.id === 'finance').cohorts[0]
  cohortId = cohort.id
  streamId = cohort.settings.streams[0].id
})

after(async () => {
  await closeApp()
})

describe('withGroups', () => {
  it('խմբի ժամաքանակը հավասարեցվում է առավելագույնին', () => {
    const result = withGroups([
      { subject: 'Օտար լեզու (գերմաներեն) /կ8', hours: 48, semester: 1 },
      { subject: 'Օտար լեզու (անգլերեն) /կ8', hours: 0, semester: 1 },
      { subject: 'Օտար լեզու (ֆրանսերեն) /կ8', hours: 0, semester: 1 },
    ])
    assert.deepEqual(
      result.map((item) => item.hours),
      [48, 48, 48],
    )
    assert.deepEqual(
      result.map((item) => item.group),
      ['կ8', 'կ8', 'կ8'],
    )
    assert.ok(result.every((item) => item.isElective === false), 'օտար լեզուն ընտրովի չի համարվում')
  })

  it('ոչ լեզվի խումբը ընտրովի է', () => {
    const result = withGroups([
      { subject: 'Մարքեթինգ I /կ4', hours: 48, semester: 1 },
      { subject: 'Անձնակազմի կառավարում /կ4', hours: 0, semester: 1 },
      { subject: 'Հաշվապահություն', hours: 32, semester: 1 },
    ])
    assert.deepEqual(
      result.map((item) => item.isElective),
      [true, true, undefined],
    )
    assert.equal(result[1].hours, 48, 'խումբ չկազմվածն էլ ստանում է խմբի ժամերը')
    assert.equal(result[2].group, undefined, 'առանց կոդի առարկան խմբում չէ')
  })

  it('տարբեր կիսամյակները առանձին խմբեր են', () => {
    const result = withGroups([
      { subject: 'Python /կ6', hours: 64, semester: 1 },
      { subject: 'Էկոնոմետրիկա /կ6', hours: 0, semester: 2 },
    ])
    assert.equal(result[0].hours, 64)
    assert.equal(result[1].hours, 0)
  })
})

describe('Ընտրովի խմբի քվոտա', () => {
  const lesson = (subject: string, day: string, slot: string) => ({
    day,
    slot,
    streamId,
    parts: [{ subject, lecturers: [], rooms: [] }],
  })

  before(async () => {
    for (const subject of ['Արժեթղթավորում /կ5', 'Պետական գնումներ /կ5']) {
      const added = await api('POST', `/cohorts/${cohortId}/plan/subjects`, {
        token: superToken,
        body: { subject, hours: subject.includes('Արժեթղթ') ? 32 : 0, semester: 1 },
      })
      assert.equal(added.status, 200)
    }
    const publish = await api('POST', `/cohorts/${cohortId}/plan/publish`, { token: superToken })
    assert.equal(publish.status, 200)
  })

  it('պահպանելիս խմբի անդամները ստանում են ընդհանուր ժամաքանակ', async () => {
    const view = await api('GET', `/cohorts/${cohortId}/plan`, { token: superToken })
    const members = view.body.published.subjects.filter((item: any) => item.group === 'կ5')
    assert.equal(members.length, 2)
    assert.ok(
      members.every((item: any) => item.hours === 32),
      'ժամ չունեցող տարբերակը ստանում է խմբի 32 ժամը',
    )
    assert.ok(members.every((item: any) => item.isElective === true))
  })

  it('խմբի երկու տարբերակը միասին չեն գերազանցում խմբի մուտքերը', async () => {
    const first = await api('PUT', `/cohorts/${cohortId}/lessons`, {
      token: superToken,
      body: lesson('Արժեթղթավորում /կ5', 'monday', '1-2'),
    })
    assert.equal(first.status, 200)

    // 32 ժամ = 1 մուտք. խմբի երկրորդ տարբերակը այլ օրը արդեն չի տեղավորվում
    const second = await api('PUT', `/cohorts/${cohortId}/lessons`, {
      token: superToken,
      body: lesson('Պետական գնումներ /կ5', 'tuesday', '1-2'),
    })
    assert.equal(second.status, 409, 'խումբը զբաղեցնում է մեկ տեղ')
    assert.match(String(second.body.message ?? ''), /կ5/)
  })
})

describe('Ընտրովի վանդակը դասացուցակում', () => {
  it('նույն խմբի մի քանի առարկա մեկ վանդակում թույլատրվում է', async () => {
    const faculties = (await api('GET', '/faculties', { token: superToken })).body
    const cohort = faculties.find((item: any) => item.id === 'management').cohorts[0]
    const saved = await api('PUT', `/cohorts/${cohort.id}/lessons`, {
      token: superToken,
      body: {
        day: 'wednesday',
        slot: '5-6',
        streamId: cohort.settings.streams[0].id,
        parts: [
          { subject: 'Առաջին ընտրովի /կ20', lecturers: ['Ա Ա'], rooms: [] },
          { subject: 'Երկրորդ ընտրովի /կ20', lecturers: ['Բ Բ'], rooms: [] },
          { subject: 'Երրորդ ընտրովի /կ20', lecturers: ['Գ Գ'], rooms: [] },
        ],
      },
    })
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    assert.equal(saved.body.lesson.parts.length, 3)
  })

  it('իրարից անկախ երեք առարկա մեկ վանդակում մերժվում է', async () => {
    const faculties = (await api('GET', '/faculties', { token: superToken })).body
    const cohort = faculties.find((item: any) => item.id === 'management').cohorts[0]
    const denied = await api('PUT', `/cohorts/${cohort.id}/lessons`, {
      token: superToken,
      body: {
        day: 'wednesday',
        slot: '7-8',
        streamId: cohort.settings.streams[0].id,
        parts: [
          { subject: 'Ա', lecturers: [], rooms: [] },
          { subject: 'Բ', lecturers: [], rooms: [] },
          { subject: 'Գ', lecturers: [], rooms: [] },
        ],
      },
    })
    assert.equal(denied.status, 400)
    assert.match(String(denied.body.message ?? ''), /ընտրովի/i)
  })
})

describe('Օտար լեզուները սովորական առարկաներ են', () => {
  const lesson = (subject: string, day: string, slot: string) => ({
    day,
    slot,
    streamId,
    parts: [{ subject, lecturers: [], rooms: [] }],
  })

  before(async () => {
    // Խմբում ժամերը գրված են միայն մեկի մոտ, ինչպես իրական ֆայլում
    for (const [subject, hours] of [
      ['Մասնագիտական օտար լեզու (գերմաներեն) /կ30', 32],
      ['Մասնագիտական օտար լեզու (անգլերեն) /կ30', 0],
      ['Մասնագիտական օտար լեզու (ֆրանսերեն) /կ30', 0],
    ] as const) {
      const added = await api('POST', `/cohorts/${cohortId}/plan/subjects`, {
        token: superToken,
        body: { subject, hours, semester: 1 },
      })
      assert.equal(added.status, 200)
    }
    assert.equal((await api('POST', `/cohorts/${cohortId}/plan/publish`, { token: superToken })).status, 200)
  })

  it('բոլոր լեզուները ստանում են նույն ժամաքանակը', async () => {
    const view = await api('GET', `/cohorts/${cohortId}/plan`, { token: superToken })
    const members = view.body.published.subjects.filter((item: any) => item.group === 'կ30')
    assert.equal(members.length, 3)
    assert.ok(members.every((item: any) => item.hours === 32), 'ժամ չունեցողները ստանում են խմբի 32 ժամը')
  })

  it('լեզուն ընտրովի չի նշվում', async () => {
    const view = await api('GET', `/cohorts/${cohortId}/plan`, { token: superToken })
    const members = view.body.published.subjects.filter((item: any) => item.group === 'կ30')
    assert.ok(members.every((item: any) => item.isElective !== true))
  })

  it('ամեն լեզու իր տեղը ունի ցանցում՝ քվոտան չի կիսվում', async () => {
    // 32 ժամ = 1 մուտք ամեն լեզվի համար. երեքն էլ պետք է տեղավորվեն
    const first = await api('PUT', `/cohorts/${cohortId}/lessons`, {
      token: superToken,
      body: lesson('Մասնագիտական օտար լեզու (գերմաներեն) /կ30', 'thursday', '1-2'),
    })
    assert.equal(first.status, 200, JSON.stringify(first.body))

    const second = await api('PUT', `/cohorts/${cohortId}/lessons`, {
      token: superToken,
      body: lesson('Մասնագիտական օտար լեզու (անգլերեն) /կ30', 'thursday', '3-4'),
    })
    assert.equal(second.status, 200, 'անգլերենը առանձին դաս է, ոչ թե գերմաներենի տարբերակ')

    const third = await api('PUT', `/cohorts/${cohortId}/lessons`, {
      token: superToken,
      body: lesson('Մասնագիտական օտար լեզու (ֆրանսերեն) /կ30', 'thursday', '5-6'),
    })
    assert.equal(third.status, 200)
  })

  it('մեկ լեզվի սեփական սահմանաչափը պահպանվում է', async () => {
    // Գերմաներենը արդեն լրացրել է իր 1 մուտքը (32 ժամ)
    const extra = await api('PUT', `/cohorts/${cohortId}/lessons`, {
      token: superToken,
      body: lesson('Մասնագիտական օտար լեզու (գերմաներեն) /կ30', 'friday', '1-2'),
    })
    assert.equal(extra.status, 409)
  })

  it('երկու լեզու մեկ վանդակում խումբ չի համարվում', async () => {
    const denied = await api('PUT', `/cohorts/${cohortId}/lessons`, {
      token: superToken,
      body: {
        day: 'friday',
        slot: '7-8',
        streamId,
        parts: [
          { subject: 'Մասնագիտական օտար լեզու (գերմաներեն) /կ30', lecturers: [], rooms: [] },
          { subject: 'Մասնագիտական օտար լեզու (անգլերեն) /կ30', lecturers: [], rooms: [] },
          { subject: 'Մասնագիտական օտար լեզու (ֆրանսերեն) /կ30', lecturers: [], rooms: [] },
        ],
      },
    })
    assert.equal(denied.status, 400)
  })
})
