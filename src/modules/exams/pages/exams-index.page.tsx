import { FileCheck2 } from 'lucide-react'
import { useMemo } from 'react'
import { APP_ROUTES } from '../../../app/app.routes'
import { useAuth } from '../../auth/auth.context'
import { EmptyState, ErrorState, PageLoader } from '../../common/components/feedback.component'
import { PageHeader } from '../../common/components/page-header.component'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { useFaculties } from '../../faculties/hooks/use-faculties'
import { ExamFacultyGrid } from '../components/exam-faculty-grid.component'
import { useExamSummary } from '../hooks/use-exam-summary'

/**
 * «Քննագրաֆիկ» բաժնի մուտքը. ուսանողն ընտրում է ֆակուլտետն ու կուրսը, և բացվում
 * է տվյալ կուրսի քննությունների ցանկը։ Կոճակի կողքի թիվը ցույց է տալիս, թե քանի
 * քննություն կա արդեն կազմված։
 *
 * Էջը բաց է բոլորին։ Դրսի դիտողը տեսնում է միայն **հրապարակված**
 * քննագրաֆիկները. համալսարանական մակարդակի հաշիվները՝ բոլորը, ֆակուլտետի
 * ադմինը՝ նաև իր ֆակուլտետի դեռ չհրապարակվածները։
 */
export const ExamsIndexPage = () => {
  useDocumentTitle('Քննագրաֆիկ')
  const { user, hasFullScope } = useAuth()
  const { data: faculties, error, isLoading, reload } = useFaculties()
  const { data: summary } = useExamSummary()
  const counts = new Map((summary ?? []).map((entry) => [entry.cohortId, entry.count]))

  const visibleFaculties = useMemo(() => {
    if (!faculties || !summary) return null
    if (hasFullScope) return faculties
    // Քանակների ցանկում արդեն միայն այն կուրսերն են, որոնց քննագրաֆիկը այս դիտողին բաց է
    const open = new Set(summary.map((entry) => entry.cohortId))
    return faculties
      .map((faculty) =>
        faculty.id === user?.facultyId
          ? faculty
          : { ...faculty, cohorts: faculty.cohorts.filter((cohort) => open.has(cohort.id)) },
      )
      .filter((faculty) => faculty.cohorts.length > 0)
  }, [faculties, summary, hasFullScope, user?.facultyId])

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <FileCheck2 className="size-6 text-brand-600" />
            Քննագրաֆիկ
          </span>
        }
        description="Սեղմեք ֆակուլտետի անվան վրա՝ բոլոր կուրսերը տեսնելու համար, կամ ընտրեք կուրսը ուղիղ այստեղից։ Կողքի թիվը՝ քննությունների քանակը։"
      />

      {isLoading && !faculties && <PageLoader />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {visibleFaculties?.length === 0 && (
        <EmptyState
          icon={<FileCheck2 className="size-10" />}
          title="Քննագրաֆիկները դեռ հրապարակված չեն"
          description="Հրապարակվելուց հետո դրանք կերևան այստեղ։ Փորձեք ավելի ուշ։"
        />
      )}
      {visibleFaculties && visibleFaculties.length > 0 && (
        <ExamFacultyGrid
          faculties={visibleFaculties}
          buildFacultyLink={APP_ROUTES.examsFaculty}
          buildLink={APP_ROUTES.exams}
          facultyCount={(faculty) =>
            faculty.cohorts.reduce((sum, cohort) => sum + (counts.get(cohort.id) ?? 0), 0)
          }
          isDimmed={(cohort) => (counts.get(cohort.id) ?? 0) === 0}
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
