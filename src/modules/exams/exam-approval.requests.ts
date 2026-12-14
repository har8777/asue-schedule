import { httpClient } from '../common/http/http-client'
import type { ExamApprovalAction, FacultyExamApproval, FacultyExamApprovalSummary } from './exam-approval.types'

export const examApprovalRequests = {
  /** Բոլոր հասանելի ֆակուլտետների քայլերը՝ ցանկի նշանների համար։ */
  list: async (): Promise<FacultyExamApprovalSummary[]> =>
    (await httpClient.get<FacultyExamApprovalSummary[]>('/exam-approvals')).data,

  get: async (facultyId: string): Promise<FacultyExamApproval> =>
    (await httpClient.get<FacultyExamApproval>(`/faculties/${facultyId}/exam-approval`)).data,

  /**
   * Շղթայի գործողությունը։ `cohortId`-ն ուղարկվում է միայն այն ֆակուլտետում,
   * որտեղ քննագրաֆիկը հաստատվում է ամեն կուրսի համար առանձին։
   */
  perform: async (
    facultyId: string,
    action: ExamApprovalAction,
    payload: { cohortId?: string; note?: string } = {},
  ): Promise<FacultyExamApproval> =>
    (await httpClient.post<FacultyExamApproval>(`/faculties/${facultyId}/exam-approval/${action}`, payload)).data,
}
