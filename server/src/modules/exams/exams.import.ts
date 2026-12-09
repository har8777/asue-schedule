import { badRequest } from '../../core/http/http-error.ts'
import { createId, nowIso } from '../../core/utils/id.ts'
import {
  asRecord,
  optionalString,
  requireArray,
  requireOneOf,
  requireString,
} from '../../core/validation/validators.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { Cohort, CohortGroup, CohortStream } from '../cohorts/cohorts.types.ts'
import { EXAM_DATE_PATTERN, EXAM_FORMS, EXAM_KINDS, EXAM_TIME_PATTERN, type ExamForm, type ExamKind } from './exams.constants.ts'
import type { Exam } from './exams.types.ts'

/**
 * Պաշտոնական քննագրաֆիկի Excel ֆայլի ներմուծումը։ Ֆայլը կարդացվում է
 * բրաուզերում (`exam-excel.parser.ts`), իսկ այստեղ գալիս են արդեն մաքրված
 * տողերը՝ հոսքի և խմբի **անուններով**, ոչ թե id-ներով։
 *
 * Հոսքն ու խումբը համընկնում են անունով։ Չգտնվածները **ստեղծվում են**, քանի որ
 * խմբերը կայքում նոր հասկացություն են և միայն ֆայլից են գալիս։ Քանիսը կստեղծվի՝
 * երևում է նախադիտման մեջ, մինչև հաստատելը։
 */

export const EXAM_IMPORT_MODES = ['append', 'replace'] as const
export type ExamImportMode = (typeof EXAM_IMPORT_MODES)[number]

/** Մեկ կուրսի համար ներմուծվող տողերի առավելագույն քանակը։ */
const MAX_IMPORT_ROWS = 600
const MAX_IMPORT_SHEETS = 40

export interface ExamImportRow {
  /** Հոսքի անունը ֆայլից՝ «1-ին» կամ «1-ին հոսք»։ Դատարկ՝ ամբողջ կուրսը։ */
  stream: string
  group: string
  kind: ExamKind
  subject: string
  lecturer: string
  assistant: string
  assistant2: string
  date: string
  startTime: string
  retake1Date: string
  retake1Time: string
  retake2Date: string
  retake2Time: string
  form: ExamForm
}

export interface ExamImportSheet {
  cohortId: string
  rows: ExamImportRow[]
}

export interface ExamImportInput {
  mode: ExamImportMode
  sheets: ExamImportSheet[]
}

export interface ExamImportCohortResult {
  cohortId: string
  cohortName: string
  created: number
  removed: number
  /** Ֆայլից ստեղծված նոր հոսքերի և խմբերի անունները։ */
  streamsCreated: string[]
  groupsCreated: string[]
}

export interface ExamImportResult {
  cohorts: ExamImportCohortResult[]
  totalCreated: number
  totalRemoved: number
}

/** «1-ին հոսք» և «1-ին» համարվում են նույնը։ */
const normalizeUnitName = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[\s.]+/g, ' ')
    .replace(/\s*(հոսք|խումբ)\s*$/u, '')
    .trim()

/** Հաջորդ ազատ id-ն՝ `stream-3`, `group-4`։ */
const nextUnitId = (prefix: string, taken: Set<string>): string => {
  for (let index = 1; index <= 99; index += 1) {
    const id = `${prefix}-${index}`
    if (!taken.has(id)) return id
  }
  throw badRequest(`Չափազանց շատ ${prefix === 'stream' ? 'հոսքեր' : 'խմբեր'}`)
}

const readDate = (value: unknown, label: string): string => {
  const raw = optionalString(value, label, 10) ?? ''
  if (!raw) return ''
  if (!EXAM_DATE_PATTERN.test(raw)) throw badRequest(`«${label}» դաշտը պետք է լինի YYYY-MM-DD ձևաչափով`)
  return raw
}

const readTime = (value: unknown, label: string): string => {
  const raw = optionalString(value, label, 5) ?? ''
  if (!raw) return ''
  if (!EXAM_TIME_PATTERN.test(raw)) throw badRequest(`«${label}» դաշտը պետք է լինի HH:MM ձևաչափով`)
  return raw
}

const parseRow = (input: unknown): ExamImportRow => {
  const row = asRecord(input, 'Տողը')
  const date = readDate(row.date, 'Քննության օր')
  if (!date) throw badRequest('Քննության օրը պարտադիր է')
  return {
    stream: optionalString(row.stream, 'Հոսք', 60) ?? '',
    group: optionalString(row.group, 'Խումբ', 60) ?? '',
    kind: requireOneOf(row.kind, EXAM_KINDS, 'Տեսակ'),
    subject: requireString(row.subject, 'Առարկա', { max: 150 }),
    lecturer: optionalString(row.lecturer, 'Դասախոս', 100) ?? '',
    assistant: optionalString(row.assistant, 'Սեմինարավար', 100) ?? '',
    assistant2: optionalString(row.assistant2, 'Երկրորդ սեմինարավար', 100) ?? '',
    date,
    startTime: readTime(row.startTime, 'Քննության ժամ') || '09:00',
    retake1Date: readDate(row.retake1Date, '1-ին լուծարքի օր'),
    retake1Time: readTime(row.retake1Time, '1-ին լուծարքի ժամ'),
    retake2Date: readDate(row.retake2Date, '2-րդ լուծարքի օր'),
    retake2Time: readTime(row.retake2Time, '2-րդ լուծարքի ժամ'),
    form: row.form === undefined ? 'oral' : requireOneOf(row.form, EXAM_FORMS, 'Քննության ձև'),
  }
}

