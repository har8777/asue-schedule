import type { Faculty } from '../faculties/faculties.types'
import type { Cohort } from '../schedule/schedule.types'
import type { ExamForm, ExamKind } from './exams.constants'
import type { ExamStatus } from './exam-approval.types'

/** Քննագրաֆիկի մեկ գրառում։ */
export interface Exam {
  id: string
  cohortId: string
  /** Կուրսի հոսքը. null՝ երբ քննությունը ընդհանուր է ամբողջ կուրսի համար։ */
  streamId: string | null
  /** Հոսքի խումբը. null՝ երբ վերաբերում է ամբողջ հոսքին։ */
  groupId: string | null
  subject: string
  lecturer: string
  /** Սեմինարավարը՝ պաշտոնական ձևի 8-րդ սյունակը։ */
  assistant: string
  /** Երկրորդ սեմինարավարը՝ 9-րդ սյունակը։ */
  assistant2: string
  room: string
  /** Ամսաթիվը՝ YYYY-MM-DD։ */
  date: string
  startTime: string
  endTime: string
  kind: ExamKind
  /** Քննության ձևը՝ բանավոր, գրավոր կամ համակարգչային։ */
  form: ExamForm
  /** Լուծարքների օրերն ու ժամերը։ Դատարկ՝ նշանակված չէ։ */
  retake1Date: string
  retake1Time: string
  retake2Date: string
  retake2Time: string
  note: string
  updatedAt: string
  updatedBy: string | null
}

export interface CohortExams {
  faculty: Faculty
  cohort: Cohort
  exams: Exam[]
  /** Դասացուցակում յուրաքանչյուր առարկան դասավանդողները՝ ձևի առաջարկների համար։ */
  subjectLecturers?: SubjectLecturers[]
  /** Կուրսի կանոնները՝ վանդակի պատուհանի հուշումների համար (ստուգումը սերվերում է)։ */
  rules?: ExamRules
  /** Հաստատման շղթայի քայլը։ */
  status: ExamStatus
  /** Այս օգտատերը կարո՞ղ է հիմա խմբագրել տողերը (կախված է քայլից և դերից)։ */
  canEdit: boolean
}

export interface ExamRules {
  /** Առկա բակալավրիատ՝ մեկ օր հանգիստ նույն ուսանողների բոլոր քննությունների միջև։ */
  restDays: boolean
  /** Ընտրովի առարկաները՝ առարկայի բանալի → ընտրովի խմբի կոդ («կ5»)։ */
  electiveGroups: Record<string, string>
}

export interface SubjectLecturers {
  subject: string
  lecturers: string[]
}

/** Քննագրաֆիկի ցանկի համար. քանի քննություն ունի կուրսը։ */
export interface ExamCohortSummary {
  cohortId: string
  count: number
}

export interface ExamPayload {
  streamId: string | null
  groupId: string | null
  subject: string
  lecturer: string
  assistant: string
  assistant2: string
  room: string
  date: string
  startTime: string
  /** Ոչ պարտադիր. չնշելու դեպքում սերվերը վերցնում է սկզբից 2 ժամ հետո։ */
  endTime?: string
  kind: ExamKind
  form: ExamForm
  retake1Date: string
  retake1Time: string
  retake2Date: string
  retake2Time: string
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

/** Ներմուծման արդյունքը՝ ըստ կուրսերի։ */
export interface ExamImportCohortResult {
  cohortId: string
  cohortName: string
  created: number
  removed: number
  streamsCreated: string[]
  groupsCreated: string[]
}

export interface ExamImportResult {
  cohorts: ExamImportCohortResult[]
  totalCreated: number
  totalRemoved: number
}
