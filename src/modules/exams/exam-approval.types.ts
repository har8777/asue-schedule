import type { ExamApprovalMode } from '../faculties/faculties.types'

/**
 * Քննագրաֆիկի հաստատման շղթան. փոխդեկան → ակադեմիական կազմի սպասարկման բաժնի
 * պետ → պրոռեկտոր → գլխավոր ադմինի հրապարակում։ Տե՛ս
 * server/src/modules/exam-approvals/exam-approvals.constants.ts։
 */
export const EXAM_STATUSES = ['draft', 'submitted', 'reviewed', 'approved', 'published'] as const
export type ExamStatus = (typeof EXAM_STATUSES)[number]

/** Որտե՞ղ է հիմա քննագրաֆիկը։ */
export const EXAM_STATUS_LABELS: Record<ExamStatus, string> = {
  draft: 'Լրացվում է',
  submitted: 'Բաժնի պետի մոտ',
  reviewed: 'Պրոռեկտորի մոտ',
  approved: 'Սպասում է հրապարակման',
  published: 'Հրապարակված է',
}

/** Նույնը՝ ամբողջական նախադասությամբ, կարգավիճակի վահանակի համար։ */
export const EXAM_STATUS_DETAILS: Record<ExamStatus, string> = {
  draft: 'Քննագրաֆիկը լրացնում է փոխդեկանը։ Դրսի դիտողները այն չեն տեսնում։',
  submitted: 'Փոխդեկանը հաստատել է։ Ստուգում է ակադեմիական կազմի սպասարկման բաժնի պետը։',
  reviewed: 'Բաժնի պետը հաստատել է։ Ստուգում է պրոռեկտորը։',
  approved: 'Պրոռեկտորը հաստատել է։ Մնում է գլխավոր ադմինիստրատորի հրապարակումը։',
  published: 'Քննագրաֆիկը հրապարակված է և բաց է բոլորին։',
}

/** Շղթայի քայլերի կարճ անվանումները՝ ըստ հերթականության։ */
export const EXAM_STEP_LABELS: Record<ExamStatus, string> = {
  draft: 'Փոխդեկան',
  submitted: 'Բաժնի պետ',
  reviewed: 'Պրոռեկտոր',
  approved: 'Հրապարակում',
  published: 'Հրապարակված',
}

export type ExamApprovalAction = 'submit' | 'review' | 'approve' | 'publish' | 'return' | 'request'

export interface ExamUnlockRequest {
  note: string
  userName: string
  at: string
}

export interface CohortExamApproval {
  cohortId: string
  cohortName: string
  status: ExamStatus
  exams: number
  /** Քանի տողում դեռ չկա դասախոս, օր կամ ժամ։ */
  incomplete: number
  canEdit: boolean
  /** Հասանելի գործողությունները՝ ամեն կուրս առանձին հաստատելիս։ */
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

export interface FacultyExamApproval {
  facultyId: string
  mode: ExamApprovalMode
  /** Ֆակուլտետի ընդհանուր քայլը՝ քննագրաֆիկ ունեցող կուրսերից ամենահետ մնացածը։ */
  status: ExamStatus
  exams: number
  incomplete: number
  /** Հասանելի գործողությունները՝ ամբողջ ֆակուլտետով հաստատելիս։ */
  actions: ExamApprovalAction[]
  unlockRequest: ExamUnlockRequest | null
  cohorts: CohortExamApproval[]
  history: ExamApprovalEvent[]
}

export interface FacultyExamApprovalSummary {
  facultyId: string
  mode: ExamApprovalMode
  status: ExamStatus
  exams: number
  /** Այս օգտատերը հիմա ունի հաստատելու կամ հրապարակելու գործողություն։ */
  isAwaitingUser: boolean
  hasUnlockRequest: boolean
  cohorts: { cohortId: string; status: ExamStatus; exams: number }[]
}
