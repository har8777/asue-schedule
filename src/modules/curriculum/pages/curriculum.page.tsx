import { CalendarClock, CheckCircle2, ClipboardList, FileSpreadsheet, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PERMISSIONS } from '../../auth/auth.constants'
import { useAuth } from '../../auth/auth.context'
import { Button } from '../../common/components/button.component'
import { useConfirm } from '../../common/components/confirm.context'
import { ErrorState, PageLoader } from '../../common/components/feedback.component'
import { SegmentedControl, SelectInput } from '../../common/components/form-controls.component'
import { Card, PageHeader } from '../../common/components/page-header.component'
import { useToast } from '../../common/components/toast.context'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { getErrorMessage } from '../../common/http/http-error'
import { catalogRequests } from '../../catalog/catalog.requests'
import { useAsyncData } from '../../common/hooks/use-async-data'
import { useFaculties } from '../../faculties/hooks/use-faculties'
import { sortCohorts } from '../../schedule/schedule.utils'
import { cohortKey, PlanImportModal } from '../components/plan-import-modal.component'
import { PlanScheduleGrid } from '../components/plan-schedule-grid.component'
import { PlanSubjectsEditor } from '../components/plan-subjects-editor.component'
import { useSettings } from '../../settings/settings.context'
import { curriculumRequests } from '../curriculum.requests'
import { semesterName, type PlanSemester } from '../curriculum.constants'
import type { PlanContent } from '../curriculum.types'
import { useCohortPlan } from '../hooks/use-cohort-plan'
import { PlanStatusOverview } from '../components/plan-status-overview.component'
import { PlanExportMenu } from '../components/plan-export-menu.component'
import { PlanPrintable } from '../components/plan-printable.component'
import type { PlanExportOptions } from '../services/plan-export.service'

/** Կուրսի ընտրիչի «Բոլորը» արժեքը՝ բոլոր պլանները մեկ հայացքով տեսնելու համար։ */
const ALL_COHORTS = '__all__'

type PlanTab = 'subjects' | 'grid'

/**
 * Ուսումնական պլան. գլխավոր ադմինը սահմանում է կուրսի առարկաները ժամաքանակով,
 * շաբաթվա օրերը և ժամերը։ Փոփոխությունները մնում են սևագիր՝ մինչև հաստատումը,
 * և մինչ այդ չեն երևում ոչ ֆակուլտետների ադմինների, ոչ էլ ուսանողների մոտ։
 */
