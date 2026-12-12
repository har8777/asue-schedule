import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import type { Database } from '../src/core/database/database.ts'

/**
 * Պահուստի **ամբողջականությունը**. մի կայքից ներբեռնված ֆայլը մյուսում
 * վերականգնելուց հետո տվյալները պետք է լինեն նույնը՝ տող առ տող։
 *
 * Թեստը համեմատում է բազայի աղյուսակների ամբողջ պարունակությունը մինչև և հետո,
 * ուստի նոր դաշտ կամ աղյուսակ ավելացնելիս այն ընկնում է, եթե պահուստը դրանք
 * չի տեղափոխում (ինչպես եղավ պլանի «Քննություն/Ստուգարք» նշումների և
 * տրամադրված լսարանների դեպքում)։
 */
const SUPER_PASSWORD = 'SuperSecret123'

let baseUrl = ''
let db: Database
let closeApp: () => Promise<void>
let token = ''
let cohortId = ''
let backup: any

const api = async <T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : (undefined as T) }
}

/**
 * Տեղափոխվող աղյուսակները և այն սյունակները, որոնք **դիտմամբ** չեն տեղափոխվում.
 * «ով է վերջինը փոխել»-ը հղվում է օգտատիրոջ, իսկ օգտատերերը պահուստում չկան։
 */
const TABLES: Record<string, string[]> = {
  faculties: [],
  faculty_divisions: [],
  cohorts: [],
  cohort_plans: [],
  cohort_exams: ['updated_by'],
  cohort_exam_approvals: ['updated_at'],
  lessons: ['updated_by'],
  catalog_items: [],
  room_grants: [],
}

const dump = (): Record<string, Record<string, unknown>[]> =>
  Object.fromEntries(
    Object.entries(TABLES).map(([table, skipped]) => {
      const rows = db.all<Record<string, unknown>>(`SELECT * FROM ${table}`).map((row) => {
        const kept: Record<string, unknown> = { ...row }
        for (const column of skipped) delete kept[column]
        // JSON սյունակները համեմատվում են ըստ բովանդակության, ոչ թե տեքստի
        for (const [column, value] of Object.entries(kept)) {
          if (typeof value === 'string' && /^[[{]/.test(value)) kept[column] = JSON.parse(value)
        }
        // Դատարկ ծրագրի անունը և դրա բացակայությունը նույնն են
        if (table === 'cohorts') (kept.settings as { programName?: string }).programName ??= ''
        return kept
      })
      return [table, rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]
    }),
  )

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
  token = (await api('POST', '/auth/login', { username: 'superadmin', password: SUPER_PASSWORD })).body.token

  const management = (await api('GET', '/faculties/management')).body
  cohortId = management.cohorts[0].id
  const streamId: string = management.cohorts[0].settings.streams[0].id

  // Բաժին՝ իր կուրսերով
  assert.equal((await api('POST', '/faculties/management/divisions', { name: 'Հեռակա' })).status, 201)

  // Պլան՝ քննություն/ստուգարք նշումներով և ընտրովի խմբով, հաստատված + սևագրի տարբերություն
  const imported = await api('POST', '/curriculum/import', {
    mode: 'replace',
    rows: [
      { cohortId, subject: 'Կառավարման տեսություն', hours: 64, semester: 1, assessment: 'exam' },
      { cohortId, subject: 'Բիզնես էթիկա', hours: 32, semester: 1, assessment: 'credit' },
      { cohortId, subject: 'Ընտրովի Ա /կ5', hours: 32, semester: 1, assessment: 'credit' },
      { cohortId, subject: 'Ընտրովի Բ /կ5', hours: 32, semester: 1, assessment: 'credit' },
      { cohortId, subject: 'Սոցիոլոգիա', hours: 48, semester: 2, assessment: 'exam' },
    ],
  })
  assert.equal(imported.status, 200, JSON.stringify(imported.body))
  assert.equal((await api('POST', `/cohorts/${cohortId}/plan/publish`)).status, 200)
  assert.equal((await api('POST', `/cohorts/${cohortId}/plan/subjects`, { subject: 'Սևագիր առարկա', hours: 32, semester: 2 })).status, 200)

  // Դաս և լրացված քննության տող
  const lesson = await api('PUT', `/cohorts/${cohortId}/lessons`, {
    day: 'monday',
    slot: '3-4',
    streamId,
    parts: [{ subject: 'Կառավարման տեսություն', lecturers: ['Ա Դասախոս', 'Բ Դասախոս'], rooms: ['205'] }],
  })
  assert.equal(lesson.status, 200, JSON.stringify(lesson.body))
  const exam = (await api('GET', `/cohorts/${cohortId}/exams`)).body.exams.find((item: any) => item.subject === 'Կառավարման տեսություն')
  const saved = await api('PATCH', `/cohorts/${cohortId}/exams/${exam.id}`, {
    ...exam,
    assistant2: 'Գ Դասախոս',
    room: '205',
    date: '2027-01-15',
    startTime: '10:00',
    form: 'written',
    retake1Date: '2027-02-01',
    retake1Time: '11:00',
    retake2Date: '2027-02-10',
    retake2Time: '12:00',
    note: 'Նշում',
  })
  assert.equal(saved.status, 200, JSON.stringify(saved.body))

  // Լսարան՝ տրամադրված ուրիշ ֆակուլտետի
  const room = (await api('GET', '/faculties/management/catalog')).body.rooms[0]
  assert.equal((await api('POST', '/catalog/room-grants', { roomItemId: room.id, toFacultyId: 'accounting' })).status, 200)

  // Քննագրաֆիկի հաստատման քայլ
  db.run(
    `INSERT INTO cohort_exam_approvals (cohort_id, status, unlock_note, unlock_by, unlock_at, updated_at) VALUES (?, 'submitted', '', '', '', '2026-12-01T00:00:00.000Z')`,
    cohortId,
  )
})

