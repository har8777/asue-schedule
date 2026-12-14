import type { ExamApprovalMode } from '../faculties/faculties.types.ts'
import type { ExamApprovalAction, ExamStatus } from './exam-approvals.constants.ts'

/** Փոխդեկանի խնդրանքը՝ բացել խմբագրումը հաստատումից հետո։ */
export interface ExamUnlockRequest {
  note: string
  userName: string
  at: string
}

/** Մեկ կուրսի քննագրաֆիկի վիճակը շղթայում։ */
export interface CohortExamApproval {
  cohortId: string
  cohortName: string
  status: ExamStatus
  /** Քանի տող ունի քննագրաֆիկը։ */
  exams: number
  /** Քանի տողում դեռ չկա դասախոս, օր կամ ժամ. դրանք լրացնելուց հետո է բացվում «Հաստատել»-ը։ */
  incomplete: number
  /** Այս օգտատերը կարո՞ղ է հիմա խմբագրել տողերը։ */
  canEdit: boolean
  /** Այս օգտատիրոջը հասանելի գործողությունները՝ ամեն կուրս առանձին հաստատելիս։ */
  actions: ExamApprovalAction[]
  unlockRequest: ExamUnlockRequest | null
}

export interface ExamApprovalEvent {
  id: string
  cohortId: string | null
  cohortName: string | null
  action: ExamApprovalAction
  toStatus: ExamStatus
  userName: string
  note: string
  createdAt: string
}

/** Ֆակուլտետի քննագրաֆիկների վիճակը՝ կարգավիճակի վահանակի համար։ */
export interface FacultyExamApproval {
  facultyId: string
  mode: ExamApprovalMode
  /** Ֆակուլտետի ընդհանուր քայլը՝ քննագրաֆիկ ունեցող կուրսերից ամենահետ մնացածը։ */
  status: ExamStatus
  exams: number
  incomplete: number
  /** Հասանելի գործողությունները՝ ամբողջ ֆակուլտետով հաստատելիս։ `cohort` ռեժիմում դատարկ է։ */
  actions: ExamApprovalAction[]
  unlockRequest: ExamUnlockRequest | null
  cohorts: CohortExamApproval[]
  history: ExamApprovalEvent[]
}

/** Ցանկի համար. ֆակուլտետի քայլը և արդյոք այն սպասում է հենց այս օգտատիրոջը։ */
export interface FacultyExamApprovalSummary {
  facultyId: string
  mode: ExamApprovalMode
  status: ExamStatus
  exams: number
  /** Այս օգտատերը հիմա ունի առաջ տանող գործողություն (հաստատել կամ հրապարակել)։ */
  isAwaitingUser: boolean
  hasUnlockRequest: boolean
  cohorts: { cohortId: string; status: ExamStatus; exams: number }[]
}
