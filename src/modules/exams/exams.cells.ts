import type { Exam, ExamPayload, SubjectLecturers } from './exams.types'

/**
 * Պաշտոնական աղյուսակի վանդակները, որոնք խմբագրվում են առանձին՝ իրենց փոքր
 * պատուհանով։ Յուրաքանչյուր պատուհան ցույց է տալիս միայն այդ սյունակին
 * վերաբերող տվյալները (օր.՝ «Դասախոս»՝ տվյալ առարկայի դասախոսների ցանկը)։
 */
export const EXAM_CELL_FIELDS = [
  'streamId',
  'groupId',
  'kind',
  'subject',
  'lecturer',
  'assistant',
  'assistant2',
  'date',
  'startTime',
  'retake1Date',
  'retake1Time',
  'retake2Date',
  'retake2Time',
  'form',
] as const
export type ExamCellField = (typeof EXAM_CELL_FIELDS)[number]

export const EXAM_CELL_LABELS: Record<ExamCellField, string> = {
  streamId: 'Հոսք',
  groupId: 'Խումբ',
  kind: 'Քննություն / ստուգարք',
  subject: 'Առարկա',
  lecturer: 'Դասախոս',
  assistant: 'Սեմինարավար',
  assistant2: 'Երկրորդ սեմինարավար',
  date: 'Քննության օր',
  startTime: 'Քննության ժամ',
  retake1Date: '1-ին լուծարքի օր',
  retake1Time: '1-ին լուծարքի ժամ',
  retake2Date: '2-րդ լուծարքի օր',
  retake2Time: '2-րդ լուծարքի ժամ',
  form: 'Քննության ձև',
}

/** Տողի ամսաթվերը՝ քննությունը և երկու լուծարքը։ */
export const EXAM_DATE_FIELDS = ['date', 'retake1Date', 'retake2Date'] as const
export type ExamDateField = (typeof EXAM_DATE_FIELDS)[number]

export const isExamDateField = (field: ExamCellField): field is ExamDateField =>
  (EXAM_DATE_FIELDS as readonly string[]).includes(field)

export const isExamTimeField = (field: ExamCellField): boolean =>
  field === 'startTime' || field === 'retake1Time' || field === 'retake2Time'

export const isExamStaffField = (field: ExamCellField): boolean =>
  field === 'lecturer' || field === 'assistant' || field === 'assistant2'

/** Վանդակի ընթացիկ արժեքը՝ որպես տեքստ (դատարկ հոսքը/խումբը՝ դատարկ տող)։ */
export const examCellValue = (exam: Exam, field: ExamCellField): string => exam[field] ?? ''

/** Առարկաների անունների համեմատում՝ առանց բացատների, գծիկների և մեծատառերի։ */
export const examSubjectKey = (value: string): string => value.toLocaleLowerCase('hy').replace(/[\s\-–—.,]/g, '')

/**
 * Դասախոսի և սեմինարավարի առաջարկները դասացուցակից. `own`՝ հենց այս առարկան
 * դասավանդողները, `all`՝ կուրսի բոլոր դասախոսները (երբ առարկան դասացուցակում
 * դեռ չկա կամ պետք է ուրիշ անուն)։
 */
export const lecturerSuggestions = (
  subjectLecturers: SubjectLecturers[],
  subject: string,
): { own: string[]; all: string[] } => {
  const names = (items: SubjectLecturers[]): string[] =>
    [...new Set(items.flatMap((item) => item.lecturers))].sort((a, b) => a.localeCompare(b, 'hy'))
  const key = examSubjectKey(subject)
  return {
    own: key ? names(subjectLecturers.filter((item) => examSubjectKey(item.subject) === key)) : [],
    all: names(subjectLecturers),
  }
}

/**
 * Տողից՝ սերվերին ուղարկվող ամբողջ գրառումը, վանդակի փոփոխությամբ։ Սկզբի ժամը
 * փոխելիս ավարտը չի ուղարկվում. սերվերը այն հաշվում է նորից (սկզբից 2 ժամ հետո)։
 */
export const toExamPayload = (exam: Exam, changes: Partial<ExamPayload> = {}): ExamPayload => {
  const startTime = changes.startTime ?? exam.startTime
  const keepsEnd = Boolean(startTime) && startTime === exam.startTime && Boolean(exam.endTime)
  return {
    streamId: exam.streamId,
    groupId: exam.groupId,
    subject: exam.subject,
    lecturer: exam.lecturer,
    assistant: exam.assistant,
    assistant2: exam.assistant2,
    room: exam.room,
    date: exam.date,
    kind: exam.kind,
    form: exam.form,
    retake1Date: exam.retake1Date,
    retake1Time: exam.retake1Time,
    retake2Date: exam.retake2Date,
    retake2Time: exam.retake2Time,
    note: exam.note,
    ...changes,
    startTime,
    endTime: keepsEnd ? exam.endTime : undefined,
  }
}

/**
 * Նույն հոսքում նույն առարկայի արդեն նշանակված օրերը (մյուս խմբերի քննությունը,
 * լուծարքները և այս տողի մնացած ամսաթվերը)։ Դրանց նախորդ և հաջորդ օրերը փակ են՝
 * պետք է առնվազն մեկ օր հանգիստ, ուստի պատուհանը դրանք ցույց է տալիս նախապես։
 */
export const scheduledDatesOf = (exams: Exam[], exam: Exam, field: ExamDateField): string[] => {
  if (!exam.streamId) return []
  const key = examSubjectKey(exam.subject)
  const dates = new Set<string>()
  for (const item of exams) {
    if (item.streamId !== exam.streamId || examSubjectKey(item.subject) !== key) continue
    for (const dateField of EXAM_DATE_FIELDS) {
      if (item.id === exam.id && dateField === field) continue
      if (item[dateField]) dates.add(item[dateField])
    }
  }
  return [...dates].sort()
}
