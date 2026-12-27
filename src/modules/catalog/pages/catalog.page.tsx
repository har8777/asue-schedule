import { BookOpen, DoorOpen, Download, FileSpreadsheet, Plus, Share2, Trash2, UserRound } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { useForm } from 'react-hook-form'
import { PERMISSIONS, USER_ROLES } from '../../auth/auth.constants'
import { useAuth } from '../../auth/auth.context'
import { Button } from '../../common/components/button.component'
import { useConfirm } from '../../common/components/confirm.context'
import { DangerConfirmModal } from '../../common/components/danger-confirm-modal.component'
import { EmptyState, ErrorState, PageLoader } from '../../common/components/feedback.component'
import { SegmentedControl, SelectInput, TextInput } from '../../common/components/form-controls.component'
import { Card, PageHeader } from '../../common/components/page-header.component'
import { useToast } from '../../common/components/toast.context'
import { useAsyncData } from '../../common/hooks/use-async-data'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { cn } from '../../common/utils/classnames'
import { getErrorMessage } from '../../common/http/http-error'
import { compareArmenian } from '../../common/utils/format'
import { useFaculties } from '../../faculties/hooks/use-faculties'
import { GrantRoomModal } from '../components/grant-room-modal.component'
import { PlanSubjectsEditor } from '../../curriculum/components/plan-subjects-editor.component'
import { curriculumRequests } from '../../curriculum/curriculum.requests'
import { semesterName, type PlanSemester } from '../../curriculum/curriculum.constants'
import { useSettings } from '../../settings/settings.context'
import { useCohortPlan } from '../../curriculum/hooks/use-cohort-plan'
import { DownloadAllSchedulesButton } from '../../schedule/components/download-all-schedules-button.component'
import { sortCohorts } from '../../schedule/schedule.utils'
import { catalogRequests } from '../catalog.requests'
import { CATALOG_TYPE_LABELS, CATALOG_TYPE_SINGULAR, EMPTY_CATALOG, isRoomActive, type CatalogItem, type CatalogType } from '../catalog.types'
import {
  downloadCatalogItemsTemplate,
  parseCatalogItemsWorkbook,
  type ParsedCatalogFile,
} from '../services/catalog-excel.service'
import { CatalogImportReview, type CatalogImportSelection } from '../components/catalog-import-review.component'
import { PlanStatusOverview } from '../../curriculum/components/plan-status-overview.component'

/** «Պլանների վիճակ» ներդիրը տեղեկատուի տեսակ չէ՝ առանձին տեսք է։ */
const PLAN_STATUS_VIEW = 'planStatus' as const

interface AddItemForm {
  name: string
  floor: string
}

const TYPE_ICONS = { subject: BookOpen, lecturer: UserRound, room: DoorOpen }
const LIST_KEY: Record<CatalogType, 'subjects' | 'lecturers' | 'rooms'> = { subject: 'subjects', lecturer: 'lecturers', room: 'rooms' }

