import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import type { CatalogItem, FacultyCatalog } from '../src/modules/catalog/catalog.types.ts'

/**
 * Ֆակուլտետի տեղեկատուի խմբային ներմուծման ինտեգրացիոն թեստեր՝
 * իրավունքներ, դերեր, կրկնությունների զտում, վալիդացիա և 2000 տողի սահման։
 */
const SUPER_PASSWORD = 'SuperSecret123'
const ADMIN_PASSWORD = 'AdminPass123'

let baseUrl = ''
let closeApp: () => Promise<void>
let superToken = ''
let financeToken = ''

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

const importCatalog = (
  facultyId: string,
  type: string,
  rows: unknown[],
  token = superToken,
): Promise<{ status: number; body: any }> =>
  api('POST', `/faculties/${facultyId}/catalog/import`, { token, body: { type, rows } })

const getCatalog = async (facultyId: string, token = financeToken): Promise<FacultyCatalog> => {
  const { status, body } = await api<FacultyCatalog>('GET', `/faculties/${facultyId}/catalog`, { token })
  assert.equal(status, 200)
  return body
}

const names = (items: CatalogItem[]): string[] => items.map((item) => item.name)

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

  superToken = await login('superadmin', SUPER_PASSWORD)
  for (const [username, facultyId] of [
    ['finance.import', 'finance'],
    ['management.import', 'management'],
  ]) {
    const created = await api('POST', '/users', {
      token: superToken,
      body: { username, displayName: username, password: ADMIN_PASSWORD, role: 'ADMIN', facultyId },
    })
    assert.equal(created.status, 201)
  }
  financeToken = await login('finance.import', ADMIN_PASSWORD)
})

after(async () => {
  await closeApp()
})

