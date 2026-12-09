import { Building2, EyeOff, FileCheck2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { useAuth } from '../../auth/auth.context'
import { EmptyState, ErrorState, PageLoader } from '../../common/components/feedback.component'
import { PageHeader } from '../../common/components/page-header.component'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { ForbiddenPage } from '../../common/pages/status.page'
import { cn } from '../../common/utils/classnames'
import { groupCohorts } from '../../faculties/faculties.utils'
import { useFaculty } from '../../faculties/hooks/use-faculties'
import { useExamSummary } from '../hooks/use-exam-summary'

interface ExamFacultyPageProps {
  /** Ադմինի բաժնում կուրսերը տանում են խմբագրիչ, ոչ թե դիտման էջ։ */
  isAdmin?: boolean
}

/**
 * Մեկ ֆակուլտետի քննագրաֆիկների էջը։ Գլխավոր ցանկից ֆակուլտետի վերնագրի վրա
 * սեղմելով բացվում է այստեղ, որտեղ կուրսերը ավելի ընդարձակ են՝ բաժիններով
 * խմբավորված և քննությունների քանակով։ Ուղիղ կուրս ընտրելը գլխավոր էջից
 * շարունակում է աշխատել։
 */
export const ExamFacultyPage = ({ isAdmin = false }: ExamFacultyPageProps) => {
  const { facultyId } = useParams<{ facultyId: string }>()
  const { canEditFaculty } = useAuth()
  const { data: faculty, error, isLoading, reload } = useFaculty(facultyId)
  const { data: summary } = useExamSummary()
  const counts = new Map((summary ?? []).map((entry) => [entry.cohortId, entry.count]))

  useDocumentTitle(faculty ? `Քննագրաֆիկ — ${faculty.name}` : 'Քննագրաֆիկ')

  if (isLoading && !faculty) return <PageLoader />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!faculty) return null
  if (isAdmin && !canEditFaculty(faculty.id)) return <ForbiddenPage />

  const buildLink = isAdmin ? APP_ROUTES.admin.examsEditor : APP_ROUTES.exams
  const backLink = isAdmin ? APP_ROUTES.admin.exams : APP_ROUTES.examsList
  const groups = groupCohorts(faculty).filter((group) => group.cohorts.length > 0)
  const total = faculty.cohorts.reduce((sum, cohort) => sum + (counts.get(cohort.id) ?? 0), 0)

  return (
    <>
      <nav className="print-hidden mb-3 text-sm">
        <Link to={backLink} className="font-semibold text-brand-600 hover:underline">
          ← Քննագրաֆիկ
        </Link>
      </nav>

      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Building2 className="size-6 text-brand-600" />
            {faculty.name}
          </span>
        }
        description={
          <>
            {faculty.dean && <>Դեկան՝ {faculty.dean}. </>}
            {total > 0 ? `Ընդամենը ${total} քննություն։ ` : 'Քննություններ դեռ կազմված չեն։ '}
            Ընտրեք կուրսը։
          </>
        }
      />

      {groups.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="size-10" />}
          title="Այս ֆակուլտետում էջեր չկան"
          description="Կուրսեր դեռ ավելացված չեն։"
        />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <section key={group.division?.id ?? 'main'}>
              <h2 className="mb-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
                {group.division ? group.division.name : 'Հիմնական'}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {group.cohorts.map((cohort) => {
                  const count = counts.get(cohort.id) ?? 0
                  return (
                    <Link
                      key={cohort.id}
                      to={buildLink(cohort.id)}
                      className={cn(
                        'flex flex-col gap-1 rounded-2xl border p-4 transition-colors',
                        count > 0
                          ? 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-brand-800 dark:hover:bg-brand-950/30'
                          : 'border-dashed border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:bg-slate-800/60',
                      )}
                    >
                      <span className="flex items-center gap-2 font-bold">
                        <span className="min-w-0 flex-1">{cohort.name}</span>
                        {isAdmin && !cohort.isPublished && (
                          <EyeOff
                            className="size-4 shrink-0 text-amber-500"
                            aria-label="Սևագիր՝ հանրությանը չի երևում"
                          />
                        )}
                      </span>
                      <span className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        {cohort.studyForm === 'part_time' ? 'Հեռակա' : 'Առկա'}
                        <span aria-hidden>·</span>
                        <span className={cn('tabular-nums', count > 0 && 'font-semibold text-brand-700 dark:text-brand-300')}>
                          {count > 0 ? `${count} քննություն` : 'դատարկ'}
                        </span>
                      </span>
                    </Link>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
