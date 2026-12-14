import type { DayKey, SlotKey, SlotTime } from '../schedule-config/schedule-config.constants.ts'
import type { PlanSemester } from './curriculum.constants.ts'

/**
 * Ամփոփիչ ստուգման ձևը՝ պլանի «Քննություն» / «Ստուգարք» սյունակներից։
 * Հենց սրանով է առարկան հայտնվում քննագրաֆիկում։
 */
export const PLAN_ASSESSMENTS = ['exam', 'credit'] as const
export type PlanAssessment = (typeof PLAN_ASSESSMENTS)[number]

/** Ուսումնական պլանի տող՝ առարկա, կիսամյակ և այդ կիսամյակի ժամաքանակ։ */
export interface PlanSubject {
  subject: string
  hours: number
  /** 1 կամ 2։ Նույն առարկան կարող է լինել երկու կիսամյակում էլ՝ առանձին ժամերով։ */
  semester: PlanSemester
  /** Ընտրովի/լեզվի խմբի կոդը ֆայլից՝ «կ5»։ Խումբը ժամաքանակ կիսում է։ */
  group?: string
  /** Ընտրովի խումբ (ոչ օտար լեզու)՝ ցանցում զբաղեցնում է **մեկ** վանդակ։ */
  isElective?: boolean
  /** Քննությո՞ւն, թե՞ ստուգարք։ Բացակայում է, եթե պլանում նշված չէ։ */
  assessment?: PlanAssessment
}

/**
 * Կուրսի ուսումնական պլանը՝ **երկու կիսամյակի** առարկաները ժամաքանակով և
 * աղյուսակի կառուցվածքը (շաբաթվա օրեր, օրվա առաջին դասաժամ, դասաժամերի ժամերը)։
 * Դասացուցակ կազմելիս օգտագործվում է ընթացիկ կիսամյակի մասը (կարգավորումներից)։
 */
export interface PlanContent {
  subjects: PlanSubject[]
  days: DayKey[]
  daySlotStart: Partial<Record<DayKey, SlotKey>>
  /** Միայն այս կուրսի համար՝ ընդհանուր կարգավորումները փոխարինող ժամեր։ */
  slotTimes: Partial<Record<SlotKey, SlotTime>>
}

/**
 * Պլանը պահվում է երկու վիճակով. սևագիր (միայն super admin-ը տեսնում է) և
 * հաստատված (տեսնում են ֆակուլտետի ադմինները և ուսանողները)։ Առանց հաստատման
 * super admin-ի ստեղծածը ոչ մի այլ տեղ չի երևում։
 */
export interface CohortPlan {
  cohortId: string
  draft: PlanContent
  published: PlanContent | null
  updatedAt: string
  publishedAt: string | null
  publishedBy: string | null
}

/** Առարկայի օգտագործումը հոսքերում՝ քվոտայի ցուցադրման համար։ */
export interface SubjectUsage {
  subject: string
  semester: PlanSemester
  hours: number
  /** Շաբաթական մուտքերի սահմանաչափը (ժամաքանակ / 32)։ */
  entries: number
  /** Օգտագործված մուտքերը ըստ հոսքերի (stream id → մուտք)։ */
  usedByStream: Record<string, number>
}

/** Super admin-ի համար՝ սևագիրն ու հաստատվածը, մնացածի համար՝ միայն հաստատվածը։ */
export interface CohortPlanView {
  cohortId: string
  /** Գործող (հաստատված) պլանը։ null՝ եթե դեռ հաստատված չէ։ */
  published: PlanContent | null
  /** Սևագիրը՝ միայն super admin-ի համար։ */
  draft: PlanContent | null
  hasPendingChanges: boolean
  publishedAt: string | null
  updatedAt: string
  usage: SubjectUsage[]
}

/** Մեկ կուրսի պլանի վիճակը՝ ցուցակում արագ տեսնելու համար։ */
export interface PlanStatusRow {
  cohortId: string
  cohortName: string
  /** Կուրսն ինքը հրապարակված է, թե՞ դեռ սևագիր։ */
  isCohortPublished: boolean
  /** Առարկաների քանակը հաստատված պլանում՝ ըստ կիսամյակների։ */
  publishedCounts: Record<PlanSemester, number>
  /** Նույնը՝ սևագրում (super admin)։ */
  draftCounts: Record<PlanSemester, number>
  /** Պլանը երբևէ հաստատվե՞լ է։ */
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

/** Excel-ից ներմուծվող մեկ տող՝ ֆակուլտետ, կուրս, դասընթաց և կիսամյակային ժամաքանակ։ */
export interface PlanImportRow {
  facultyName: string
  cohortName: string
  subject: string
  hours: number
  semester: PlanSemester
  assessment?: PlanAssessment
}

/** Ներմուծման ռեժիմ. merge՝ ավելացնում է եղածին, replace՝ փոխարինում է կուրսի ցուցակը։ */
export const PLAN_IMPORT_MODES = ['merge', 'replace'] as const
export type PlanImportMode = (typeof PLAN_IMPORT_MODES)[number]

/** Ներմուծման արդյունքը մեկ կուրսի համար։ */
export interface PlanImportCohortResult {
  cohortId: string
  facultyName: string
  cohortName: string
  /** Նոր ավելացված դասընթացներ։ */
  added: number
  /** Արդեն եղած դասընթացներ, որոնց ժամաքանակը փոխվեց։ */
  updated: number
  /** Ֆայլում կրկնված կամ նույն ժամաքանակով տողեր։ */
  unchanged: number
  /** replace ռեժիմում՝ հանված դասընթացներ։ */
  removed: number
}

/** Տող, որը չի կարողացել ներմուծվել՝ ֆայլի տողի համարով և պատճառով։ */
export interface PlanImportSkippedRow {
  /** Տողի համարը ֆայլում (վերնագրի տողը՝ 1)։ */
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