describe('Տեղեկատուի խմբային ներմուծում', () => {
  it('առանց մուտքի մերժվում է', async () => {
    const { status } = await importCatalog('finance', 'subject', [{ name: 'Անանուն' }], '')
    assert.equal(status, 401)
  })

  // 2026-12-14-ից ֆակուլտետի ադմինը տեղեկատուն միայն դիտում է
  it('ֆակուլտետի ադմինը չի կարող ներմուծել նույնիսկ իր ֆակուլտետը', async () => {
    const { status } = await importCatalog('finance', 'subject', [{ name: 'Ադմինի առարկա' }], financeToken)
    assert.equal(status, 403)
    const catalog = await getCatalog('finance', financeToken)
    assert.ok(!names(catalog.subjects).includes('Ադմինի առարկա'))
  })

  it('գլխավոր ադմինը ներմուծում է ֆակուլտետը, և ֆակուլտետի ադմինը տեսնում է արդյունքը', async () => {
    const { status, body } = await importCatalog(
      'finance',
      'subject',
      [{ name: 'Թեստային առարկա' }, { name: '  Երկրորդ առարկա  ' }],
    )
    assert.equal(status, 200)
    assert.equal(body.added, 2)
    assert.equal(body.skipped, 0)
    assert.ok(names(body.catalog.subjects).includes('Թեստային առարկա'))

    const catalog = await getCatalog('finance', financeToken)
    assert.ok(names(catalog.subjects).includes('Թեստային առարկա'))
    assert.ok(names(catalog.subjects).includes('Երկրորդ առարկա'), 'Անվանումը պետք է մաքրվի բացատներից')
  })

  it('ֆակուլտետի ադմինը չի կարող ներմուծել այլ ֆակուլտետ', async () => {
    const { status } = await importCatalog('management', 'subject', [{ name: 'Օտար առարկա' }], financeToken)
    assert.equal(status, 403)

    const management = await getCatalog('management', superToken)
    assert.ok(!names(management.subjects).includes('Օտար առարկա'), 'Մերժված ներմուծումը չպետք է գրվի')
  })

  it('գլխավոր ադմինը կարող է ներմուծել ցանկացած ֆակուլտետ', async () => {
    const { status, body } = await importCatalog('management', 'lecturer', [{ name: 'Նոր Դասախոս' }])
    assert.equal(status, 200)
    assert.equal(body.added, 1)
    assert.ok(names(body.catalog.lecturers).includes('Նոր Դասախոս'))
  })

  it('լսարանի հարկը գուշակվում է համարից կամ վերցվում է «Հարկ» սյունակից', async () => {
    const { status, body } = await importCatalog('finance', 'room', [
      { name: '901' },
      { name: '902', floor: '9-րդ հարկ' },
      { name: 'Նոր լաբորատորիա' },
    ])
    assert.equal(status, 200)
    assert.equal(body.added, 3)

    const byName = new Map<string, CatalogItem>(body.catalog.rooms.map((item: CatalogItem) => [item.name, item]))
    assert.equal(byName.get('901')?.floor, '9-րդ հարկ')
    assert.equal(byName.get('902')?.floor, '9-րդ հարկ')
    assert.equal(byName.get('Նոր լաբորատորիա')?.floor, 'Այլ')
  })

  it('կրկնությունները բաց են թողնվում և՛ ցուցակում, և՛ արդեն բազայում', async () => {
    const catalog = await getCatalog('finance', financeToken)
    const existing = catalog.lecturers[0]?.name
    assert.ok(existing, 'Ֆակուլտետում դասախոսներ պետք է լինեն')

    const { status, body } = await importCatalog(
      'finance',
      'lecturer',
      [
        // Արդեն բազայում եղածը՝ այլ մեծատառերով
        { name: existing.toLocaleUpperCase('hy') },
        { name: 'Կրկնվող Դասախոս' },
        { name: 'կրկնվող դասախոս' },
        { name: '  ԿՐԿՆՎՈՂ ԴԱՍԱԽՈՍ  ' },
      ],
    )
    assert.equal(status, 200)
    assert.equal(body.added, 1, 'Միայն մեկ նոր անուն պետք է ավելանա')
    assert.equal(body.skipped, 3)
    assert.equal(names(body.catalog.lecturers).filter((name: string) => name === 'Կրկնվող Դասախոս').length, 1)

    const again = await importCatalog('finance', 'lecturer', [{ name: 'կրկնվող դասախոս' }])
    assert.equal(again.status, 200)
    assert.equal(again.body.added, 0)
    assert.equal(again.body.skipped, 1)
  })

  it('դատարկ տողերը լուռ բաց են թողնվում, մնացածը ներմուծվում է', async () => {
    const { status, body } = await importCatalog(
      'finance',
      'subject',
      [{ name: '' }, { name: '   ', floor: '1-ին հարկ' }, {}, { name: 'Վերջին առարկա' }],
    )
    assert.equal(status, 200)
    assert.equal(body.added, 1)
    assert.equal(body.skipped, 3)
    assert.ok(names(body.catalog.subjects).includes('Վերջին առարկա'))
  })

  it('մերժում է անվավեր տեսակը, դատարկ ցուցակը և 200 նիշից երկար անունը', async () => {
    assert.equal((await importCatalog('finance', 'student', [{ name: 'Ա' }], financeToken)).status, 400)
    assert.equal((await importCatalog('finance', 'subject', [], financeToken)).status, 400)
    assert.equal((await api('POST', '/faculties/finance/catalog/import', {
      token: financeToken,
      body: { rows: [{ name: 'Առանց տեսակի' }] },
    })).status, 400)
    assert.equal((await importCatalog('finance', 'subject', [{ name: 'Ա'.repeat(201) }], financeToken)).status, 400)
  })

  it('պահում է 2000 տողի սահմանը և մերժում ավելին', async () => {
    const many = Array.from({ length: 2001 }, (_, index) => ({ name: `Լսարան ${index + 1}` }))
    assert.equal((await importCatalog('management', 'room', many)).status, 400)

    const allowed = many.slice(0, 2000)
    const { status, body } = await importCatalog('management', 'room', allowed)
    assert.equal(status, 200)
    assert.equal(body.added, 2000)
    assert.equal(body.skipped, 0)
    assert.ok(names(body.catalog.rooms).includes('Լսարան 1'))
    assert.ok(names(body.catalog.rooms).includes('Լսարան 2000'))
  })
})

/**
 * Դասախոսները համալսարանական են. ՀՊՏՀ-ի ակադեմիական կազմը ներմուծվում է մեկ
 * անգամ և երևում է բոլոր ֆակուլտետների տեղեկատուում։ Առարկաներն ու լսարանները
 * մնում են ֆակուլտետինը։
 */
