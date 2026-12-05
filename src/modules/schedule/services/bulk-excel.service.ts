import type { PublicSettings } from '../../settings/settings.types'
import { settingsRequests } from '../../settings/settings.requests'
import { getErrorMessage } from '../../common/http/http-error'
import { facultiesRequests } from '../../faculties/faculties.requests'
import type { FacultyWithCohorts } from '../../faculties/faculties.types'
import type { Cohort, Lesson } from '../schedule.types'
import { scheduleRequests } from '../schedule.requests'
import { indexLessons, sortCohorts } from '../schedule.utils'
import { downloadSchedulesExcel, type ScheduleExcelItem } from './official-excel.service'

/** Զանգվածային արտահանման արդյունքը՝ հայերեն հաղորդագրությունների համար։ */
export interface BulkExcelResult {
  /** Գրված թերթերի քանակը (0՝ եթե ֆայլ չի ստեղծվել)։ */
  sheets: number
  /** Չհաջողված կուրսերի քանակը. մնացածը շարունակում են արտահանվել։ */
  failed: number
  /** Առաջին սխալի հաղորդագրությունը՝ ցուցադրելու համար։ */
  firstError?: string
}

export interface BulkExcelOptions {
  /** Ընթացիկ կարգավորումները. չտրվելու դեպքում բեռնվում են սերվերից։ */
  settings?: PublicSettings
  /** Առաջընթացի զանգ՝ (մշակված, ընդհանուր) կուրսերի քանակով։ */
  onProgress?: (done: number, total: number) => void
}

interface ScheduleSource {
  facultyName: string
  deanName?: string
  cohort: Cohort
}

interface CollectResult {
  items: ScheduleExcelItem[]
  failed: number
  firstError?: string
}

/** Միաժամանակյա հարցումների առավելագույն քանակը՝ սերվերը չծանրաբեռնելու համար։ */
const MAX_CONCURRENT_REQUESTS = 4

const ALL_FACULTIES_FILE_NAME = 'Բոլոր ֆակուլտետների դասացուցակները'

/** Կատարում է աշխատանքները՝ միաժամանակ առավելագույնը `limit` հարցումով։ */
const forEachWithConcurrency = async <T>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> => {
  let nextIndex = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      const item = items[index]
      if (item !== undefined) await worker(item, index)
    }
  })
  await Promise.all(runners)
}

/** Կուրսի բոլոր դասերը՝ ուղիղ սերվերից։ */
export const fetchLessonsForCohort = async (cohortId: string): Promise<Lesson[]> =>
  (await scheduleRequests.getSchedule(cohortId)).lessons

/**
 * Բեռնում է բոլոր կուրսերի դասերը (առավելագույնը 4 միաժամանակյա հարցումով)։
 * Մեկ կուրսի սխալը չի կանգնեցնում մնացածը. հավաքվում է միայն քանակը և առաջին սխալը։
 * Դատարկ դասերով կուրսերը բաց են թողնվում՝ Excel-ում դատարկ թերթ չստանալու համար։
 */
const collectExcelItems = async (
  sources: readonly ScheduleSource[],
  onProgress?: (done: number, total: number) => void,
): Promise<CollectResult> => {
  const items = new Array<ScheduleExcelItem | null>(sources.length).fill(null)
  let failed = 0
  let firstError: string | undefined
  let done = 0

  onProgress?.(0, sources.length)
  await forEachWithConcurrency(sources, MAX_CONCURRENT_REQUESTS, async (source, index) => {
    try {
      const lessons = await fetchLessonsForCohort(source.cohort.id)
      if (lessons.length > 0) {
        items[index] = {
          facultyName: source.facultyName,
          deanName: source.deanName,
          cohort: source.cohort,
          lessons: indexLessons(lessons),
        }
      }
    } catch (fetchError) {
      failed += 1
      firstError ??= getErrorMessage(fetchError)
    } finally {
      done += 1
      onProgress?.(done, sources.length)
    }
  })

  return {
    items: items.filter((item): item is ScheduleExcelItem => item !== null),
    failed,
    firstError,
  }
}

const resolveSettings = async (settings?: PublicSettings): Promise<PublicSettings> =>
  settings ?? settingsRequests.get()

const buildFacultySources = (faculty: FacultyWithCohorts): ScheduleSource[] =>
  sortCohorts(faculty.cohorts).map((cohort) => ({
    facultyName: faculty.name,
    deanName: faculty.dean,
    cohort,
  }))

const writeWorkbook = async (
  collected: CollectResult,
  settings: PublicSettings | undefined,
  fileName: string,
): Promise<BulkExcelResult> => {
  if (collected.items.length === 0) {
    return { sheets: 0, failed: collected.failed, firstError: collected.firstError }
  }
  const sheets = await downloadSchedulesExcel(collected.items, await resolveSettings(settings), fileName)
  return { sheets, failed: collected.failed, firstError: collected.firstError }
}

/** Արտահանում է մեկ ֆակուլտետի բոլոր հասանելի կուրսերի դասացուցակները մեկ Excel-ում։ */
export const downloadFacultyExcel = async (
  facultyId: string,
  options: BulkExcelOptions = {},
): Promise<BulkExcelResult> => {
  const faculty = await facultiesRequests.get(facultyId)
  const collected = await collectExcelItems(buildFacultySources(faculty), options.onProgress)
  return writeWorkbook(collected, options.settings, faculty.name)
}

/**
 * Արտահանում է բոլոր հասանելի ֆակուլտետների դասացուցակները մեկ Excel-ում։
 * Եթե ցանկը տրված չէ, բեռնվում է նույն `/faculties` ցանկը, որն օգտագործում է
 * վահանակը. API-ն արդեն զտել է սևագրերն ու անհասանելի կուրսերը։
 */
export const downloadAllFacultiesExcel = async (
  faculties?: readonly FacultyWithCohorts[],
  options: BulkExcelOptions = {},
): Promise<BulkExcelResult> => {
  const list = faculties ?? (await facultiesRequests.list())
  const sources = list.flatMap(buildFacultySources)
  const collected = await collectExcelItems(sources, options.onProgress)
  return writeWorkbook(collected, options.settings, ALL_FACULTIES_FILE_NAME)
}
