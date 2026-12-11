import { useAsyncData } from '../../common/hooks/use-async-data'
import { examApprovalRequests } from '../exam-approval.requests'
import type { FacultyExamApproval, FacultyExamApprovalSummary } from '../exam-approval.types'

/** Մեկ ֆակուլտետի քննագրաֆիկների հաստատման վիճակը։ `enabled`՝ միայն ներսի հաշիվների համար։ */
export const useExamApproval = (facultyId: string | undefined, enabled = true) =>
  useAsyncData<FacultyExamApproval | null>(
    () => (facultyId && enabled ? examApprovalRequests.get(facultyId) : Promise.resolve(null)),
    [facultyId, enabled],
  )

/** Բոլոր հասանելի ֆակուլտետների քայլերը՝ «Քննագրաֆիկ» ցանկի նշանների համար։ */
export const useExamApprovals = (enabled = true) =>
  useAsyncData<FacultyExamApprovalSummary[]>(() => (enabled ? examApprovalRequests.list() : Promise.resolve([])), [enabled])
