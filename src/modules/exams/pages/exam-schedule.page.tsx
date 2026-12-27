import { CalendarDays, Eraser, Eye, EyeOff, FileCheck2, Pencil, Plus, Settings2, Trash2, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { PERMISSIONS } from '../../auth/auth.constants'
import { useAuth } from '../../auth/auth.context'
import { Button, ButtonLink } from '../../common/components/button.component'
import { DangerConfirmModal } from '../../common/components/danger-confirm-modal.component'
import { EmptyState, ErrorState, PageLoader } from '../../common/components/feedback.component'
import { useToast } from '../../common/components/toast.context'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { getErrorMessage } from '../../common/http/http-error'
import { ForbiddenPage } from '../../common/pages/status.page'
import { useFaculty } from '../../faculties/hooks/use-faculties'
import { ScheduleHeader } from '../../schedule/components/schedule-header.component'
import { ExamApprovalPanel } from '../components/exam-approval-panel.component'
import { ExamCellEditorModal, type ExamCellTarget } from '../components/exam-cell-editor-modal.component'
import { ExamFormModal } from '../components/exam-form-modal.component'
import { ExamCohortManagerModal } from '../components/exam-cohort-manager-modal.component'
import { ExamCohortTabs } from '../components/exam-cohort-tabs.component'
import { ExamImportModal } from '../components/exam-import-modal.component'
import { OfficialExamTable } from '../components/official-exam-table.component'
import { ExamExportMenu } from '../components/exam-schedule-export-menu.component'
import { examsRequests } from '../exams.requests'
import type { Exam } from '../exams.types'
import { useAdminHeaderLabel } from '../../common/layouts/admin-layout.component'
import { useCohortExams } from '../hooks/use-cohort-exams'
import { useExamApproval } from '../hooks/use-exam-approval'
import { useExamSummary } from '../hooks/use-exam-summary'


interface ExamSchedulePageProps {
  /** Ադմինի բաժնում ներդիրները տանում են խմբագրման էջերին։ */
  isAdmin?: boolean
}

interface FormTarget {
  exam: Exam | null
}

/**
 * Քննագրաֆիկ։ Հանրային էջը ցուցադրում է հրապարակված կուրսի քննությունները՝
 * օրերով խմբավորված, իսկ ադմինի էջը՝ նույն ցուցակը՝ ավելացնելու/խմբագրելու/
 * ջնջելու հնարավորությամբ։
 */
export const ExamSchedulePage = ({ isAdmin = false }: ExamSchedulePageProps) => {
  const { cohortId } = useParams<{ cohortId: string }>()
  const { user, canEditFaculty, can, hasFullScope } = useAuth()
  const toast = useToast()
  const { schedule, error, isLoading, reload, applyExam, removeExam } = useCohortExams(cohortId)
  const { data: faculty, reload: reloadFaculty } = useFaculty(schedule?.faculty.id)
  // Հաստատման շղթան՝ միայն կառավարման էջում. հանրային էջում ներդիրները ցույց են
  // տալիս միայն այն կուրսերը, որոնց քննագրաֆիկը դիտողին բաց է
  const approval = useExamApproval(schedule?.faculty.id, isAdmin)
  const { data: summary } = useExamSummary(!isAdmin)
  const navigate = useNavigate()
  // Ադմինի բաժնում վերնագիրը ցույց է տալիս ընթացիկ ֆակուլտետի անունը
  useAdminHeaderLabel(isAdmin ? (schedule?.faculty.name ?? null) : undefined)
  const [formTarget, setFormTarget] = useState<FormTarget | null>(null)
  // Մեկ վանդակի փոքր պատուհանը. ամբողջ տողի ձևը բացվում է առանձին
  const [cellTarget, setCellTarget] = useState<ExamCellTarget | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Exam | null>(null)
  const [isImportOpen, setIsImportOpen] = useState(false)
  const [isCohortManagerOpen, setIsCohortManagerOpen] = useState(false)
  const [isClearOpen, setIsClearOpen] = useState(false)
  const [isContentClearOpen, setIsContentClearOpen] = useState(false)
  const [isBuilding, setIsBuilding] = useState(false)

  useDocumentTitle(schedule ? `Քննագրաֆիկ — ${schedule.cohort.name}` : 'Քննագրաֆիկ')

  if (isLoading && !schedule) return <PageLoader />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!schedule) return null

  // Ֆակուլտետի քննագրաֆիկը լրացնողը (փոխդեկանը)
  const canEdit = canEditFaculty(schedule.faculty.id)
  // Կառավարման էջը բաց է նաև ստուգողներին՝ բաժնի պետին և պրոռեկտորին
  const isInsider = canEdit || hasFullScope || user?.facultyId === schedule.faculty.id
  if (isAdmin && !isInsider) return <ForbiddenPage />

  // Տողերը խմբագրում է նա, ում մոտ է հիմա քննագրաֆիկը. որոշում է սերվերը
  const canManage = isAdmin && schedule.canEdit
  const buildLink = isAdmin ? APP_ROUTES.admin.examsEditor : APP_ROUTES.exams
  const { cohort, faculty: examFaculty, exams } = schedule

  const deleteExam = async () => {
    if (!deleteTarget || !cohortId) return
    try {
      await examsRequests.remove(cohortId, deleteTarget.id)
      removeExam(deleteTarget.id)
      toast.success('Քննությունը ջնջվեց')
      setDeleteTarget(null)
    } catch (deleteError) {
      toast.error(getErrorMessage(deleteError))
    }
  }

  // Մաքրվում են միայն տողերը. էջը, հոսքերը և խմբերը մնում են
  const clearExams = async () => {
    if (!cohortId) return
    try {
      const { removed } = await examsRequests.clearCohort(cohortId)
      toast.success(`Քննագրաֆիկը մաքրվեց՝ ջնջվեց ${removed} տող`)
      setIsClearOpen(false)
      reload()
    } catch (clearError) {
      toast.error(getErrorMessage(clearError))
    }
  }

  // Դատարկվում է միայն պարունակությունը. տողերը մնում են հոսքով և խմբով
  const clearContent = async () => {
    if (!cohortId) return
    try {
      await examsRequests.clearContent(cohortId)
      toast.success('Քննագրաֆիկի պարունակությունը դատարկվեց')
      setIsContentClearOpen(false)
      reload()
    } catch (clearError) {
      toast.error(getErrorMessage(clearError))
    }
  }

  const importFromSchedule = async () => {
    if (!cohortId) return
    setIsBuilding(true)
    try {
      const { created, unmarked } = await examsRequests.importFromSchedule(cohortId)
      toast.success(created > 0 ? `Դասացուցակից ավելացավ ${created} տող` : 'Ավելացնելու նոր առարկա չկա')
      if (unmarked.length > 0) {
        toast.info(`Պլանում «Քննություն/Ստուգարք» նշում չունեն և չեն ավելացվել՝ ${unmarked.join(', ')}`)
      }
      reload()
    } catch (importError) {
      toast.error(getErrorMessage(importError))
    } finally {
      setIsBuilding(false)
    }
  }

  const fromScheduleButton = canManage && (
    <Button
      variant="secondary"
      icon={<CalendarDays className="size-4" />}
      isLoading={isBuilding}
      onClick={() => void importFromSchedule()}
    >
      Ներմուծել դասացուցակից
    </Button>
  )

  const clearContentButton = canManage && exams.some((exam) => exam.subject) && (
    <Button variant="secondary" size="sm" icon={<Eraser className="size-3.5" />} onClick={() => setIsContentClearOpen(true)}>
      Դատարկել պարունակությունը
    </Button>
  )

  const clearButton = canManage && exams.length > 0 && (
    <Button variant="secondary" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => setIsClearOpen(true)}>
      Մաքրել քննագրաֆիկը
    </Button>
  )

  const addButton = canManage && (
    <Button icon={<Plus className="size-4" />} onClick={() => setFormTarget({ exam: null })}>
      Ավելացնել քննություն
    </Button>
  )

  // Ներմուծումը ֆակուլտետի մակարդակով է՝ մեկ ֆայլը բոլոր կուրսերով
  const importButton = canManage && canEdit && faculty && (
    <Button variant="secondary" icon={<Upload className="size-4" />} onClick={() => setIsImportOpen(true)}>
      Ներմուծել Excel-ից
    </Button>
  )

  // Էջ ավելացնելը/ջնջելը ֆակուլտետի կառավարում է, ոչ թե դասացուցակի խմբագրում
  const canManagePages = canManage && can(PERMISSIONS.MANAGE_FACULTIES)
  const manageButton = canManagePages && faculty && (
    <Button
      variant="secondary"
      size="sm"
      icon={<Settings2 className="size-3.5" />}
      onClick={() => setIsCohortManagerOpen(true)}
    >
      Կառավարել էջերը
    </Button>
  )

  return (
    <>
      <nav className="print-hidden mb-3 flex flex-wrap items-center gap-1.5 text-sm">
        <Link
          to={isAdmin ? APP_ROUTES.admin.exams : APP_ROUTES.examsList}
          className="font-semibold text-brand-600 hover:underline"
        >
          ← Քննագրաֆիկ
        </Link>
        <span className="text-slate-300 dark:text-slate-600">/</span>
        <Link
          to={isAdmin ? APP_ROUTES.admin.examsFaculty(examFaculty.id) : APP_ROUTES.examsFaculty(examFaculty.id)}
          className="font-semibold text-brand-600 hover:underline"
        >
          {examFaculty.name}
        </Link>
      </nav>
      <ScheduleHeader
        facultyName={examFaculty.name}
        cohortName={cohort.name}
        // Ներդիրները նկարում է ExamCohortTabs-ը՝ փաթաթվող և բաժիններով խմբավորված
        cohorts={[]}
        buildLink={buildLink}
        actions={
          <>
            {isAdmin && addButton}
            {isAdmin && fromScheduleButton}
            {isAdmin && importButton}
            {isAdmin && manageButton}
            {isAdmin && clearContentButton}
            {isAdmin && clearButton}
            {!isAdmin && canEdit && (
              <ButtonLink to={APP_ROUTES.admin.examsEditor(cohort.id)} icon={<Pencil className="size-4" />}>
                Խմբագրել
              </ButtonLink>
            )}
            {isAdmin && (
              <ButtonLink to={APP_ROUTES.exams(cohort.id)} variant="secondary" icon={<Eye className="size-4" />}>
                Դիտել
              </ButtonLink>
            )}
            {exams.length > 0 && <ExamExportMenu schedule={schedule} />}
          </>
        }
      />

      {faculty && faculty.cohorts.length > 1 && (
        <div className="-mt-1 mb-4">
          <ExamCohortTabs
            cohorts={
              isAdmin || isInsider
                ? faculty.cohorts
                : faculty.cohorts.filter(
                    (item) => item.id === cohort.id || (summary ?? []).some((entry) => entry.cohortId === item.id),
                  )
            }
            divisions={faculty.divisions}
            buildLink={buildLink}
          />
        </div>
      )}

      {isAdmin && !cohort.isPublished && (
        <div className="print-hidden mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm dark:bg-amber-950/40">
          <EyeOff className="size-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <p className="flex-1 font-semibold text-amber-900 dark:text-amber-200">
            Այս կուրսը դեռ հրապարակված չէ՝ քննագրաֆիկը տեսնում եք միայն Դուք։ Հրապարակեք կուրսը դասացուցակի խմբագրիչից։
          </p>
        </div>
      )}

      {isAdmin && approval.data && (
        <ExamApprovalPanel
          approval={approval.data}
          facultyName={examFaculty.name}
          cohort={{ id: cohort.id, name: cohort.name }}
          onChanged={(next) => {
            approval.setData(next)
            // Քայլի հետ փոխվում է նաև խմբագրման իրավունքը
            reload()
          }}
        />
      )}

      {canManage && exams.length > 0 && (
        <p className="print-hidden mb-2 text-xs text-slate-500 dark:text-slate-400">
          Վանդակի վրա սեղմելով՝ բացվում է միայն այդ վանդակի պատուհանը։ Ամբողջ տողը խմբագրելու կամ ջնջելու համար
          սեղմեք «Կուրսը» սյունակի վանդակը։
        </p>
      )}

      {exams.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="size-10" />}
          title="Քննագրաֆիկը դեռ կազմված չէ"
          description={
            canManage
              ? 'Այս կուրսի համար քննություններ դեռ չեն ավելացվել։ Ներմուծեք դասացուցակից կամ պաշտոնական Excel ֆայլից, կամ ավելացրեք ձեռքով։'
              : 'Այս կուրսի համար քննություններ դեռ չեն ավելացվել։ Փորձեք ավելի ուշ։'
          }
          action={
            canManage ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {fromScheduleButton}
                {addButton}
                {importButton}
                {manageButton}
              </div>
            ) : undefined
          }
        />
      ) : (
        <OfficialExamTable
          cohort={cohort}
          facultyName={examFaculty.name}
          deanName={faculty?.dean}
          deanSignature={faculty?.deanSignature}
          divisionName={faculty?.divisions.find((division) => division.id === cohort.divisionId)?.name ?? ''}
          exams={exams}
          isEditable={canManage}
          onCellClick={(exam, field) => setCellTarget({ exam, field })}
          onRowClick={(exam) => setFormTarget({ exam })}
        />
      )}

      {canManage && (
        <ExamCellEditorModal
          key={cellTarget ? `${cellTarget.exam.id}:${cellTarget.field}` : 'closed'}
          cohort={cohort}
          target={cellTarget}
          exams={exams}
          subjectLecturers={schedule.subjectLecturers ?? []}
          rules={schedule.rules}
          onClose={() => setCellTarget(null)}
          onSaved={(exam) => {
            applyExam(exam)
            toast.success('Վանդակը թարմացվեց')
            setCellTarget(null)
          }}
          onOpenRow={(exam) => {
            setCellTarget(null)
            setFormTarget({ exam })
          }}
        />
      )}

      <ExamFormModal
        isOpen={formTarget !== null}
        cohort={cohort}
        exam={formTarget?.exam ?? null}
        examCount={exams.length}
        subjectLecturers={schedule.subjectLecturers ?? []}
        onClose={() => setFormTarget(null)}
        onSaved={(exam, isNew) => {
          applyExam(exam)
          toast.success(isNew ? 'Քննությունը ավելացվեց' : 'Քննությունը թարմացվեց')
          setFormTarget(null)
        }}
        onDelete={(exam) => {
          setFormTarget(null)
          setDeleteTarget(exam)
        }}
      />

      <DangerConfirmModal
        isOpen={deleteTarget !== null}
        title="Ջնջել քննությունը"
        message={
          deleteTarget
            ? deleteTarget.date
              ? `«${deleteTarget.subject}» քննությունը (${deleteTarget.date}, ${deleteTarget.startTime}–${deleteTarget.endTime}) կջնջվի անվերադարձ։`
              : `«${deleteTarget.subject}» քննությունը կջնջվի անվերադարձ։`
            : ''
        }
        confirmText="Ջնջել"
        onConfirm={deleteExam}
        onClose={() => setDeleteTarget(null)}
      />

      <DangerConfirmModal
        isOpen={isContentClearOpen}
        title="Դատարկել պարունակությունը"
        message={`«${cohort.name}»-ի քննագրաֆիկից կջնջվեն առարկաները, դասախոսները, օրերը, ժամերը և լուծարքները։ Աղյուսակը կմնա՝ կուրսով, հոսքերով և խմբերով։`}
        confirmText="Դատարկել"
        onConfirm={clearContent}
        onClose={() => setIsContentClearOpen(false)}
      />

      <DangerConfirmModal
        isOpen={isClearOpen}
        title="Մաքրել քննագրաֆիկը"
        message={`«${cohort.name}»-ի քննագրաֆիկի բոլոր ${exams.length} տողը կջնջվի անվերադարձ։ Էջը, հոսքերը և խմբերը կմնան։`}
        confirmText="Մաքրել"
        onConfirm={clearExams}
        onClose={() => setIsClearOpen(false)}
      />

      {faculty && (
        <ExamImportModal
          isOpen={isImportOpen}
          faculty={faculty}
          onClose={() => setIsImportOpen(false)}
          onImported={(result) => {
            setIsImportOpen(false)
            const created = result.totalCreated
            const courses = result.cohorts.length
            toast.success(`Ներմուծվեց ${created} քննություն՝ ${courses} կուրսում`)
            reload()
          }}
        />
      )}

      {faculty && canManagePages && (
        <ExamCohortManagerModal
          isOpen={isCohortManagerOpen}
          facultyId={faculty.id}
          facultyName={faculty.name}
          cohorts={faculty.cohorts}
          divisions={faculty.divisions}
          currentCohortId={cohort.id}
          onClose={() => setIsCohortManagerOpen(false)}
          onChanged={(change) => {
            void reloadFaculty()
            // Ընթացիկ էջը ջնջվեց — տանում ենք հարևան էջ, որ դատարկ էկրան չմնա
            if (change.kind === 'deleted' && change.cohort.id === cohort.id) {
              const next = faculty.cohorts.find((item) => item.id !== cohort.id)
              setIsCohortManagerOpen(false)
              navigate(
                next
                  ? buildLink(next.id)
                  : isAdmin
                    ? APP_ROUTES.admin.examsFaculty(faculty.id)
                    : APP_ROUTES.examsFaculty(faculty.id),
                { replace: true },
              )
            }
          }}
        />
      )}
    </>
  )
}