/** Ֆակուլտետի տեղեկատու՝ առաջարկների համար դաս լրացնելիս։ Նոր անունները ավելանում են նաև ավտոմատ։ */
export const CatalogPage = () => {
  useDocumentTitle('Տեղեկատու')
  const { user, hasFullScope, can, canEditFaculty } = useAuth()
  const { settings } = useSettings()
  const toast = useToast()
  const confirm = useConfirm()
  const faculties = useFaculties()
  // Տրամադրվող լսարանը (գլխավոր ադմինի համար)
  const [grantRoom, setGrantRoom] = useState<CatalogItem | null>(null)
  const [selectedFacultyId, setSelectedFacultyId] = useState(user?.facultyId ?? '')
  const facultyId = hasFullScope ? selectedFacultyId || faculties.data?.[0]?.id || '' : (user?.facultyId ?? '')
  const [cohortId, setCohortId] = useState('')
  // Չորրորդ ներդիրը տեղեկատուի տեսակ չէ՝ պլանների վիճակի ամփոփումն է
  const [view, setView] = useState<CatalogType | typeof PLAN_STATUS_VIEW>('subject')
  const isStatusView = view === PLAN_STATUS_VIEW
  const type: CatalogType = isStatusView ? 'subject' : view
  const [filter, setFilter] = useState('')
  const [isImporting, setIsImporting] = useState(false)
  // Excel-ից կարդացածը սպասում է հաստատման՝ ոչինչ չի գրվում, մինչև «Հաստատել» չսեղմվի
  const [staged, setStaged] = useState<ParsedCatalogFile | null>(null)
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const catalog = useAsyncData(() => (facultyId ? catalogRequests.getForFaculty(facultyId) : Promise.resolve(EMPTY_CATALOG)), [facultyId])
  const { register, handleSubmit, reset, formState } = useForm<AddItemForm>({ defaultValues: { name: '', floor: '' } })

  // Ֆակուլտետ + կուրս. կուրս ընտրելիս ցուցադրվում են տվյալ կուրսի դասընթացները ժամաքանակով
  const cohorts = useMemo(() => sortCohorts(faculties.data?.find((item) => item.id === facultyId)?.cohorts ?? []), [faculties.data, facultyId])
  const cohort = cohorts.find((item) => item.id === cohortId) ?? null
  const plan = useCohortPlan(cohort?.id ?? '')
  const planContent = hasFullScope ? (plan.data?.draft ?? null) : (plan.data?.published ?? null)
  const isPlanView = !isStatusView && Boolean(cohort) && type === 'subject'

  useEffect(() => {
    if (cohortId && !cohorts.some((item) => item.id === cohortId)) setCohortId('')
  }, [cohorts, cohortId])

  const onAddPlanSubject = async (subject: string, hours: number, semester: PlanSemester) => {
    if (!cohort) return
    try {
      plan.setData(await curriculumRequests.setSubject(cohort.id, { subject, hours, semester }))
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  /** Ավելացման ձևից. ընտրովի խմբում կրկնվող անունը համարակալվում է «(N-րդ հոսք)»-ով։ */
  const onCreatePlanSubject = async (subject: string, hours: number, semester: PlanSemester) => {
    if (!cohort) return
    try {
      plan.setData(await curriculumRequests.addSubject(cohort.id, { subject, hours, semester }))
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const onRenamePlanSubject = async (subject: string, semester: PlanSemester, name: string) => {
    if (!cohort) return
    try {
      plan.setData(await curriculumRequests.renameSubject(cohort.id, subject, semester, name))
      toast.success('Անունը փոխվեց')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const onRemovePlanSubject = async (subject: string, semester: PlanSemester) => {
    if (!cohort) return
    const isConfirmed = await confirm({
      title: `Հեռացնե՞լ «${subject}»-ը ${semesterName(semester)}ի պլանից`,
      message: 'Արդեն լրացված դասերը չեն ջնջվի, բայց առարկան այլևս ժամաքանակի սահմանափակում չի ունենա։',
      confirmText: 'Հեռացնել',
      isDanger: true,
    })
    if (!isConfirmed) return
    try {
      plan.setData(await curriculumRequests.removeSubject(cohort.id, subject, semester))
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const items = useMemo(() => {
    const list: CatalogItem[] = catalog.data?.[LIST_KEY[type]] ?? []
    const needle = filter.trim().toLowerCase()
    return list.filter((item) => !needle || item.name.toLowerCase().includes(needle)).sort((a, b) => compareArmenian(a.floor + a.name, b.floor + b.name))
  }, [catalog.data, type, filter])

  const onAdd = async ({ name, floor }: AddItemForm) => {
    try {
      const updated = await catalogRequests.add(facultyId, { type, name: name.trim(), floor: floor.trim() || undefined })
      catalog.setData(updated)
      reset({ name: '', floor })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  /** Նշանը հանելիս լսարանը մնում է ցուցակում, բայց դաս լրացնելիս չի առաջարկվում։ */
  const onToggleRoom = async (item: CatalogItem): Promise<void> => {
    try {
      catalog.setData(await catalogRequests.setRoomActive(item.id, !isRoomActive(item)))
      toast.success(
        isRoomActive(item) ? `«${item.name}» լսարանն այլևս չի առաջարկվի դասերի համար` : `«${item.name}» լսարանը հասանելի է դասերի համար`,
      )
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  /** «Նշել բոլորը»՝ միայն ցուցակում երևացող սեփական լսարանները (զտիչի հետ միասին)։ */
  const onToggleAllRooms = async (isActive: boolean): Promise<void> => {
    const ids = ownItems.filter((item) => isRoomActive(item) !== isActive).map((item) => item.id)
    if (ids.length === 0) return
    try {
      catalog.setData(await catalogRequests.setRoomsActive(facultyId, ids, isActive))
      toast.success(isActive ? `Նշվեց ${ids.length} լսարան` : `Նշանը հանվեց ${ids.length} լսարանից`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  /** Հետ է վերցնում տրամադրված լսարանը այս ֆակուլտետից։ */
  const onRevokeRoom = async (item: CatalogItem): Promise<void> => {
    try {
      await catalogRequests.revokeRoom(item.id, facultyId)
      toast.success(`«${item.name}» լսարանը հետ վերցվեց`)
      await catalog.reload()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const onRemove = async (item: CatalogItem) => {
    const isConfirmed = await confirm({
      title: `Հեռացնե՞լ «${item.name}»-ը`,
      message: 'Տարրը կհեռացվի միայն առաջարկների ցուցակից։ Արդեն լրացված դասերը չեն փոխվի։',
      confirmText: 'Հեռացնել',
      isDanger: true,
    })
    if (!isConfirmed) return
    try {
      await catalogRequests.remove(item.id)
      void catalog.reload()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  /**
   * Ջնջում է ճիշտ այն, ինչ ցուցակում երևում է — զտիչի հետ միասին։ Պլանի տեսքում
   * ջնջվում են կուրսի դասընթացները (սևագրում), այլապես՝ ֆակուլտետի տեղեկատուի տարրերը։
   */
  const onBulkDelete = async () => {
    try {
      if (isPlanView && cohort) {
        plan.setData(await curriculumRequests.updateDraft(cohort.id, { subjects: [] }))
        toast.success(`Ջնջվեց ${planContent?.subjects.length ?? 0} դասընթաց։ Փոփոխությունը սևագրում է՝ սեղմեք «Հաստատել»։`)
      } else {
        const result = await catalogRequests.removeMany(ownItems.map((item) => item.id), facultyId)
        catalog.setData(result.catalog)
        toast.success(`Ջնջվեց ${result.removed} տարր`)
      }
      setIsBulkDeleteOpen(false)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  /** Ֆայլը միայն կարդացվում է. տողերը ցուցադրվում են հաստատման էջում։ */
  const onPickImportFile = async (file: File) => {
    setIsImporting(true)
    try {
      const sheet = await parseCatalogItemsWorkbook(file, type)
      if (sheet.rows.length === 0) {
        toast.error('Ֆայլում ներմուծելու տողեր չգտնվեցին')
        return
      }
      setStaged(sheet)
    } catch (error) {
      // Վերլուծիչի սխալը հստակ ասում է, թե ո՞ր սյունակն է փնտրվել. ցույց ենք
      // տալիս հենց այն, ոչ թե ընդհանուր «կարդալ չհաջողվեց»-ը
      toast.error(error instanceof Error ? error.message : getErrorMessage(error, 'Excel ֆայլը կարդալ չհաջողվեց'))
    } finally {
      setIsImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  /** Գրվում են **միայն նշված** տողերը։ */
  const onConfirmImport = async (
    rows: CatalogImportSelection[],
    options: { mode: 'merge' | 'replace'; scope: 'faculty' | 'all' },
  ) => {
    if (!facultyId) return
    setIsImporting(true)
    try {
      const result = await catalogRequests.importForFaculty(facultyId, { type, rows, ...options })
      catalog.setData(result.catalog)
      const where = options.scope === 'all' ? ' բոլոր ֆակուլտետներում' : ''
      toast.success(
        options.mode === 'replace'
          ? `Ցուցակը փոխարինվեց${where}՝ ${result.added} ${CATALOG_TYPE_SINGULAR[type]}`
          : `Ավելացվեց ${result.added} ${CATALOG_TYPE_SINGULAR[type]}${where}${result.skipped > 0 ? `, բաց թողնվեց ${result.skipped}` : ''}`,
      )
      setStaged(null)
    } catch (error) {
      toast.error(getErrorMessage(error, 'Ներմուծումը ձախողվեց'))
    } finally {
      setIsImporting(false)
    }
  }

  const facultyName = faculties.data?.find((item) => item.id === facultyId)?.name ?? ''
  // Ֆակուլտետի ադմինը տեղեկատուն միայն դիտում է (սերվերն էլ է մերժում)
  const canEditCatalog = canEditFaculty(facultyId) && user?.role !== USER_ROLES.ADMIN
  const planSubjectCount = planContent?.subjects.length ?? 0
  // Տրամադրված լսարանը ուրիշ ֆակուլտետինն է՝ խմբային ջնջումը չի վերաբերում
  const ownItems = useMemo(() => items.filter((item) => !item.grantedFrom), [items])
  const bulkCount = isPlanView ? planSubjectCount : ownItems.length
  const isFiltered = !isPlanView && filter.trim().length > 0
  const activeRoomCount = ownItems.filter(isRoomActive).length
  const areAllRoomsActive = ownItems.length > 0 && activeRoomCount === ownItems.length
  const canBulkDelete = (isPlanView ? can(PERMISSIONS.EDIT_PLAN) : canEditCatalog) && bulkCount > 0

  const Icon = TYPE_ICONS[type]

  return (
    <>
      <PageHeader
        title="Տեղեկատու"
        description="Առարկաներ, դասախոսներ և լսարաններ, որոնք առաջարկվում են դաս լրացնելիս"
        actions={
          <>
            {/* «Դասացուցակ» էջից տեղափոխված. բոլոր խմբագրելի ֆակուլտետները՝ մեկ ֆայլով */}
            <DownloadAllSchedulesButton faculties={faculties.data?.filter((faculty) => canEditFaculty(faculty.id)) ?? []} />
            {!isPlanView &&
          !isStatusView &&
          !staged &&
          canEditCatalog && (
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={<Download className="size-4" />}
                onClick={() => void downloadCatalogItemsTemplate(type)}
              >
                Excel ձևանմուշ
              </Button>
              <Button
                variant="secondary"
                size="sm"
                isLoading={isImporting}
                icon={<FileSpreadsheet className="size-4" />}
                onClick={() => fileInputRef.current?.click()}
              >
                Ներմուծել {CATALOG_TYPE_LABELS[type].toLocaleLowerCase('hy')}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={(event) => event.target.files?.[0] && void onPickImportFile(event.target.files[0])}
              />
            </>
          )}
          </>
        }
      />

      <Card className="mb-4 flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {hasFullScope ? (
            <SelectInput value={facultyId} onChange={(event) => setSelectedFacultyId(event.target.value)} className="sm:w-72" aria-label="Ֆակուլտետ">
              {faculties.data?.map((faculty) => (
                <option key={faculty.id} value={faculty.id}>
                  {faculty.name}
                </option>
              ))}
            </SelectInput>
          ) : (
            <p className="text-sm font-semibold">{faculties.data?.find((faculty) => faculty.id === facultyId)?.name}</p>
          )}
          <SelectInput value={cohortId} onChange={(event) => setCohortId(event.target.value)} className="sm:w-60" aria-label="Կուրս">
            <option value="">Բոլոր կուրսերը</option>
            {cohorts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </SelectInput>
          <SegmentedControl<CatalogType | typeof PLAN_STATUS_VIEW>
            value={view}
            onChange={setView}
            className="sm:ml-auto"
            options={[
              ...(Object.keys(CATALOG_TYPE_LABELS) as CatalogType[]).map((key) => ({
                value: key as CatalogType | typeof PLAN_STATUS_VIEW,
                label: `${CATALOG_TYPE_LABELS[key]} (${catalog.data?.[LIST_KEY[key]].length ?? 0})`,
              })),
              { value: PLAN_STATUS_VIEW, label: 'Պլանների վիճակ' },
            ]}
          />
        </div>

        {isPlanView && (
          <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-800 dark:bg-brand-900/40 dark:text-brand-100">
            {cohort?.name}՝ ուսումնական պլանի դասընթացները ժամաքանակով։{' '}
            <Link to={APP_ROUTES.admin.curriculum} className="underline">
              Օրեր և ժամեր
            </Link>
          </p>
        )}

        {!isPlanView && !isStatusView && !staged && canEditCatalog && (
          <form onSubmit={handleSubmit(onAdd)} className="flex flex-col gap-2 sm:flex-row" noValidate>
            <TextInput
              placeholder={`Նոր ${CATALOG_TYPE_SINGULAR[type].toLowerCase()}`}
              hasError={Boolean(formState.errors.name)}
              {...register('name', { required: true, maxLength: 200 })}
            />
            {type === 'room' && <TextInput placeholder="Հարկ (օր.՝ 3-րդ հարկ)" className="sm:w-48" {...register('floor')} />}
            <Button type="submit" icon={<Plus className="size-4" />} isLoading={formState.isSubmitting}>
              Ավելացնել
            </Button>
          </form>
        )}
      </Card>

      {isStatusView ? (
        <PlanStatusOverview initialFacultyId={facultyId} />
      ) : isPlanView ? (
        <>
          {plan.isLoading && !plan.data && <PageLoader />}
          {plan.error && <ErrorState message={plan.error} onRetry={plan.reload} />}
          {plan.data && cohort && (
            <>
              {hasFullScope && plan.data.hasPendingChanges && (
                <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  Կան չհաստատված փոփոխություններ։ Դրանք կերևան մյուսների մոտ միայն «Ուսումնական պլան» էջից հաստատելուց հետո։
                </p>
              )}
              {!hasFullScope && !plan.data.published && (
                <p className="mb-3 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  Այս կուրսի ուսումնական պլանը դեռ հաստատված չէ։
                </p>
              )}
              {canBulkDelete && (
                <div className="mb-3 flex justify-end">
                  <Button
                    variant="danger"
                    size="sm"
                    icon={<Trash2 className="size-4" />}
                    onClick={() => setIsBulkDeleteOpen(true)}
                  >
                    Ջնջել բոլոր դասընթացները ({bulkCount})
                  </Button>
                </div>
              )}
              <PlanSubjectsEditor
                subjects={planContent?.subjects ?? []}
                usage={plan.data.usage}
                streams={cohort.settings.streams}
                canEdit={can(PERMISSIONS.EDIT_PLAN)}
                suggestions={catalog.data?.subjects.map((item) => item.name) ?? []}
                activeSemester={settings.activeSemester}
                onAdd={onAddPlanSubject}
                onCreate={onCreatePlanSubject}
                onRename={onRenamePlanSubject}
                onRemove={onRemovePlanSubject}
              />
            </>
          )}
        </>
      ) : (
        <>
      {staged ? (
        <CatalogImportReview
          type={type}
          facultyName={facultyName}
          sheet={staged}
          existingNames={(catalog.data?.[LIST_KEY[type]] ?? []).map((item) => item.name)}
          isBusy={isImporting}
          onCancel={() => setStaged(null)}
          canImportAll={can(PERMISSIONS.MANAGE_CATALOG)}
          onConfirm={(rows, options) => void onConfirmImport(rows, options)}
        />
      ) : (
        <>
      {type === 'lecturer' && (
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          Դասախոսների ցանկը ընդհանուր է բոլոր ֆակուլտետների համար — մեկ անգամ ներմուծելուց հետո երևում է ամենուր։
        </p>
      )}

      {type === 'room' && (
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          Նշված (✓) լսարաններն առաջարկվում են դաս լրացնելիս և երևում են «Ազատ լսարաններ»-ում։ Չնշվածը մնում է այստեղ, բայց
          մյուս տեղերում չի երևում։
        </p>
      )}

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <TextInput value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Զտել ցուցակը..." aria-label="Զտել" />
        {type === 'room' && canEditCatalog && ownItems.length > 0 && (
          <label className="flex shrink-0 cursor-pointer items-center gap-2 px-1 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4 shrink-0 cursor-pointer accent-brand-600"
              checked={areAllRoomsActive}
              ref={(element) => {
                if (element) element.indeterminate = activeRoomCount > 0 && !areAllRoomsActive
              }}
              onChange={() => void onToggleAllRooms(!areAllRoomsActive)}
            />
            Նշել բոլորը ({activeRoomCount}/{ownItems.length})
          </label>
        )}
        {canBulkDelete && (
          <Button
            variant="danger"
            size="sm"
            className="shrink-0"
            icon={<Trash2 className="size-4" />}
            onClick={() => setIsBulkDeleteOpen(true)}
          >
            {isFiltered ? `Ջնջել ցուցակը (${bulkCount})` : `Ջնջել բոլորը (${bulkCount})`}
          </Button>
        )}
      </div>

      {catalog.isLoading && !catalog.data && <PageLoader />}
      {catalog.error && <ErrorState message={catalog.error} onRetry={catalog.reload} />}
      {catalog.data && items.length === 0 && <EmptyState icon={<Icon className="size-10" />} title="Ցուցակը դատարկ է" />}

      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-900">
            {type === 'room' && canEditCatalog && !item.grantedFrom ? (
              <input
                type="checkbox"
                className="size-4 shrink-0 cursor-pointer accent-brand-600"
                checked={isRoomActive(item)}
                onChange={() => void onToggleRoom(item)}
                aria-label={`${item.name}՝ օգտագործել դասերի համար`}
                title={isRoomActive(item) ? 'Օգտագործվում է դասերի համար' : 'Չի օգտագործվում դասերի համար'}
              />
            ) : (
              <Icon className="size-4 shrink-0 text-slate-400" />
            )}
            <span className={cn('min-w-0 flex-1 truncate font-medium', type === 'room' && !isRoomActive(item) && 'text-slate-400 dark:text-slate-500')}>
              {item.name}
            </span>
            {type === 'room' && !isRoomActive(item) && <span className="shrink-0 text-xs text-slate-400">չի երևում</span>}
            {item.grantedFrom && (
              <span className="shrink-0 rounded-md bg-sky-100 px-1.5 py-0.5 text-[11px] font-bold text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
                {item.grantedFrom}
              </span>
            )}
            {item.floor && !item.grantedFrom && <span className="text-xs text-slate-400">{item.floor}</span>}
            {/* Լսարանը տրամադրվում է ուրիշ ֆակուլտետին՝ «Լսարանների տրամադրում» թույլտվությամբ */}
            {type === 'room' && can(PERMISSIONS.GRANT_ROOMS) && !item.grantedFrom && (
              <button
                type="button"
                onClick={() => setGrantRoom(item)}
                className="shrink-0 cursor-pointer rounded p-1 text-slate-300 hover:text-sky-600"
                aria-label={`Տրամադրել ${item.name} ուրիշ ֆակուլտետի`}
                title="Տրամադրել ուրիշ ֆակուլտետի"
              >
                <Share2 className="size-4" />
              </button>
            )}
            {type === 'room' && can(PERMISSIONS.GRANT_ROOMS) && item.grantedFrom && (
              <button
                type="button"
                onClick={() => void onRevokeRoom(item)}
                className="shrink-0 cursor-pointer rounded p-1 text-slate-300 hover:text-red-600"
                aria-label={`Հետ վերցնել ${item.name}`}
                title="Հետ վերցնել տրամադրումը"
              >
                <Trash2 className="size-4" />
              </button>
            )}
            {canEditCatalog && !item.grantedFrom && (
              <button type="button" onClick={() => onRemove(item)} className="cursor-pointer rounded p-1 text-slate-300 hover:text-red-600" aria-label={`Հեռացնել ${item.name}`}>
                <Trash2 className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>

      <GrantRoomModal
        room={grantRoom}
        faculties={(faculties.data ?? []).filter((item) => item.id !== facultyId)}
        ownerShortName={faculties.data?.find((item) => item.id === facultyId)?.shortName ?? ''}
        onClose={() => setGrantRoom(null)}
        onGranted={() => {
          setGrantRoom(null)
          void catalog.reload()
        }}
      />
        </>
      )}
        </>
      )}

      <DangerConfirmModal
        isOpen={isBulkDeleteOpen}
        onClose={() => setIsBulkDeleteOpen(false)}
        onConfirm={onBulkDelete}
        title={isPlanView ? 'Ջնջե՞լ բոլոր դասընթացները' : 'Ջնջե՞լ ցուցակը'}
        confirmText={`Ջնջել ${bulkCount}-ը`}
        message={
          isPlanView ? (
            <>
              Կջնջվի <b>{bulkCount} դասընթաց</b> «{cohort?.name}» կուրսի ուսումնական պլանից ({facultyName})։ Արդեն լրացված
              դասերը չեն ջնջվի, բայց առարկաները այլևս ժամաքանակի սահմանափակում չեն ունենա։ Փոփոխությունը մնում է
              սևագրում՝ մինչև «Հաստատել» սեղմելը։
            </>
          ) : (
            <>
              Կջնջվի <b>{bulkCount} {CATALOG_TYPE_SINGULAR[type].toLowerCase()}</b> «{facultyName}»-ի տեղեկատուից
              {isFiltered ? <> (միայն «{filter.trim()}» զտիչին համապատասխանողները)</> : null}։ Արդեն լրացված դասերը չեն
              փոխվի — ջնջվում է միայն առաջարկների ցուցակը։ Գործողությունը անվերադարձ է։
            </>
          )
        }
      />
    </>
  )
}
