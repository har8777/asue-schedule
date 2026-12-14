import type { Cohort } from '../cohorts/cohorts.types.ts'
import type { FacultyDivision } from '../divisions/divisions.types.ts'

/**
 * Քննագրաֆիկի հաստատման միավորը. `faculty`՝ ֆակուլտետի բոլոր կուրսերը միասին
 * են անցնում շղթայով, `cohort`՝ ամեն կուրս առանձին։
 */
export const EXAM_APPROVAL_MODES = ['faculty', 'cohort'] as const
export type ExamApprovalMode = (typeof EXAM_APPROVAL_MODES)[number]

export interface Faculty {
  id: string
  name: string
  shortName: string
  /** Մասնաշենք։ Լսարանների բախումը ստուգվում է նույն մասնաշենքի ներսում։ */
  building: string
  /** Դեկանի անուն/ազգանուն։ */
  dean: string
  /** Դեկանի ստորագրությունը՝ data URL։ Դատարկը նշանակում է՝ դրված չէ։ */
  deanSignature: string
  sortOrder: number
  /** Սևագիր ֆակուլտետը տեսնում է միայն գլխավոր ադմինը։ */
  isPublished: boolean
  /** Քննագրաֆիկը հաստատվում է ամբողջ ֆակուլտետով, թե ամեն կուրս առանձին։ */
  examApprovalMode: ExamApprovalMode
  createdAt: string
}

export interface FacultyWithCohorts extends Faculty {
  cohorts: Cohort[]
  /** Կցված բաժինները (օր.՝ «Հեռակա»)՝ քարտի ներսում առանձին խմբերով։ */
  divisions: FacultyDivision[]
}

export interface FacultyInput {
  name: string
  shortName: string
  building: string
  dean: string
  deanSignature?: string
  examApprovalMode: ExamApprovalMode
}