after(() => closeApp())

describe('Պահուստի ամբողջականությունը', () => {
  let original: ReturnType<typeof dump>
  let originalSettings: unknown

  it('ֆայլը պարունակում է տրամադրված լսարանները', async () => {
    original = dump()
    originalSettings = (await api('GET', '/settings')).body
    assert.ok(original.room_grants!.length > 0)
    assert.ok(original.cohort_plans!.length > 0)

    const exported = await api('GET', '/backup')
    assert.equal(exported.status, 200)
    backup = exported.body
    assert.equal(backup.roomGrants?.length, original.room_grants!.length)
  })

  it('պլանի առարկաները ֆայլում և վերականգնումից հետո նույնն են՝ նշումներով և ընտրովի խմբերով', async () => {
    const before = (await api('GET', `/cohorts/${cohortId}/plan`)).body
    assert.ok(before.published.subjects.some((item: any) => item.assessment === 'exam'))
    assert.ok(before.published.subjects.some((item: any) => item.group === 'կ5' && item.isElective))

    db.run('DELETE FROM faculties')
    const restored = await api('POST', '/backup/restore', backup)
    assert.equal(restored.status, 200, JSON.stringify(restored.body))

    const after = (await api('GET', `/cohorts/${cohortId}/plan`)).body
    assert.deepEqual(after.published.subjects, before.published.subjects)
    assert.deepEqual(after.draft.subjects, before.draft.subjects)
  })

  it('վերականգնումից հետո բոլոր աղյուսակները նույնն են՝ տող առ տող', () => {
    const restored = dump()
    for (const table of Object.keys(TABLES)) {
      assert.deepEqual(restored[table], original[table], `«${table}» աղյուսակը վերականգնումից հետո տարբերվում է`)
    }
  })

  it('տրամադրված լսարանը նորից երևում է ստացող ֆակուլտետում', async () => {
    const catalog = (await api('GET', '/faculties/accounting/catalog')).body
    assert.equal(catalog.rooms.filter((room: any) => room.grantedFrom).length, 1)
  })

  it('կայքի կարգավորումները նույնն են', async () => {
    assert.deepEqual((await api('GET', '/settings')).body, originalSettings)
  })

  it('հին ֆայլը՝ առանց տրամադրված լսարանների ցուցակի, վերականգնվում է', async () => {
    const { roomGrants: _roomGrants, ...older } = backup
    const restored = await api('POST', '/backup/restore', older)
    assert.equal(restored.status, 200, JSON.stringify(restored.body))
    assert.equal(db.get<{ value: number }>('SELECT COUNT(*) AS value FROM room_grants')?.value, 0)
  })

  it('ֆայլում չեղած լսարանի տրամադրումը մերժվում է՝ չդիպչելով տվյալներին', async () => {
    const broken = { ...backup, roomGrants: [{ id: 'grant-x', roomItemId: 'missing-room', toFacultyId: 'accounting', createdAt: '2026-12-01T00:00:00.000Z' }] }
    const lessonsBefore = db.get<{ value: number }>('SELECT COUNT(*) AS value FROM lessons')?.value
    const rejected = await api('POST', '/backup/restore', broken)
    assert.equal(rejected.status, 400, JSON.stringify(rejected.body))
    assert.equal(db.get<{ value: number }>('SELECT COUNT(*) AS value FROM lessons')?.value, lessonsBefore)
  })
})
