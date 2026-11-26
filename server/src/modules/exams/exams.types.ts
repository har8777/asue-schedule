import type { Cohort } from '../cohorts/cohorts.types.ts'
import type { Faculty } from '../faculties/faculties.types.ts'
import type { ExamKind } from './exams.constants.ts'

/** Քննագրաֆիկի մեկ գրառում։ */
export interface Exam {
  id: string
  cohortId: string
  /** Կուրսի հոսքը. null՝ երբ քննությունը վերաբերում է ամբողջ կուրսին։ */
  streamId: string | null
  subject: string
  lecturer: string
  room: string
  /** Ամսաթիվը՝ YYYY-MM-DD։ */
  date: string
  /** Սկիզբը՝ HH:MM (24-ժամյա)։ */
  startTime: string
  endTime: string
  kind: ExamKind
  note: string
  updatedAt: string
  updatedBy: string | null
}

export interface ExamInput {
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

/** Հանրային ընթերցման պատասխանը՝ դասացուցակի ձևաչափով։ */
export interface CohortExams {
  faculty: Faculty
  cohort: Cohort
  exams: Exam[]
}

/** Քննագրաֆիկի գրառումը՝ ֆակուլտետի/կուրսի համատեքստով (բախումների համար)։ */
export interface ExamWithContext extends Exam {
  facultyId: string
  facultyName: string
  cohortName: string
  streamName: string | null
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

/** Նույն դասախոսը կամ լսարանը նույն ժամին արդեն զբաղված է (նույն ֆակուլտետում)։ */
export interface ExamConflict {
  kind: 'lecturer' | 'room'
  name: string
  date: string
  startTime: string
  endTime: string
  /** Դասերի բախումների պես՝ false՝ երկու տարբեր գրառումների միջև։ */
  isInternal: boolean
  locations: ExamLocation[]
}

export interface ExamConflictDetails {
  conflicts: ExamConflict[]
}