export const CurriculumPage = () => {
  useDocumentTitle('Ուսումնական պլան')
  const { user, hasFullScope, can } = useAuth()
  const { settings } = useSettings()
  const toast = useToast()
  const confirm = useConfirm()
  const faculties = useFaculties()
  // «Պլանների վիճակ» ցուցակից գալիս են ?cohortId=... հղումով
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedFacultyId, setSelectedFacultyId] = useState(user?.facultyId ?? '')
  const [cohortId, setCohortId] = useState(searchParams.get('cohortId') ?? '')
  const [tab, setTab] = useState<PlanTab>('subjects')
  const [isSaving, setIsSaving] = useState(false)
  const [isImportOpen, setIsImportOpen] = useState(false)

  const facultyId = hasFullScope ? selectedFacultyId || faculties.data?.[0]?.id || '' : (user?.facultyId ?? '')
  const faculty = faculties.data?.find((item) => item.id === facultyId)
  const cohorts = useMemo(() => sortCohorts(faculty?.cohorts ?? []), [faculty])
  // «Բոլոր կուրսերը»՝ դիտման տեսք. ցույց է տալիս բոլոր պլանների վիճակը
  const isAllCohorts = cohortId === ALL_COHORTS
  const cohort = isAllCohorts ? undefined : (cohorts.find((item) => item.id === cohortId) ?? cohorts[0])
  const plan = useCohortPlan(cohort?.id ?? '')
  const catalog = useAsyncData(
    () => (facultyId ? catalogRequests.getForFaculty(facultyId) : Promise.resolve(null)),
    [facultyId],
  )

  // Հղումով եկած կուրսի ֆակուլտետը ընտրվում է ինքնաշխատ
  useEffect(() => {
    const linked = searchParams.get('cohortId')
    if (!linked || !faculties.data) return
    const owner = faculties.data.find((item) => item.cohorts.some((entry) => entry.id === linked))
    if (owner) {
      setSelectedFacultyId(owner.id)
      setCohortId(linked)
    }
    searchParams.delete('cohortId')
    setSearchParams(searchParams, { replace: true })
  }, [faculties.data, searchParams, setSearchParams])

  useEffect(() => {
    const first = cohorts[0]
    if (cohortId === ALL_COHORTS) return
    if (first && !cohorts.some((item) => item.id === cohortId)) setCohortId(first.id)
  }, [cohorts, cohortId])

  // Ֆայլի կուրսերը նախապես ստուգելու համար՝ բոլոր ֆակուլտետների անուններն ու կուրսերը
  const knownCohortKeys = useMemo(() => {
    const keys = new Map<string, string>()
    for (const item of faculties.data ?? []) {
      for (const cohortItem of item.cohorts ?? []) {
        keys.set(cohortKey(item.name, cohortItem.name), cohortItem.id)
        if (item.shortName) keys.set(cohortKey(item.shortName, cohortItem.name), cohortItem.id)
      }
    }
    return keys
  }, [faculties.data])

  const content: PlanContent | null = hasFullScope ? (plan.data?.draft ?? null) : (plan.data?.published ?? null)
  const hasPending = Boolean(plan.data?.hasPendingChanges)
  // Խմբագրելը և **հաստատելը** առանձին թույլտվություններ են
  const canEdit = hasFullScope && can(PERMISSIONS.EDIT_PLAN) && Boolean(cohort)
  const canConfirm = hasFullScope && can(PERMISSIONS.CONFIRM_PLAN) && Boolean(cohort)

  /**
   * Արտահանվում է հենց այն, ինչ երևում է էկրանին՝ գլխավոր ադմինին սևագիրը,
   * մյուսներին՝ հաստատվածը։ «Բոլոր կուրսերը» տեսքում արտահանում չկա, քանի որ
   * կոնկրետ պլան ընտրված չէ։
   */
  const exportOptions: PlanExportOptions | null =
    faculty && cohort && content
      ? {
          facultyName: faculty.name,
          cohortName: cohort.name,
          universityName: settings.universityName,
          content,
          usage: plan.data?.usage ?? [],
          isPublished: !hasFullScope || !hasPending,
          defaultSlotTimes: settings.slotTimes,
        }
      : null

  const run = async (action: () => Promise<unknown>, successMessage?: string) => {
    setIsSaving(true)
    try {
      await action()
      await plan.reload()
      if (successMessage) toast.success(successMessage)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  const onAddSubject = async (subject: string, hours: number, semester: PlanSemester) => {
    if (!cohort) return
    await run(() => curriculumRequests.setSubject(cohort.id, { subject, hours, semester }))
  }

  /** Ավելացման ձևից. ընտրովի խմբում կրկնվող անունը համարակալվում է «(N-րդ հոսք)»-ով։ */
  const onCreateSubject = async (subject: string, hours: number, semester: PlanSemester) => {
    if (!cohort) return
    await run(() => curriculumRequests.addSubject(cohort.id, { subject, hours, semester }))
  }

  const onRenameSubject = async (subject: string, semester: PlanSemester, name: string) => {
    if (!cohort) return
    await run(() => curriculumRequests.renameSubject(cohort.id, subject, semester, name), 'Անունը փոխվեց')
  }

  const onRemoveSubject = async (subject: string, semester: PlanSemester) => {
    if (!cohort) return
    const isConfirmed = await confirm({
      title: `Հեռացնե՞լ «${subject}»-ը ${semesterName(semester)}ի պլանից`,
      message: 'Արդեն լրացված դասերը չեն ջնջվի, բայց առարկան այլևս ժամաքանակի սահմանափակում չի ունենա։',
      confirmText: 'Հեռացնել',
      isDanger: true,
    })
    if (!isConfirmed) return
    await run(() => curriculumRequests.removeSubject(cohort.id, subject, semester))
  }

  const onChangeGrid = async (patch: Partial<PlanContent>) => {
    if (!cohort) return
    await run(() => curriculumRequests.updateDraft(cohort.id, patch))
  }

  const onPublish = async () => {
    if (!cohort) return
    const isConfirmed = await confirm({
      title: 'Հաստատե՞լ ուսումնական պլանը',
      message: `«${cohort.name}»-ի պլանը կդառնա տեսանելի ֆակուլտետի ադմինների և ուսանողների համար։ Աղյուսակից դուրս մնացած դասերը կջնջվեն։`,
      confirmText: 'Հաստատել',
    })
    if (!isConfirmed) return
    setIsSaving(true)
    try {
      // Պլանից հանված առարկաները քննագրաֆիկում տող ունե՞ն. որոշում է հաստատողը
      const impact = await curriculumRequests.publishPreview(cohort.id)
      const shouldRemoveExams =
        impact.rows > 0 &&
        (await confirm({
          title: 'Ջնջե՞լ նաև քննագրաֆիկից',
          message: `Պլանից հանված առարկաները քննագրաֆիկում ունեն ${impact.rows} տող՝ ${impact.subjects.join(', ')}։ Ջնջե՞լ այդ տողերը, թե՞ պահպանել։`,
          confirmText: 'Ջնջել քննագրաֆիկից',
          cancelText: 'Պահպանել',
          isDanger: true,
        }))
      const result = await curriculumRequests.publish(cohort.id, shouldRemoveExams ? 'delete' : 'keep')
      await plan.reload()
      await faculties.reload()
      // Այլ ձևաչափով գրված դասերը չեն ջնջվում — օգտատերը պետք է իմանա, որ դրանք տեղում են
      const lessonsKept = result.keptUnknownLessons > 0 ? ` ${result.keptUnknownLessons} այլ ձևաչափի դաս պահպանվեց։` : ''
      const examsAdded = result.createdExams > 0 ? ` Քննագրաֆիկում ավելացվեց ${result.createdExams} տող։` : ''
      const examsRemoved = result.removedExams > 0 ? ` Քննագրաֆիկից ջնջվեց ${result.removedExams} տող։` : ''
      const kept = `${lessonsKept}${examsAdded}${examsRemoved}`
      toast.success(
        result.removedLessons > 0
          ? `Պլանը հաստատվեց։ Աղյուսակից դուրս մնացած ${result.removedLessons} դաս ջնջվեց։${kept}`
          : `Պլանը հաստատվեց և այժմ տեսանելի է բոլորին։${kept}`,
      )
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  const onDiscard = async () => {
    if (!cohort) return
    const isConfirmed = await confirm({
      title: 'Չեղարկե՞լ չհաստատված փոփոխությունները',
      message: 'Սևագիրը կվերադառնա վերջին հաստատված տարբերակին։',
      confirmText: 'Չեղարկել փոփոխությունները',
      isDanger: true,
    })
    if (!isConfirmed) return
    await run(() => curriculumRequests.discard(cohort.id), 'Փոփոխությունները չեղարկվեցին')
  }

  return (
    <>
      <PageHeader
        title="Ուսումնական պլան"
        description="Կուրսի դասընթացները կիսամյակային ժամաքանակով, շաբաթվա օրերը և դասաժամերի ժամերը"
        actions={
          (canEdit || canConfirm || exportOptions) && (
            <>
              {exportOptions && <PlanExportMenu options={exportOptions} />}
              {canEdit && (
              <Button
                variant="ghost"
                size="sm"
                icon={<FileSpreadsheet className="size-4" />}
                onClick={() => setIsImportOpen(true)}
                disabled={isSaving}
              >
                Ներմուծել Excel
              </Button>
              )}
              {canConfirm && hasPending && plan.data?.published && (
                <Button variant="ghost" size="sm" icon={<Undo2 className="size-4" />} onClick={onDiscard} disabled={isSaving}>
                  Չեղարկել
                </Button>
              )}
              {canConfirm && (
                <Button
                  size="sm"
                  variant={hasPending ? 'success' : 'secondary'}
                  icon={<CheckCircle2 className="size-4" />}
                  onClick={onPublish}
                  disabled={isSaving || !hasPending}
                >
                  {hasPending ? 'Հաստատել' : 'Հաստատված է'}
                </Button>
              )}
            </>
          )
        }
      />

      <Card className="mb-4 flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {hasFullScope ? (
            <SelectInput
              value={facultyId}
              onChange={(event) => setSelectedFacultyId(event.target.value)}
              className="sm:w-72"
              aria-label="Ֆակուլտետ"
            >
              {faculties.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectInput>
          ) : (
            <p className="text-sm font-semibold">{faculty?.name}</p>
          )}
          <SelectInput
            value={isAllCohorts ? ALL_COHORTS : (cohort?.id ?? '')}
            onChange={(event) => setCohortId(event.target.value)}
            className="sm:w-64"
            aria-label="Կուրս"
          >
            {/* Բոլորը՝ միայն դիտելու համար. ամեն կուրսի պլանը ներմուծվում է առանձին */}
            <option value={ALL_COHORTS}>Բոլոր կուրսերը (դիտում)</option>
            {cohorts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </SelectInput>
          {hasFullScope && (
            <SegmentedControl<PlanTab>
              value={tab}
              onChange={setTab}
              className="sm:ml-auto"
              options={[
                { value: 'subjects', label: 'Դասընթացներ' },
                { value: 'grid', label: 'Օրեր և ժամեր' },
              ]}
            />
          )}
        </div>

        {hasFullScope && hasPending && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            Կան չհաստատված փոփոխություններ։ Մինչև «Հաստատել» սեղմելը դրանք չեն երևում ոչ ֆակուլտետի ադմինների, ոչ էլ ուսանողների
            մոտ։
          </p>
        )}
        {!hasFullScope && !plan.data?.published && !plan.isLoading && (
          <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Այս կուրսի ուսումնական պլանը դեռ հաստատված չէ։
          </p>
        )}
      </Card>

      {/* «Բոլոր կուրսերը»՝ դիտման տեսք բոլոր պլանների վիճակով */}
      {isAllCohorts && <PlanStatusOverview initialFacultyId={facultyId} />}

      {!isAllCohorts && plan.isLoading && !plan.data && <PageLoader />}
      {!isAllCohorts && plan.error && <ErrorState message={plan.error} onRetry={plan.reload} />}

      {!isAllCohorts && plan.data && cohort && (
        <Card className="p-4">
          {tab === 'subjects' || !hasFullScope ? (
            <PlanSubjectsEditor
              subjects={content?.subjects ?? []}
              usage={plan.data.usage}
              streams={cohort.settings.streams}
              canEdit={canEdit}
              suggestions={catalog.data?.subjects.map((item) => item.name) ?? []}
              activeSemester={settings.activeSemester}
              onAdd={onAddSubject}
              onCreate={onCreateSubject}
              onRename={onRenameSubject}
              onRemove={onRemoveSubject}
            />
          ) : (
            content && <PlanScheduleGrid content={content} canEdit={canEdit} onChange={onChangeGrid} />
          )}
        </Card>
      )}

      {exportOptions && (
        <PlanPrintable
          universityName={exportOptions.universityName}
          facultyName={exportOptions.facultyName}
          cohortName={exportOptions.cohortName}
          content={exportOptions.content}
          usage={exportOptions.usage}
          isPublished={exportOptions.isPublished}
          defaultSlotTimes={exportOptions.defaultSlotTimes}
        />
      )}

      {!isAllCohorts && plan.data && !cohort && (
        <Card className="flex items-center gap-3 p-5 text-sm text-slate-500 dark:text-slate-400">
          <ClipboardList className="size-5" />
          Այս ֆակուլտետում կուրսեր դեռ չկան։
        </Card>
      )}

      {canEdit && cohort && (
        <PlanImportModal
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          fallback={{ cohortId: cohort.id, label: `${faculty?.name ?? ''} — ${cohort.name}`.trim() }}
          templateDefaults={{
            facultyName: faculty?.name ?? '',
            cohortNames: cohorts.map((item) => item.name),
            subjects: catalog.data?.subjects.map((item) => item.name) ?? [],
          }}
          knownCohortKeys={knownCohortKeys}
          onImported={async () => {
            // Պլանի ներմուծումից հետո թարմանում է պլանը, տեղեկատուի ներմուծումից՝ նաև ցուցակները
            await Promise.all([plan.reload(), catalog.reload()])
          }}
        />
      )}

      {hasFullScope && plan.data?.publishedAt && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
          <CalendarClock className="size-3.5" />
          Վերջին հաստատումը՝ {new Date(plan.data.publishedAt).toLocaleString('hy-AM')}
        </p>
      )}
    </>
  )
}
