import type { Faculty } from '../faculties/faculties.types'
import type { SlotTime } from '../settings/settings.types'
import type { DayKey, SlotKey } from './schedule.constants'

export type CohortKind = 'year' | 'program'

/** Որ ցանկի հերթականությունն է փոխվում. դասացուցակի՞, թե՞ քննագրաֆիկի։ */
export type CohortOrderScope = 'schedule' | 'exams'

/** Հոսքի ներսի խումբը՝ քննագրաֆիկի «Խումբը» սյունակը։ */
export interface CohortGroup {
  id: string
  name: string
}

export interface CohortStream {
  id: string
  name: string
  /** Խմբերը։ Բացակայությունը նշանակում է, որ հոսքը խմբերի բաժանված չէ։ */
  groups?: CohortGroup[]
}

export interface CohortSettings {
  streams: CohortStream[]
  /** Մասնագիտությունը՝ պաշտոնական վերնագրում, օր.՝ «Կառավարում (ըստ ոլորտի)»։ */
  programName?: string
  days: DayKey[]
  daySlotStart: Partial<Record<DayKey, SlotKey>>
  /** Ուսումնական պլանով հաստատված ժամերը՝ ընդհանուր կարգավորումները փոխարինող։ */
  slotTimes?: Partial<Record<SlotKey, SlotTime>>
  /**
   * «Ժամ» վանդակի ձեռքով փոխված գրվածքը՝ ըստ օրվա (շաբաթվա օր կամ նստաշրջանի
   * ամսաթիվ) և դասաժամի։ Չնշվածը ցուցադրվում է իր համարով (օր.՝ «1-2»)։
   */
  slotLabels?: Record<string, Partial<Record<SlotKey, string>>>
}

/** Կուրս (օր.՝ «1-ին կուրս») կամ առանձին ծրագիր (օր.՝ «Սերվիս»)։ */
/** Ուսուցման ձևը. առկա (շաբաթական ձևաչափ) կամ հեռակա (շաբաթներով, ամսաթվերով)։ */
export type StudyForm = 'full_time' | 'part_time'

export interface Cohort {
  id: string
  facultyId: string
  /** Կցված բաժինը (օր.՝ «Հեռակա»)։ null՝ ֆակուլտետի հիմնական ցանկում։ */
  divisionId: string | null
  name: string
  kind: CohortKind
  /** Տեղը դասացուցակի ցանկերում (վահանակ, ներդիրներ, ուսումնական պլան)։ */
  sortOrder: number
  /** Տեղը քննագրաֆիկի ցանկերում. դասավորվում է առանձին։ */
  examSortOrder: number
  studyForm: StudyForm
  /** Սևագիր կուրսը տեսնում է միայն գլխավոր ադմինը։ */
  isPublished: boolean
  settings: CohortSettings
}

export interface LessonPart {
  subject: string
  lecturers: string[]
  rooms: string[]
  /** Միայն երբ ընտրովի խումբը դասաժամի կեսում է. 1՝ համարիչ, 2՝ հայտարար (տե՛ս lesson-halves.ts)։ */
  half?: 1 | 2
  /** Պատուհանի տողերի համարները, երբ մեջտեղում դատարկ դաշտ կա (տե՛ս lesson-rows.ts)։ */
  lecturerRows?: number[]
  roomRows?: number[]
}

export interface LessonKey {
  day: DayKey
  slot: SlotKey
  streamId: string
}

export interface Lesson extends LessonKey {
  id: string
  cohortId: string
  parts: LessonPart[]
  updatedAt: string
  updatedBy: string | null
}

export interface CohortSchedule {
  faculty: Faculty
  cohort: Cohort
  lessons: Lesson[]
}

export interface LessonLocation {
  facultyId: string
  facultyName: string
  cohortId: string
  cohortName: string
  streamId: string
  streamName: string
  partIndex: number
  partsCount: number
}

export interface ScheduleConflict {
  kind: 'lecturer' | 'room'
  name: string
  day: DayKey
  slot: SlotKey
  isInternal: boolean
  locations: LessonLocation[]
}

export interface SaveLessonPayload extends LessonKey {
  parts: LessonPart[]
}

/** Ով է զբաղեցնում դասախոսին կամ լսարանը նույն ժամին (այլ վանդակում կամ ֆակուլտետում)։ */
export interface Occupant {
  name: string
  partIndex: number
  partsCount: number
  location: LessonLocation
}

export interface SlotOccupancy {
  lecturers: Occupant[]
  rooms: Occupant[]
}

export interface SaveLessonResult {
  lesson: Lesson | null
  conflicts: ScheduleConflict[]
}

export interface UpdateCohortResult {
  cohort: Cohort
  removedLessons: number
  /** Դասեր, որոնց օրը կոդը չի ճանաչում — պահվել են, ոչ թե ջնջվել։ */
  keptUnknownLessons: number
}
