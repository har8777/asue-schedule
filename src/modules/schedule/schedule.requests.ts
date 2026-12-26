import { httpClient } from '../common/http/http-client'
import type { SlotKey } from './schedule.constants'
import type {
  StudyForm,
  Cohort,
  CohortKind,
  CohortOrderScope,
  CohortSchedule,
  CohortSettings,
  LessonKey,
  SaveLessonPayload,
  SaveLessonResult,
  ScheduleConflict,
  SlotOccupancy,
  UpdateCohortResult,
} from './schedule.types'

export const scheduleRequests = {
  getSchedule: async (cohortId: string): Promise<CohortSchedule> =>
    (await httpClient.get<CohortSchedule>(`/cohorts/${cohortId}/schedule`)).data,

  getOccupancy: async (cohortId: string, key: LessonKey): Promise<SlotOccupancy> =>
    (await httpClient.get<SlotOccupancy>(`/cohorts/${cohortId}/occupancy`, { params: key })).data,

  checkConflicts: async (cohortId: string, payload: SaveLessonPayload): Promise<ScheduleConflict[]> =>
    (await httpClient.post<ScheduleConflict[]>(`/cohorts/${cohortId}/lessons/check`, payload)).data,

  saveLesson: async (cohortId: string, payload: SaveLessonPayload): Promise<SaveLessonResult> =>
    (await httpClient.put<SaveLessonResult>(`/cohorts/${cohortId}/lessons`, payload)).data,

  deleteLesson: async (cohortId: string, key: LessonKey): Promise<void> => {
    await httpClient.post(`/cohorts/${cohortId}/lessons/delete`, key)
  },

  clearCohort: async (cohortId: string): Promise<{ deleted: number }> =>
    (await httpClient.delete<{ deleted: number }>(`/cohorts/${cohortId}/lessons`)).data,

  createCohort: async (
    facultyId: string,
    payload: { name: string; kind: CohortKind; divisionId?: string | null; studyForm?: StudyForm },
  ): Promise<Cohort> =>
    (await httpClient.post<Cohort>(`/faculties/${facultyId}/cohorts`, payload)).data,

  updateCohort: async (
    cohortId: string,
    payload: { name?: string; studyForm?: StudyForm; settings?: CohortSettings },
  ): Promise<UpdateCohortResult> =>
    (await httpClient.patch<UpdateCohortResult>(`/cohorts/${cohortId}`, payload)).data,

  /**
   * Ֆակուլտետի էջերի հերթականությունը՝ ուղարկվում է ամբողջ ցանկը։ Դասացուցակը
   * (`schedule`) և քննագրաֆիկը (`exams`) դասավորվում են առանձին։
   */
  reorderCohorts: async (facultyId: string, cohortIds: string[], scope: CohortOrderScope): Promise<Cohort[]> =>
    (await httpClient.patch<Cohort[]>(`/faculties/${facultyId}/cohorts/order`, { cohortIds, scope })).data,

  deleteCohort: async (cohortId: string): Promise<void> => {
    await httpClient.delete(`/cohorts/${cohortId}`)
  },

  /** Հրապարակում է կուրսը (կամ հետ բերում սևագրի)։ */
  /**
   * «Ժամ» վանդակի գրվածքը մեկ օրվա համար. `null`-ը կամ դատարկը վերադարձնում է
   * դասաժամի համարը։
   */
  setSlotLabels: async (cohortId: string, day: string, labels: Partial<Record<SlotKey, string | null>>): Promise<Cohort> =>
    (await httpClient.put<Cohort>(`/cohorts/${cohortId}/slot-labels`, { day, labels })).data,

  setCohortPublished: async (cohortId: string, isPublished: boolean): Promise<Cohort> =>
    (await httpClient.post<Cohort>(`/cohorts/${cohortId}/${isPublished ? 'publish' : 'unpublish'}`)).data,
}
