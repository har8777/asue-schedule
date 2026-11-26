import { badRequest } from '../../core/http/http-error.ts'
import { asRecord, optionalString, requireOneOf, requireString } from '../../core/validation/validators.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import { EXAM_DATE_PATTERN, EXAM_KINDS, EXAM_TIME_PATTERN } from './exams.constants.ts'
import type { ExamInput } from './exams.types.ts'

/** Ստուգում է, որ ամսաթիվը իրական օրացուցային օր է (օր.՝ 2026-02-31-ը անվավեր է)։ */
const isRealDate = (value: string): boolean => {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

const parseDate = (value: unknown): string => {
  const date = requireString(value, 'Քննության ամսաթիվ', { min: 10, max: 10 })
  if (!EXAM_DATE_PATTERN.test(date) || !isRealDate(date)) {
    throw badRequest('«Քննության ամսաթիվ» դաշտը պետք է լինի YYYY-MM-DD ձևաչափով')
  }
  return date
}

const parseTime = (value: unknown, label: string): string => {
  const time = requireString(value, label, { min: 5, max: 5 })
  if (!EXAM_TIME_PATTERN.test(time)) throw badRequest(`«${label}» դաշտը պետք է լինի HH:MM ձևաչափով`)
  return time
}

/** Մուտքային տվյալների ստուգում՝ քննագրաֆիկի մեկ գրառման համար։ */
export const parseExamInput = (cohort: Cohort, input: unknown): ExamInput => {
  const body = asRecord(input)
  const subject = requireString(body.subject, 'Առարկա', { max: 150 })
  const lecturer = requireString(body.lecturer, 'Դասախոս', { max: 100 })
  const room = requireString(body.room, 'Լսարան', { max: 50 })
  const date = parseDate(body.date)
  const startTime = parseTime(body.startTime, 'Սկզբի ժամ')
  const endTime = parseTime(body.endTime, 'Ավարտի ժամ')
  if (endTime <= startTime) throw badRequest('Ավարտի ժամը պետք է լինի սկզբի ժամից ուշ')

  const kind = requireOneOf(body.kind, EXAM_KINDS, 'Տեսակ')
  const note = optionalString(body.note, 'Նշում', 300) ?? ''
  const streamId =
    body.streamId === undefined || body.streamId === null || body.streamId === ''
      ? null
      : requireString(body.streamId, 'Հոսք', { max: 40 })
  if (streamId && !cohort.settings.streams.some((stream) => stream.id === streamId)) {
    throw badRequest('Նման հոսք գոյություն չունի')
  }

  return { streamId, subject, lecturer, room, date, startTime, endTime, kind, note }
}

/** Ժամային միջակայքերի համընկնումը (ամսաթիվը ստուգվում է առանձին)։ */
export const timesOverlap = (a: Pick<ExamInput, 'startTime' | 'endTime'>, b: Pick<ExamInput, 'startTime' | 'endTime'>): boolean =>
  a.startTime < b.endTime && b.startTime < a.endTime
