import { httpClient } from '../common/http/http-client'
import type { CohortExams, Exam, ExamCohortSummary, ExamImportResult, ExamPayload } from './exams.types'

export const examsRequests = {
  get: async (cohortId: string): Promise<CohortExams> =>
    (await httpClient.get<CohortExams>(`/cohorts/${cohortId}/exams`)).data,

  /** Կուրսերի քննությունների քանակները՝ «Քննագրաֆիկ» բաժնի ցանկի համար։ */
  summary: async (): Promise<ExamCohortSummary[]> => (await httpClient.get<ExamCohortSummary[]>('/exams/summary')).data,

  create: async (cohortId: string, payload: ExamPayload): Promise<Exam> =>
    (await httpClient.post<Exam>(`/cohorts/${cohortId}/exams`, payload)).data,

  update: async (cohortId: string, examId: string, payload: ExamPayload): Promise<Exam> =>
    (await httpClient.patch<Exam>(`/cohorts/${cohortId}/exams/${examId}`, payload)).data,

  remove: async (cohortId: string, examId: string): Promise<void> => {
    await httpClient.delete(`/cohorts/${cohortId}/exams/${examId}`)
  },

  /** Դատարկում է պարունակությունը. տողերը մնում են հոսքով և խմբով։ */
  clearContent: async (cohortId: string): Promise<{ cleared: number }> =>
    (await httpClient.post<{ cleared: number }>(`/cohorts/${cohortId}/exams/clear-content`)).data,

  /** Կազմում է տողերը հաստատված պլանից և դասացուցակից. լրացված տողերը չեն փոխվում։ */
  importFromSchedule: async (cohortId: string): Promise<{ created: number; unmarked: string[] }> =>
    (await httpClient.post<{ created: number; unmarked: string[] }>(`/cohorts/${cohortId}/exams/from-schedule`)).data,

  /** Մաքրում է մեկ կուրսի քննագրաֆիկը. ջնջվում են տողերը, էջը մնում է։ */
  clearCohort: async (cohortId: string): Promise<{ removed: number }> =>
    (await httpClient.delete<{ removed: number }>(`/cohorts/${cohortId}/exams`)).data,

  /** Մաքրում է ֆակուլտետի բոլոր կուրսերի քննագրաֆիկները. էջերը մնում են։ */
  clearFaculty: async (facultyId: string): Promise<{ removed: number; cohorts: number }> =>
    (await httpClient.delete<{ removed: number; cohorts: number }>(`/faculties/${facultyId}/exams`)).data,

  /** Պաշտոնական Excel ֆայլի ներմուծումը՝ մեկ ֆակուլտետի բոլոր կուրսերով։ */
  import: async (
    facultyId: string,
    payload: { mode: 'append' | 'replace'; sheets: { cohortId: string; rows: unknown[] }[] },
  ): Promise<ExamImportResult> =>
    (await httpClient.post<ExamImportResult>(`/faculties/${facultyId}/exams/import`, payload)).data,
}