describe('Դասախոսների ընդհանուր ցանկը', () => {
  it('մեկ ֆակուլտետ ներմուծված դասախոսը երևում է մյուսներում', async () => {
    const { status } = await importCatalog('management', 'lecturer', [
      { name: 'Խալաթյան Անի Սարգսի' },
      { name: 'Փարսյան Աստղիկ Գենադիի' },
    ])
    assert.equal(status, 200)

    for (const facultyId of ['finance', 'economics']) {
      const catalog = (await api<FacultyCatalog>('GET', `/faculties/${facultyId}/catalog`, { token: superToken })).body
      assert.ok(names(catalog.lecturers).includes('Խալաթյան Անի Սարգսի'), `${facultyId}-ում դասախոսը չկա`)
      assert.ok(names(catalog.lecturers).includes('Փարսյան Աստղիկ Գենադիի'))
    }
  })

  it('ուրիշ ֆակուլտետում ներմուծելիս կրկնօրինակ չի ստեղծվում', async () => {
    const { body } = await importCatalog('finance', 'lecturer', [
      { name: 'Խալաթյան Անի Սարգսի' },
      { name: 'Նոր Դասախոս Նորի' },
    ])
    assert.equal(body.added, 1)
    assert.equal(body.skipped, 1)

    const catalog = (await api<FacultyCatalog>('GET', '/faculties/management/catalog', { token: superToken })).body
    const copies = catalog.lecturers.filter((item) => item.name === 'Խալաթյան Անի Սարգսի')
    assert.equal(copies.length, 1)
    // Նոր անունը նույնպես երևում է այլ ֆակուլտետում
    assert.ok(names(catalog.lecturers).includes('Նոր Դասախոս Նորի'))
  })

  it('առարկաներն ու լսարանները մնում են ֆակուլտետինը', async () => {
    await importCatalog('management', 'subject', [{ name: 'Միայն Կառավարման առարկա' }])
    const other = (await api<FacultyCatalog>('GET', '/faculties/finance/catalog', { token: superToken })).body
    assert.ok(!names(other.subjects).includes('Միայն Կառավարման առարկա'))
  })
})

describe('Ներմուծման ռեժիմները', () => {
  it('«փոխարինել»-ը ջնջում է հինը և գրում նորը', async () => {
    const first = await api('POST', '/faculties/management/catalog/import', {
      token: superToken,
      body: { type: 'room', rows: [{ name: 'Ա-1' }, { name: 'Ա-2' }], mode: 'replace' },
    })
    assert.equal(first.status, 200)
    assert.deepEqual(
      first.body.catalog.rooms.map((item: any) => item.name),
      ['Ա-1', 'Ա-2'],
    )

    const second = await api('POST', '/faculties/management/catalog/import', {
      token: superToken,
      body: { type: 'room', rows: [{ name: 'Բ-1' }], mode: 'replace' },
    })
    assert.equal(second.status, 200)
    assert.deepEqual(
      second.body.catalog.rooms.map((item: any) => item.name),
      ['Բ-1'],
      'հինը չի մնում՝ կրկնություն չի կուտակվում',
    )
  })

  it('«ավելացնել»-ը (նախնականը) հինը պահում է', async () => {
    const added = await api('POST', '/faculties/management/catalog/import', {
      token: superToken,
      body: { type: 'room', rows: [{ name: 'Բ-2' }] },
    })
    assert.equal(added.status, 200)
    assert.deepEqual(
      added.body.catalog.rooms.map((item: any) => item.name).sort(),
      ['Բ-1', 'Բ-2'],
    )
  })

  it('«բոլոր ֆակուլտետներում»-ը գրում է ամենուր', async () => {
    const all = await api('POST', '/faculties/management/catalog/import', {
      token: superToken,
      body: { type: 'subject', rows: [{ name: 'Ընդհանուր դասընթաց' }], mode: 'replace', scope: 'all' },
    })
    assert.equal(all.status, 200)
    for (const facultyId of ['management', 'finance', 'economics']) {
      const catalog = (await api('GET', `/faculties/${facultyId}/catalog`, { token: superToken })).body
      assert.deepEqual(
        catalog.subjects.map((item: any) => item.name),
        ['Ընդհանուր դասընթաց'],
        facultyId,
      )
    }
  })

  it('ֆակուլտետի ադմինը չի կարող գրել բոլոր ֆակուլտետներում', async () => {
    const denied = await api('POST', '/faculties/finance/catalog/import', {
      token: financeToken,
      body: { type: 'room', rows: [{ name: 'Գ-1' }], scope: 'all' },
    })
    assert.equal(denied.status, 403)
  })
})
