import type { DayKey, SlotKey } from '../schedule/schedule.constants'
import type { SlotTime } from '../settings/settings.types'
import type { PlanSemester } from './curriculum.constants'

/** Ուսումնական պլանի տող՝ առարկա, կիսամյակ և այդ կիսամյակի ժամաքանակ։ */
export interface PlanSubject {
  subject: string
  hours: number
  semester: PlanSemester
  /** Ընտրովի/լեզվի խմբի կոդը ֆայլից՝ «կ5»։ Խմբի անդամները նույն ժամաքանակն ունեն։ */
  group?: string
  /** Ընտրովի խումբ (ոչ օտար լեզու)՝ դասացուցակում մեկ վանդակ է։ */
  isElective?: boolean
  /** Քննությո՞ւն, թե՞ ստուգարք. սրանով առարկան հայտնվում է քննագրաֆիկում։ */
  assessment?: 'exam' | 'credit'
}

export interface PlanContent {
  subjects: PlanSubject[]
  days: DayKey[]
  daySlotStart: Partial<Record<DayKey, SlotKey>>
  slotTimes: Partial<Record<SlotKey, SlotTime>>
}

/** Առարկայի օգտագործումը հոսքերում՝ հաստատված ժամաքանակի համեմատ։ */
export interface SubjectUsage {
  subject: string
  semester: PlanSemester
  hours: number
  entries: number
  usedByStream: Record<string, number>
}

/**
 * Պլանի տեսքը։ `draft`-ը լրացվում է միայն գլխավոր ադմինի համար. մյուսները
 * տեսնում են բացառապես հաստատվածը (`published`)։
 */
export interface CohortPlanView {
  cohortId: string
  published: PlanContent | null
  draft: PlanContent | null
  hasPendingChanges: boolean
  publishedAt: string | null
  updatedAt: string
  usage: SubjectUsage[]
}

export interface PublishPlanResult extends CohortPlanView {
  removedLessons: number
  /** Դասեր, որոնց օրը կոդը չի ճանաչում — պահվել են, ոչ թե ջնջվել։ */
  keptUnknownLessons: number
  /** Քննագրաֆիկում ավելացված տողեր՝ պլանի «Քննություն» / «Ստուգարք»-ից։ */
  createdExams: number
  /** Քննագրաֆիկից ջնջված տողեր՝ պլանից հանված առարկաների։ */
  removedExams: number
}

/** Պլանից հանված առարկաների հետքը քննագրաֆիկում (հաստատումից առաջ)։ */
export interface PlanExamImpact {
  rows: number
  subjects: string[]
}

export const EMPTY_PLAN_VIEW: CohortPlanView = {
  cohortId: '',
  published: null,
  draft: null,
  hasPendingChanges: false,
  publishedAt: null,
  updatedAt: '',
  usage: [],
}

/** Excel-ից ներմուծվող մեկ տող։ `cohortId`-ն օգտագործվում է, երբ կուրսը արդեն ընտրված է։ */
export interface PlanImportRow {
  cohortId?: string
  facultyName?: string
  cohortName?: string
  subject: string
  hours: number
  semester: PlanSemester
  assessment?: 'exam' | 'credit'
  /** ֖այլի տողի համարը՝ սխալները ցույց տալու համար (չի ուղարկվում սերվեր)։ */
  line?: number
}

export type PlanImportMode = 'merge' | 'replace'

export interface PlanImportCohortResult {
  cohortId: string
  facultyName: string
  cohortName: string
  added: number
  updated: number
  unchanged: number
  removed: number
}

export interface PlanImportSkippedRow {
  row: number
  reason: string
}

export interface PlanImportResult {
  mode: PlanImportMode
  cohorts: PlanImportCohortResult[]
  skipped: PlanImportSkippedRow[]
  totalAdded: number
  totalUpdated: number
}

/** Մեկ կուրսի պլանի վիճակը՝ ցուցակում արագ տեսնելու համար։ */
export interface PlanStatusRow {
  cohortId: string
  cohortName: string
  isCohortPublished: boolean
  publishedCounts: Record<PlanSemester, number>
  draftCounts: Record<PlanSemester, number>
  isPublished: boolean
  hasPendingChanges: boolean
  publishedAt: string | null
  updatedAt: string
}

export interface FacultyPlanStatus {
  facultyId: string
  facultyName: string
  isFacultyPublished: boolean
  cohorts: PlanStatusRow[]
}
