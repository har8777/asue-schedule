import { Building2, EyeOff, FileCheck2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { useAuth } from '../../auth/auth.context'
import { Button } from '../../common/components/button.component'
import { DangerConfirmModal } from '../../common/components/danger-confirm-modal.component'
import { EmptyState, ErrorState, PageLoader } from '../../common/components/feedback.component'
import { PageHeader } from '../../common/components/page-header.component'
import { useToast } from '../../common/components/toast.context'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { getErrorMessage } from '../../common/http/http-error'
import { ForbiddenPage } from '../../common/pages/status.page'
import { cn } from '../../common/utils/classnames'
import { groupCohorts } from '../../faculties/faculties.utils'
import { useFaculty } from '../../faculties/hooks/use-faculties'
import { ExamApprovalPanel } from '../components/exam-approval-panel.component'
import { ExamStatusBadge } from '../components/exam-status-badge.component'
import { examsRequests } from '../exams.requests'
import { sortExamCohorts } from '../exams.utils'
import { useExamApproval } from '../hooks/use-exam-approval'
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
  const { user, canEditFaculty, hasFullScope } = useAuth()
  const { data: faculty, error, isLoading, reload } = useFaculty(facultyId)
  const { data: summary, reload: reloadSummary } = useExamSummary()
  // Հաստատման շղթան երևում է միայն կառավարման էջում
  const approval = useExamApproval(facultyId, isAdmin)
  const toast = useToast()
  const [isClearOpen, setIsClearOpen] = useState(false)
  const counts = new Map((summary ?? []).map((entry) => [entry.cohortId, entry.count]))

  useDocumentTitle(faculty ? `Քննագրաֆիկ — ${faculty.name}` : 'Քննագրաֆիկ')

  if (isLoading && !faculty) return <PageLoader />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!faculty) return null
  // Կառավարման էջը բաց է ֆակուլտետի աշխատողին և ստուգողներին (բաժնի պետ, պրոռեկտոր)
  const canEdit = canEditFaculty(faculty.id)
  const isInsider = canEdit || hasFullScope || user?.facultyId === faculty.id
  if (isAdmin && !isInsider) return <ForbiddenPage />

  const buildLink = isAdmin ? APP_ROUTES.admin.examsEditor : APP_ROUTES.exams
  const backLink = isAdmin ? APP_ROUTES.admin.exams : APP_ROUTES.examsList
  // Դրսի դիտողին երևում են միայն հրապարակված քննագրաֆիկ ունեցող կուրսերը
  const visibleCohorts = isInsider ? faculty.cohorts : faculty.cohorts.filter((cohort) => counts.has(cohort.id))
  const groups = groupCohorts({ ...faculty, cohorts: visibleCohorts }, sortExamCohorts).filter((group) => group.cohorts.length > 0)
  const statusOf = new Map((approval.data?.cohorts ?? []).map((item) => [item.cohortId, item.status]))
  const total = faculty.cohorts.reduce((sum, cohort) => sum + (counts.get(cohort.id) ?? 0), 0)

  // Մաքրվում են բոլոր կուրսերի տողերը. էջերը, հոսքերը և խմբերը մնում են
  const clearFaculty = async () => {
    try {
      const result = await examsRequests.clearFaculty(faculty.id)
      toast.success(`Մաքրվեց ${result.cohorts} կուրսի քննագրաֆիկ՝ ջնջվեց ${result.removed} տող`)
      setIsClearOpen(false)
      void reloadSummary()
    } catch (clearError) {
      toast.error(getErrorMessage(clearError))
    }
  }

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
        actions={
          isAdmin &&
          canEdit &&
          total > 0 && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Trash2 className="size-3.5" />}
              onClick={() => setIsClearOpen(true)}
            >
              Մաքրել ֆակուլտետի քննագրաֆիկները
            </Button>
          )
        }
      />

      <DangerConfirmModal
        isOpen={isClearOpen}
        title="Մաքրել ֆակուլտետի քննագրաֆիկները"
        message={`«${faculty.name}»-ի բոլոր կուրսերի քննագրաֆիկները՝ ընդամենը ${total} տող, կջնջվեն անվերադարձ։ Էջերը, հոսքերը և խմբերը կմնան։`}
        confirmText="Մաքրել"
        onConfirm={clearFaculty}
        onClose={() => setIsClearOpen(false)}
      />

      {isAdmin && approval.data && (
        <ExamApprovalPanel
          approval={approval.data}
          facultyName={faculty.name}
          onChanged={(next) => {
            approval.setData(next)
            void reloadSummary()
          }}
        />
      )}

      {groups.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="size-10" />}
          title={isInsider ? 'Այս ֆակուլտետում էջեր չկան' : 'Քննագրաֆիկը դեռ հրապարակված չէ'}
          description={isInsider ? 'Կուրսեր դեռ ավելացված չեն։' : 'Հրապարակվելուց հետո այն կերևա այստեղ։'}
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
                {group.cohorts.map((cohort) => {
                  const count = counts.get(cohort.id) ?? 0
                  return (
                    <Link
                      key={cohort.id}
                      to={buildLink(cohort.id)}
                      className={cn(
                        'flex min-w-0 flex-col gap-1 rounded-2xl border p-4 transition-colors max-sm:p-3',
                        count > 0
                          ? 'border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50/60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-brand-800 dark:hover:bg-brand-950/30'
                          : 'border-dashed border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:bg-slate-800/60',
                      )}
                    >
                      <span className="flex items-center gap-2 font-bold">
                        <span className="min-w-0 flex-1 break-words">{cohort.name}</span>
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
                      {/* Ամեն կուրս առանձին հաստատելիս քայլը երևում է հենց քարտի վրա */}
                      {isAdmin && approval.data?.mode === 'cohort' && count > 0 && (
                        <ExamStatusBadge status={statusOf.get(cohort.id) ?? 'draft'} className="mt-1 self-start" />
                      )}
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
