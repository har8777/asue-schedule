import type { Cohort } from '../schedule/schedule.types'
import type { Exam } from './exams.types'

const WEEKDAY_LABELS = ['Կիրակի', 'Երկուշաբթի', 'Երեքշաբթի', 'Չորեքշաբթի', 'Հինգշաբթի', 'Ուրբաթ', 'Շաբաթ']

const MONTH_LABELS = [
  'հունվարի',
  'փետրվարի',
  'մարտի',
  'ապրիլի',
  'մայիսի',
  'հունիսի',
  'հուլիսի',
  'օգոստոսի',
  'սեպտեմբերի',
  'հոկտեմբերի',
  'նոյեմբերի',
  'դեկտեմբերի',
]

/** Ստուգում է, որ ամսաթիվը իրական օրացուցային օր է (օր.՝ 2026-02-31-ը անվավեր է)։ */
export const isRealExamDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year = 0, month = 0, day = 0] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

/** Շաբաթվա օրը հայերենով՝ YYYY-MM-DD ամսաթվից։ */
export const getExamWeekday = (date: string): string => {
  // Պլանից եկած, դեռ օր չունեցող տողը
  if (!date) return ''
  const parsed = new Date(`${date}T00:00:00`)
  return Number.isNaN(parsed.getTime()) ? '' : (WEEKDAY_LABELS[parsed.getDay()] ?? '')
}

/** Օր.՝ «15 դեկտեմբերի, 2026»։ */
export const formatExamDate = (date: string): string => {
  const [year, month, day] = date.split('-').map(Number)
  if (!year || !month || !day || month < 1 || month > 12) return date
  return `${day} ${MONTH_LABELS[month - 1]}, ${year}`
}

export const formatExamTime = (exam: Pick<Exam, 'startTime' | 'endTime'>): string => `${exam.startTime}–${exam.endTime}`

export const compareExams = (a: Exam, b: Exam): number =>
  a.date.localeCompare(b.date) ||
  a.startTime.localeCompare(b.startTime) ||
  a.subject.localeCompare(b.subject, 'hy')

export const sortExams = (exams: Exam[]): Exam[] => [...exams].sort(compareExams)

/**
 * Քննագրաֆիկի ցանկերում էջերի կարգը՝ ինչպես ադմինը դասավորել է «Կառավարել
 * էջերը» պատուհանում (`examSortOrder`)։ Առանձին է դասացուցակի կարգից
 * (`sortCohorts`). մեկը փոխելը մյուսին չի դիպչում։
 */
export const sortExamCohorts = (cohorts: Cohort[]): Cohort[] =>
  [...cohorts].sort((a, b) =>
    a.examSortOrder !== b.examSortOrder ? a.examSortOrder - b.examSortOrder : a.name.localeCompare(b.name, 'hy'),
  )

export interface ExamDateGroup {
  date: string
  exams: Exam[]
}

/** Խմբավորում է ըստ օրվա՝ ժամանակագրական կարգով։ */
export const groupExamsByDate = (exams: Exam[]): ExamDateGroup[] => {
  const groups = new Map<string, Exam[]>()
  for (const exam of sortExams(exams)) {
    groups.set(exam.date, [...(groups.get(exam.date) ?? []), exam])
  }
  return [...groups.entries()].map(([date, list]) => ({ date, exams: list }))
}

export const examStreamName = (cohort: Cohort, streamId: string | null): string | null =>
  streamId ? (cohort.settings.streams.find((stream) => stream.id === streamId)?.name ?? streamId) : null
