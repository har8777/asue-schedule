import type { Faculty } from '../faculties/faculties.types'
import type { Cohort } from '../schedule/schedule.types'
import type { ExamKind } from './exams.constants'

/** Քննագրաֆիկի մեկ գրառում։ */
export interface Exam {
  id: string
  cohortId: string
  /** Կուրսի հոսքը. null՝ երբ քննությունը ընդհանուր է ամբողջ կուրսի համար։ */
  streamId: string | null
  subject: string
  lecturer: string
  room: string
  /** Ամսաթիվը՝ YYYY-MM-DD։ */
  date: string
  startTime: string
  endTime: string
  kind: ExamKind
  note: string
  updatedAt: string
  updatedBy: string | null
}

export interface CohortExams {
  faculty: Faculty
  cohort: Cohort
  exams: Exam[]
}

/** Քննագրաֆիկի ցանկի համար. քանի քննություն ունի կուրսը։ */
export interface ExamCohortSummary {
  cohortId: string
  count: number
}

export interface ExamPayload {
  streamId: string | null
  subject: string
  lecturer: string
  room: string
  date: string
  startTime: string
  endTime: string
  kind: ExamKind
  note: string
}

export interface ExamLocation {
  examId: string
  facultyId: string
  facultyName: string
  cohortId: string
  cohortName: string
  streamId: string | null
  streamName: string | null
  subject: string
  lecturer: string
  room: string
  date: string
  startTime: string
  endTime: string
}

/** Սերվերի 409 պատասխանի մանրամասները՝ ցուցադրելի բախումներով։ */
export interface ExamConflict {
  kind: 'lecturer' | 'room'
  name: string
  date: string
  startTime: string
  endTime: string
  isInternal: boolean
  locations: ExamLocation[]
}

export interface ExamConflictDetails {
  conflicts: ExamConflict[]
}
