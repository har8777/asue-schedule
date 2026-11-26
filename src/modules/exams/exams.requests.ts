import { httpClient } from '../common/http/http-client'
import type { CohortExams, Exam, ExamPayload } from './exams.types'

export const examsRequests = {
  get: async (cohortId: string): Promise<CohortExams> =>
    (await httpClient.get<CohortExams>(`/cohorts/${cohortId}/exams`)).data,

  create: async (cohortId: string, payload: ExamPayload): Promise<Exam> =>
    (await httpClient.post<Exam>(`/cohorts/${cohortId}/exams`, payload)).data,

  update: async (cohortId: string, examId: string, payload: ExamPayload): Promise<Exam> =>
    (await httpClient.patch<Exam>(`/cohorts/${cohortId}/exams/${examId}`, payload)).data,

  remove: async (cohortId: string, examId: string): Promise<void> => {
    await httpClient.delete(`/cohorts/${cohortId}/exams/${examId}`)
  },
}
