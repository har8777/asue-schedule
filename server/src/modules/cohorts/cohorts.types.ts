import type { DayKey, SlotKey, SlotTime } from '../schedule-config/schedule-config.constants.ts'

export type CohortKind = 'year' | 'program'

/** Հոսքի ներսի խումբը՝ քննագրաֆիկի «Խումբը» սյունակը։ */
export interface CohortGroup {
  id: string
  name: string
}

export interface CohortStream {
  id: string
  name: string
  /**
   * Խմբերը։ Ամեն խումբ ունի քննագրաֆիկի իր էջը։ Դատարկ ցուցակը նշանակում է,
   * որ հոսքը դեռ խմբերի բաժանված չէ (հին կուրսերը այդպիսին են)։
   */
  groups?: CohortGroup[]
}

/** Աղյուսակի կառուցվածքը՝ հոսքեր, օրեր և յուրաքանչյուր օրվա առաջին դասաժամը։ */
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
   * ամսաթիվ) և դասաժամի, օր.՝ `{ monday: { '1-2': '16:00–17:20' } }`։
   * Չնշված դասաժամը ցուցադրվում է իր համարով (օր.՝ «1-2»)։
   */
  slotLabels?: Record<string, Partial<Record<SlotKey, string>>>
}

/** Կուրս (օր.՝ «1-ին կուրս») կամ առանձին կրթական ծրագիր (օր.՝ «Սերվիս»)։ */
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
