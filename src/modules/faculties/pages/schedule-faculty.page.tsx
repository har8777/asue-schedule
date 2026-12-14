import { Building2, CalendarDays } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { EmptyState, ErrorState, PageLoader } from '../../common/components/feedback.component'
import { PageHeader } from '../../common/components/page-header.component'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { cn } from '../../common/utils/classnames'
import { groupCohorts } from '../faculties.utils'
import { useFaculty } from '../hooks/use-faculties'

/**
 * Մեկ ֆակուլտետի դասացուցակների էջը (առանց մուտքի)։ «Դասացուցակներ» էջում
 * ֆակուլտետի քարտի վրա սեղմելիս բացվում է այստեղ. կուրսերը մեծ քարտերով են,
 * բաժիններով խմբավորված։ Նույն կառուցվածքն ունի քննագրաֆիկի ֆակուլտետի էջը։
 */
export const ScheduleFacultyPage = () => {
  const { facultyId } = useParams<{ facultyId: string }>()
  const { data: faculty, error, isLoading, reload } = useFaculty(facultyId)

  useDocumentTitle(faculty ? `Դասացուցակ — ${faculty.name}` : 'Դասացուցակներ')

  if (isLoading && !faculty) return <PageLoader />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!faculty) return null

  const groups = groupCohorts(faculty).filter((group) => group.cohorts.length > 0)

  return (
    <>
      <nav className="print-hidden mb-3 text-sm">
        <Link to={APP_ROUTES.schedules} className="font-semibold text-brand-600 hover:underline">
          ← Դասացուցակներ
        </Link>
      </nav>

      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Building2 className="size-6 shrink-0 text-brand-600" />
            {faculty.name}
          </span>
        }
        description={
          <>
            {faculty.dean && <>Դեկան՝ {faculty.dean}. </>}
            Ընտրեք կուրսը՝ դասացուցակը դիտելու համար։
          </>
        }
      />

      {groups.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-10" />}
          title="Դասացուցակ դեռ չկա"
          description="Հրապարակվելուց հետո այն կերևա այստեղ։"
        />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <section key={group.division?.id ?? 'main'}>
              <h2 className="mb-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
                {group.division ? group.division.name : 'Հիմնական'}
              </h2>
              {/* Հեռախոսում էլ երկու սյունակ */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
                {group.cohorts.map((cohort) => (
                  <Link
                    key={cohort.id}
                    to={APP_ROUTES.schedule(cohort.id)}
                    className={cn(
                      'flex min-w-0 flex-col gap-1 rounded-2xl border p-4 transition-colors max-sm:p-3',
                      cohort.kind === 'program'
                        ? 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-300 hover:bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/20'
                        : 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-brand-800 dark:hover:bg-brand-950/30',
                    )}
                  >
                    <span className="font-bold break-words">{cohort.name}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {cohort.studyForm === 'part_time' ? 'Հեռակա' : 'Առկա'}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
