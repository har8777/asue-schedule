import { FileCheck2 } from 'lucide-react'
import { useMemo } from 'react'
import { APP_ROUTES } from '../../../app/app.routes'
import { useAuth } from '../../auth/auth.context'
import { ErrorState, PageLoader } from '../../common/components/feedback.component'
import { PageHeader } from '../../common/components/page-header.component'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { useFaculties } from '../../faculties/hooks/use-faculties'
import { ExamFacultyGrid } from '../components/exam-faculty-grid.component'
import { ExamStatusBadge } from '../components/exam-status-badge.component'
import { useExamApprovals } from '../hooks/use-exam-approval'
import { useExamSummary } from '../hooks/use-exam-summary'

/**
 * Ադմինի «Քննագրաֆիկ» բաժինը. ցույց է տալիս կուրսերը (ներառյալ սևագրերը) և
 * քննությունների քանակը, ամեն մեկից՝ դեպի խմբագրիչ։ Ֆակուլտետի ադմինը տեսնում է
 * միայն իր ֆակուլտետը, գլխավոր ադմինը՝ բոլորը։
 */
export const AdminExamsPage = () => {
  useDocumentTitle('Քննագրաֆիկ — կառավարում')
  const { user, hasFullScope } = useAuth()
  const { data: faculties, error, isLoading, reload } = useFaculties()
  const { data: summary } = useExamSummary()
  const counts = new Map((summary ?? []).map((entry) => [entry.cohortId, entry.count]))
  // Հաստատման շղթայի քայլը՝ ամեն ֆակուլտետի համար, և արդյոք այն սպասում է հենց այս օգտատիրոջը
  const { data: approvals } = useExamApprovals()
  const approvalOf = new Map((approvals ?? []).map((entry) => [entry.facultyId, entry]))

  const visibleFaculties = useMemo(() => {
    if (!faculties) return null
    if (hasFullScope) return faculties
    return user?.facultyId ? faculties.filter((faculty) => faculty.id === user.facultyId) : []
  }, [faculties, hasFullScope, user?.facultyId])

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <FileCheck2 className="size-6 text-brand-600" />
            Քննագրաֆիկ
          </span>
        }
        description="Սեղմեք ֆակուլտետի անվան վրա՝ բոլոր կուրսերը տեսնելու համար, կամ ընտրեք կուրսը ուղիղ այստեղից։ Քննագրաֆիկը դրսի դիտողներին երևում է միայն հաստատման շղթայից և հրապարակումից հետո։"
      />

      {isLoading && !faculties && <PageLoader />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {visibleFaculties && (
        <ExamFacultyGrid
          faculties={visibleFaculties}
          buildFacultyLink={APP_ROUTES.admin.examsFaculty}
          buildLink={APP_ROUTES.admin.examsEditor}
          facultyCount={(faculty) =>
            faculty.cohorts.reduce((sum, cohort) => sum + (counts.get(cohort.id) ?? 0), 0)
          }
          isDimmed={(cohort) => (counts.get(cohort.id) ?? 0) === 0}
          renderFacultyNote={(faculty) => {
            const approval = approvalOf.get(faculty.id)
            if (!approval || approval.exams === 0) return null
            return (
              <p className="mb-3 flex flex-wrap items-center gap-1.5">
                <ExamStatusBadge status={approval.status} />
                {approval.isAwaitingUser && (
                  <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                    Սպասում է Ձեր գործողությանը
                  </span>
                )}
                {approval.hasUnlockRequest && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    Խնդրում են բացել խմբագրումը
                  </span>
                )}
              </p>
            )
          }}
          renderBadge={(cohort) => {
            const count = counts.get(cohort.id) ?? 0
            if (count === 0) return null
            return (
              <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-black tabular-nums text-inherit">
                {count}
              </span>
            )
          }}
        />
      )}
    </>
  )
}