export const parseExamImportInput = (input: unknown): ExamImportInput => {
  const body = asRecord(input, 'Ներմուծման տվյալները')
  const mode = body.mode === undefined ? 'append' : requireOneOf(body.mode, EXAM_IMPORT_MODES, 'Ռեժիմ')
  const sheets = requireArray(body.sheets, 'Թերթերը', { min: 1, max: MAX_IMPORT_SHEETS }).map((rawSheet): ExamImportSheet => {
    const sheet = asRecord(rawSheet, 'Թերթը')
    const rows = requireArray(sheet.rows, 'Տողերը', { min: 0, max: MAX_IMPORT_ROWS }).map(parseRow)
    return { cohortId: requireString(sheet.cohortId, 'Կուրսի id', { max: 40 }), rows }
  })
  return { mode, sheets }
}

/**
 * Համընկեցնում է ֆայլի հոսքերն ու խմբերը կուրսի կարգավորումների հետ և
 * վերադարձնում թարմացված կարգավորումները՝ նշելով, թե ինչ է ստեղծվել։
 */
export const resolveUnits = (
  cohort: Cohort,
  rows: ExamImportRow[],
): {
  streams: CohortStream[]
  streamsCreated: string[]
  groupsCreated: string[]
  idOf: (row: ExamImportRow) => { streamId: string | null; groupId: string | null }
} => {
  const streams: CohortStream[] = cohort.settings.streams.map((stream) => ({
    ...stream,
    groups: stream.groups ? [...stream.groups] : undefined,
  }))
  const streamsCreated: string[] = []
  const groupsCreated: string[] = []
  const takenStreamIds = new Set(streams.map((stream) => stream.id))

  const findStream = (name: string): CohortStream | null => {
    const key = normalizeUnitName(name)
    return streams.find((stream) => normalizeUnitName(stream.name) === key) ?? null
  }

  for (const row of rows) {
    if (!row.stream) continue
    let stream = findStream(row.stream)
    if (!stream) {
      const name = /հոսք/u.test(row.stream) ? row.stream : `${row.stream} հոսք`
      stream = { id: nextUnitId('stream', takenStreamIds), name }
      takenStreamIds.add(stream.id)
      streams.push(stream)
      streamsCreated.push(name)
    }
    if (!row.group) continue

    const groups = stream.groups ?? []
    const groupKey = normalizeUnitName(row.group)
    if (!groups.some((group) => normalizeUnitName(group.name) === groupKey)) {
      const takenGroupIds = new Set(groups.map((group) => group.id))
      const group: CohortGroup = { id: nextUnitId('group', takenGroupIds), name: row.group }
      groups.push(group)
      groupsCreated.push(`${stream.name} · ${row.group}`)
    }
    stream.groups = groups
  }

  const idOf = (row: ExamImportRow): { streamId: string | null; groupId: string | null } => {
    const stream = row.stream ? findStream(row.stream) : null
    if (!stream) return { streamId: null, groupId: null }
    if (!row.group) return { streamId: stream.id, groupId: null }
    const key = normalizeUnitName(row.group)
    const group = stream.groups?.find((item) => normalizeUnitName(item.name) === key)
    return { streamId: stream.id, groupId: group?.id ?? null }
  }

  return { streams, streamsCreated, groupsCreated, idOf }
}

/** Ներմուծվող տողից կառուցում է պահպանման պատրաստ քննությունը։ */
export const toExamRecord = (
  cohortId: string,
  row: ExamImportRow,
  ids: { streamId: string | null; groupId: string | null },
  user: AuthUser,
): Exam => ({
  id: createId(),
  cohortId,
  streamId: ids.streamId,
  groupId: ids.groupId,
  subject: row.subject,
  lecturer: row.lecturer,
  assistant: row.assistant,
  assistant2: row.assistant2,
  // Լսարանը պաշտոնական ձևում չկա
  room: '',
  date: row.date,
  startTime: row.startTime,
  endTime: addTwoHours(row.startTime),
  kind: row.kind,
  form: row.form,
  retake1Date: row.retake1Date,
  retake1Time: row.retake1Time,
  retake2Date: row.retake2Date,
  retake2Time: row.retake2Time,
  note: '',
  updatedAt: nowIso(),
  updatedBy: user.id,
})

/** Ավարտի ժամը՝ սկզբից 2 ժամ հետո (պաշտոնական ձևում ավարտ չկա)։ */
const addTwoHours = (time: string): string => {
  const [hours = '0', minutes = '0'] = time.split(':')
  const total = Math.min(Number(hours) * 60 + Number(minutes) + 120, 23 * 60 + 59)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
