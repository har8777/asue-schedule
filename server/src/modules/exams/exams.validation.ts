import { badRequest } from '../../core/http/http-error.ts'
import { asRecord, optionalString, requireOneOf, requireString } from '../../core/validation/validators.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import { EXAM_DATE_PATTERN, EXAM_FORMS, EXAM_KINDS, EXAM_TIME_PATTERN } from './exams.constants.ts'
import type { ExamInput } from './exams.types.ts'

/** Քննության տևողությունը, երբ ավարտի ժամը նշված չէ։ */
const DEFAULT_EXAM_HOURS = 2

const addHours = (time: string, hours: number): string => {
  const [h, m] = time.split(':').map(Number)
  const total = Math.min((h ?? 0) * 60 + (m ?? 0) + hours * 60, 23 * 60 + 59)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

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

/** Լուծարքի օրն ու ժամը ոչ պարտադիր են. դատարկը նշանակում է «դեռ նշանակված չէ»։ */
const parseOptionalDate = (value: unknown, label: string): string => {
  const raw = optionalString(value, label, 10) ?? ''
  if (!raw) return ''
  if (!EXAM_DATE_PATTERN.test(raw) || !isRealDate(raw)) throw badRequest(`«${label}» դաշտը պետք է լինի YYYY-MM-DD ձևաչափով`)
  return raw
}

const parseOptionalTime = (value: unknown, label: string): string => {
  const raw = optionalString(value, label, 5) ?? ''
  if (!raw) return ''
  if (!EXAM_TIME_PATTERN.test(raw)) throw badRequest(`«${label}» դաշտը պետք է լինի HH:MM ձևաչափով`)
  return raw
}

/** Մուտքային տվյալների ստուգում՝ քննագրաֆիկի մեկ գրառման համար։ */
export const parseExamInput = (cohort: Cohort, input: unknown): ExamInput => {
  const body = asRecord(input)
  const subject = requireString(body.subject, 'Առարկա', { max: 150 })
  // Պլանից ինքնաշխատ ավելացված տողում դասախոսը, օրն ու ժամը դեռ նշված չեն.
  // դրանք լրացվում են հետո, ուստի դատարկը թույլատրելի է
  const lecturer = optionalString(body.lecturer, 'Դասախոս', 100) ?? ''
  const assistant = optionalString(body.assistant, 'Սեմինարավար', 100) ?? ''
  const assistant2 = optionalString(body.assistant2, 'Երկրորդ սեմինարավար', 100) ?? ''
  // Լսարանը պաշտոնական ձևում չկա, բայց դաշտը պահպանված է՝ հին տվյալները չկորցնելու համար
  const room = optionalString(body.room, 'Լսարան', 50) ?? ''
  const isBlank = (value: unknown): boolean => value === undefined || value === null || value === ''
  const date = isBlank(body.date) ? '' : parseDate(body.date)
  const startTime = isBlank(body.startTime) ? '' : parseTime(body.startTime, 'Սկզբի ժամ')
  // Պաշտոնական քննագրաֆիկում ավարտի ժամ չկա. չլրացվելու դեպքում վերցվում է
  // սկզբից 2 ժամ հետո, որպեսզի բախումների ստուգումը շարունակի աշխատել։
  let endTime = ''
  if (startTime) {
    endTime = isBlank(body.endTime) ? addHours(startTime, DEFAULT_EXAM_HOURS) : parseTime(body.endTime, 'Ավարտի ժամ')
    if (endTime <= startTime) throw badRequest('Ավարտի ժամը պետք է լինի սկզբի ժամից ուշ')
  }

  const kind = requireOneOf(body.kind, EXAM_KINDS, 'Տեսակ')
  const form = body.form === undefined ? 'oral' : requireOneOf(body.form, EXAM_FORMS, 'Քննության ձև')
  const retake1Date = parseOptionalDate(body.retake1Date, '1-ին լուծարքի օր')
  const retake1Time = parseOptionalTime(body.retake1Time, '1-ին լուծարքի ժամ')
  const retake2Date = parseOptionalDate(body.retake2Date, '2-րդ լուծարքի օր')
  const retake2Time = parseOptionalTime(body.retake2Time, '2-րդ լուծարքի ժամ')
  const note = optionalString(body.note, 'Նշում', 300) ?? ''
  const streamId =
    body.streamId === undefined || body.streamId === null || body.streamId === ''
      ? null
      : requireString(body.streamId, 'Հոսք', { max: 40 })
  const stream = streamId ? cohort.settings.streams.find((item) => item.id === streamId) : null
  if (streamId && !stream) throw badRequest('Նման հոսք գոյություն չունի')

  const groupId =
    body.groupId === undefined || body.groupId === null || body.groupId === ''
      ? null
      : requireString(body.groupId, 'Խումբ', { max: 40 })
  if (groupId) {
    if (!stream) throw badRequest('Խումբ նշելու համար նախ ընտրեք հոսքը')
    if (!stream.groups?.some((group) => group.id === groupId)) throw badRequest('Նման խումբ գոյություն չունի')
  }

  return {
    streamId,
    groupId,
    subject,
    lecturer,
    assistant,
    assistant2,
    room,
    date,
    startTime,
    endTime,
    kind,
    form,
    retake1Date,
    retake1Time,
    retake2Date,
    retake2Time,
    note,
  }
}

/** Ժամային միջակայքերի համընկնումը (ամսաթիվը ստուգվում է առանձին)։ */
export const timesOverlap = (a: Pick<ExamInput, 'startTime' | 'endTime'>, b: Pick<ExamInput, 'startTime' | 'endTime'>): boolean =>
  a.startTime < b.endTime && b.startTime < a.endTime
