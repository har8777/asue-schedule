import { Eye, EyeOff, Redo2, SlidersHorizontal, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { PERMISSIONS } from '../../auth/auth.constants'
import { useAuth } from '../../auth/auth.context'
import { catalogRequests } from '../../catalog/catalog.requests'
import { EMPTY_CATALOG } from '../../catalog/catalog.types'
import { Button, ButtonLink } from '../../common/components/button.component'
import { ComboboxInput } from '../../common/components/combobox-input.component'
import { ErrorState, PageLoader } from '../../common/components/feedback.component'
import { useToast } from '../../common/components/toast.context'
import { useAsyncData } from '../../common/hooks/use-async-data'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { useHotkeys } from '../../common/hooks/use-hotkeys'
import { getErrorMessage } from '../../common/http/http-error'
import { ForbiddenPage } from '../../common/pages/status.page'
import { useSettings } from '../../settings/settings.context'
import { useCohortPlan } from '../../curriculum/hooks/use-cohort-plan'
import { sharedElectiveCode } from '../../curriculum/curriculum.utils'
import { useAdminHeaderLabel } from '../../common/layouts/admin-layout.component'
import { facultiesRequests } from '../../faculties/faculties.requests'
import { useFaculties, useFaculty } from '../../faculties/hooks/use-faculties'
import { CohortSettingsModal } from '../components/cohort-settings-modal.component'
import { LessonEditorModal, type LessonEditTarget } from '../components/lesson-editor-modal.component'
import { ScheduleBoard, type ScheduleView } from '../components/schedule-board.component'
import { ScheduleExportMenu } from '../components/schedule-export-menu.component'
import { ScheduleHeader } from '../components/schedule-header.component'
import { SlotLabelModal, type SlotLabelTarget } from '../components/slot-label-modal.component'
import { useCohortSchedule } from '../hooks/use-cohort-schedule'
import { useScheduleHistory } from '../hooks/use-schedule-history'
import { scheduleRequests } from '../schedule.requests'
import type { Lesson, LessonKey, LessonPart } from '../schedule.types'

/** Դասացուցակի խմբագրիչ. ադմինը՝ միայն իր ֆակուլտետի, գլխավոր ադմինը՝ բոլորի։ */
export const ScheduleEditorPage = () => {
  const { cohortId } = useParams<{ cohortId: string }>()
  const navigate = useNavigate()
  const toast = useToast()
  const { canEditFaculty, can } = useAuth()
  // Դասացուցակը կազմվում է ընթացիկ կիսամյակի համար՝ պլանը պահում է երկուսն էլ
  const { settings } = useSettings()
  const { schedule, lessonMap, error, isLoading, reload, applyLesson, applyCohort } = useCohortSchedule(cohortId)
  // Վերևի վերնագրում ցուցադրվում է ընթացիկ ֆակուլտետի անունը
  useAdminHeaderLabel(schedule?.faculty.name ?? null)
  const facultyId = schedule?.faculty.id
  const { data: faculty, reload: reloadFaculty } = useFaculty(facultyId)
  const { data: catalog, reload: reloadCatalog, setData: setCatalog } = useAsyncData(
    () => (facultyId ? catalogRequests.getForFaculty(facultyId) : Promise.resolve(EMPTY_CATALOG)),
    [facultyId],
  )
  const plan = useCohortPlan(cohortId ?? '')
  const [editTarget, setEditTarget] = useState<LessonEditTarget | null>(null)
  // «Ժամ» վանդակի խմբագրում՝ միայն «Դասաժամերի ժամերի փոփոխում» թույլտվությամբ
  const [slotLabelTarget, setSlotLabelTarget] = useState<SlotLabelTarget | null>(null)
  const canEditSlotLabels = can(PERMISSIONS.EDIT_SLOT_LABELS)
  const [isPublishing, setIsPublishing] = useState(false)
  // Ընթացիկ տեսքը. «Օրերով»-ում PDF-ը չի համապատասխանի էկրանին
  const [activeView, setActiveView] = useState<ScheduleView | null>(null)

  // Դեկանի ընտրություն հենց էջում (օր.՝ «Երեկոյան մագիստրատուրա»-ի համար)
  const { data: allFaculties } = useFaculties()
  const [deanDraft, setDeanDraft] = useState('')
  const [isSavingDean, setIsSavingDean] = useState(false)
  useEffect(() => {
    setDeanDraft(faculty?.dean ?? '')
  }, [faculty?.dean, faculty?.id])
  const deanOptions = useMemo(
    () => [...new Set((allFaculties ?? []).map((item) => item.dean.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hy')),
    [allFaculties],
  )
  const saveDean = async () => {
    if (!faculty || deanDraft.trim() === faculty.dean) return
    setIsSavingDean(true)
    try {
      await facultiesRequests.update(faculty.id, {
        name: faculty.name,
        shortName: faculty.shortName,
        building: faculty.building,
        dean: deanDraft.trim(),
        deanSignature: faculty.deanSignature,
      })
      await reloadFaculty()
      toast.success('Դեկանի անունը պահպանվեց')
    } catch (deanError) {
      toast.error(getErrorMessage(deanError))
    } finally {
      setIsSavingDean(false)
    }
  }

  /** Սևագիր կուրսը հրապարակելուց հետո այն երևում է ուսանողներին։ */
  const publishCohort = async () => {
    if (!cohortId) return
    setIsPublishing(true)
    try {
      const updated = await scheduleRequests.setCohortPublished(cohortId, true)
      applyCohort(updated)
      void reloadFaculty()
      // Սևագիր ֆակուլտետի կուրսը դեռ չի երևա հանրային էջում՝ չխոստանանք հակառակը
      if (schedule && !schedule.faculty.isPublished) {
        toast.info('Կուրսը հրապարակվեց, սակայն ֆակուլտետը դեռ սևագիր է. այն կերևա ֆակուլտետը հրապարակելուց հետո։')
      } else {
        toast.success('Կուրսը հրապարակվեց և այժմ տեսանելի է բոլորին')
      }
    } catch (publishError) {
      toast.error(getErrorMessage(publishError))
    } finally {
      setIsPublishing(false)
    }
  }
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  // Կայուն զանգված՝ պատուհանի ներսի հաշվարկները ամեն render-ի չկրկնվեն
  const planSubjects = useMemo(
    () => (plan.data?.published?.subjects ?? []).filter((item) => item.semester === settings.activeSemester),
    [plan.data, settings.activeSemester],
  )

  useDocumentTitle(schedule ? `Խմբագրում՝ ${schedule.cohort.name}` : 'Խմբագրում')

  const applyChange = useCallback(
    async (key: LessonKey, parts: LessonPart[] | null) => {
      if (!cohortId) return
      try {
        if (parts) {
          const result = await scheduleRequests.saveLesson(cohortId, { ...key, parts })
          applyLesson(key, result.lesson)
        } else {
          await scheduleRequests.deleteLesson(cohortId, key)
          applyLesson(key, null)
        }
        // Հետարկելիս ընդհանուր ընտրովին կարող է փոխվել մյուս հոսքերում էլ
        void reload()
      } catch (changeError) {
        toast.error(getErrorMessage(changeError))
        throw changeError
      }
    },
    [cohortId, applyLesson, toast, reload],
  )

  const history = useScheduleHistory(applyChange)
  const runUndo = () => void history.undo().catch(() => undefined)
  const runRedo = () => void history.redo().catch(() => undefined)
  useHotkeys({ 'mod+z': runUndo, 'mod+shift+z': runRedo, 'mod+y': runRedo }, !editTarget && !isSettingsOpen && !slotLabelTarget)

  const handleLessonChanged = (key: LessonKey, before: LessonPart[] | null, after: Lesson | null) => {
    applyLesson(key, after)
    history.record({ key, before, after: after?.parts ?? null })
    void reloadCatalog()
    // Ընդհանուր ընտրովին սերվերը փոխում է բոլոր հոսքերում՝ թարմացնում ենք ամբողջը
    if (sharedElectiveCode(before) || sharedElectiveCode(after?.parts)) void reload()
  }

  if (isLoading && !schedule) return <PageLoader />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!schedule) return null
  if (!canEditFaculty(schedule.faculty.id)) return <ForbiddenPage />

  return (
    <>
      <ScheduleHeader
        facultyName={schedule.faculty.name}
        cohortName={schedule.cohort.name}
        cohorts={faculty?.cohorts ?? []}
        buildLink={APP_ROUTES.admin.editor}
        actions={
          <>
            <div className="flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
              <Button variant="ghost" size="icon" onClick={runUndo} disabled={!history.canUndo || history.isBusy} title="Հետարկել (Ctrl+Z)" aria-label="Հետարկել">
                <Undo2 className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={runRedo} disabled={!history.canRedo || history.isBusy} title="Կրկնել (Ctrl+Y)" aria-label="Կրկնել">
                <Redo2 className="size-4" />
              </Button>
            </div>
            {can(PERMISSIONS.MANAGE_FACULTIES) && (
              <Button variant="secondary" icon={<SlidersHorizontal className="size-4" />} onClick={() => setIsSettingsOpen(true)}>
                Կարգավորումներ
              </Button>
            )}
            <ButtonLink to={APP_ROUTES.schedule(schedule.cohort.id)} variant="secondary" icon={<Eye className="size-4" />}>
              Դիտել
            </ButtonLink>
            <ScheduleExportMenu schedule={schedule} pdfDisabled={activeView === 'days'} />
          </>
        }
      />

      {/* Դեկանի ընտրություն՝ հենց էջում (օր.՝ «Երեկոյան մագիստրատուրա»-ի համար) */}
      <div className="print-hidden mb-3 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-56 flex-1 flex-col gap-1">
          <label htmlFor="editor-dean" className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
            Ֆակուլտետի դեկան
          </label>
          <ComboboxInput
            id="editor-dean"
            className="max-w-sm"
            value={deanDraft}
            onChange={setDeanDraft}
            onBlur={saveDean}
            options={deanOptions}
            placeholder="Օր.՝ Մ. Մովսիսյան"
          />
        </div>
        <Button variant="secondary" size="sm" isLoading={isSavingDean} onClick={saveDean}>
          Պահպանել դեկանին
        </Button>
        <p className="w-full text-[11px] text-slate-400 sm:w-auto sm:flex-1">
          Անունը երևում է դասացուցակի ներքևի ստորագրության տողում։
        </p>
      </div>

      {!schedule.cohort.isPublished && (
        <div className="print-hidden mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm dark:bg-amber-950/40">
          <EyeOff className="size-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <p className="flex-1 font-semibold text-amber-900 dark:text-amber-200">
            Այս կուրսը դեռ հրապարակված չէ՝ տեսնում եք միայն Դուք։
          </p>
          {can(PERMISSIONS.PUBLISH) && (
            <Button variant="success" size="sm" icon={<Eye className="size-4" />} isLoading={isPublishing} onClick={publishCohort}>
              Հրապարակել
            </Button>
          )}
        </div>
      )}

      <p className="print-hidden mb-3 text-xs text-slate-500">
        Սեղմեք վանդակի վրա՝ դաս ավելացնելու կամ խմբագրելու համար։ Փոփոխությունները պահպանվում են անմիջապես։
      </p>

      <ScheduleBoard
        cohort={schedule.cohort}
        facultyName={schedule.faculty.name}
        facultyShortName={schedule.faculty.shortName}
        deanName={schedule.faculty.dean}
        deanSignature={schedule.faculty.deanSignature}
        lessons={lessonMap}
        title={`${schedule.faculty.name} — ${schedule.cohort.name}`}
        defaultView="official"
        isEditable
        onViewChange={setActiveView}
        onCellClick={(key, lesson) => setEditTarget({ key, lesson })}
        onSlotClick={canEditSlotLabels ? (day, slot, daySlots) => setSlotLabelTarget({ day, slot, daySlots }) : undefined}
      />

      <SlotLabelModal
        cohort={schedule.cohort}
        target={slotLabelTarget}
        onClose={() => setSlotLabelTarget(null)}
        onSaved={applyCohort}
      />

      <LessonEditorModal
        cohort={schedule.cohort}
        catalog={catalog ?? EMPTY_CATALOG}
        planSubjects={planSubjects}
        lessons={schedule.lessons}
        target={editTarget}
        onClose={() => setEditTarget(null)}
        onChanged={handleLessonChanged}
        onAddRoom={
          can(PERMISSIONS.ADD_ROOMS)
            ? async (room) => setCatalog(await catalogRequests.add(schedule.faculty.id, { type: 'room', name: room }))
            : undefined
        }
      />

      <CohortSettingsModal
        isOpen={isSettingsOpen}
        cohort={schedule.cohort}
        lessons={schedule.lessons}
        onClose={() => setIsSettingsOpen(false)}
        onSaved={(cohort) => {
          applyCohort(cohort)
          history.clear()
          void reload()
          void reloadFaculty()
        }}
        onCleared={() => {
          history.clear()
          void reload()
        }}
        onDeleted={() => navigate(APP_ROUTES.admin.dashboard, { replace: true })}
      />
    </>
  )
}
