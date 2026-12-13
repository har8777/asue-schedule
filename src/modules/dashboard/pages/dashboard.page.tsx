import { Building2, DoorOpen, Eye, EyeOff, FileSpreadsheet, ListOrdered, Pencil, Plus, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { PERMISSIONS, ROLE_LABELS } from '../../auth/auth.constants'
import { useAuth } from '../../auth/auth.context'
import { Button } from '../../common/components/button.component'
import { ErrorState, PageLoader } from '../../common/components/feedback.component'
import { ComboboxInput } from '../../common/components/combobox-input.component'
import { FormField, SelectInput } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { Badge, Card, PageHeader } from '../../common/components/page-header.component'
import { useToast } from '../../common/components/toast.context'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { getErrorMessage } from '../../common/http/http-error'
import { cn } from '../../common/utils/classnames'
import type { FacultyWithCohorts } from '../../faculties/faculties.types'
import { facultiesRequests } from '../../faculties/faculties.requests'
import { useFaculties } from '../../faculties/hooks/use-faculties'
import { PublishBanner } from '../../faculties/components/publish-banner.component'
import { CohortOrderModal } from '../../schedule/components/cohort-order-modal.component'
import { scheduleRequests } from '../../schedule/schedule.requests'
import {
  downloadAllFacultiesExcel,
  downloadFacultyExcel,
  type BulkExcelResult,
} from '../../schedule/services/bulk-excel.service'
import { useSettings } from '../../settings/settings.context'
import { groupCohorts } from '../../faculties/faculties.utils'

const quickLinkClass =
  'flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm font-semibold shadow-sm transition-colors hover:border-brand-300 dark:border-slate-800 dark:bg-slate-900'

const NewCohortModal = ({
  faculty,
  suggestions,
  onClose,
  onCreated,
}: {
  faculty: FacultyWithCohorts | null
  /** Մյուս ֆակուլտետների կուրսերի անունները՝ որպես հուշում։ */
  suggestions: string[]
  onClose: () => void
  onCreated: () => void
}) => {
  const toast = useToast()
  const [divisionId, setDivisionId] = useState('')
  const { control, handleSubmit, reset, formState } = useForm<{ name: string }>({ defaultValues: { name: '' } })

  const onSubmit = async ({ name }: { name: string }) => {
    if (!faculty) return
    try {
      await scheduleRequests.createCohort(faculty.id, {
        name: name.trim(),
        kind: 'program',
        divisionId: divisionId || null,
      })
      toast.success('Կուրսը ավելացվեց որպես սևագիր՝ հրապարակեք այն ցուցակից։')
      reset()
      onCreated()
      onClose()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <Modal
      isOpen={faculty !== null}
      onClose={onClose}
      size="sm"
      title="Նոր կուրս կամ ծրագիր"
      description={faculty?.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Չեղարկել
          </Button>
          <Button type="submit" form="new-cohort-form" isLoading={formState.isSubmitting}>
            Ավելացնել
          </Button>
        </>
      }
    >
      <form id="new-cohort-form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <FormField label="Անվանում" error={formState.errors.name?.message} hint="Օր.՝ «Զբոսաշրջություն» կամ «6-րդ կուրս»">
          <Controller
            control={control}
            name="name"
            rules={{ required: 'Մուտքագրեք անվանումը', maxLength: { value: 80, message: 'Առավելագույնը 80 նիշ' } }}
            render={({ field }) => (
              <ComboboxInput
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={suggestions}
                hasError={Boolean(formState.errors.name)}
                placeholder="Օր.՝ 1-ին կուրս"
              />
            )}
          />
        </FormField>
        {(faculty?.divisions.length ?? 0) > 0 && (
          <FormField label="Որտեղ ավելացնել" hint="Կցված բաժինն ունի իր առանձին խումբը">
            <SelectInput value={divisionId} onChange={(event) => setDivisionId(event.target.value)}>
              <option value="">Ֆակուլտետի հիմնական ցանկում</option>
              {faculty?.divisions.map((division) => (
                <option key={division.id} value={division.id}>
                  {division.name}
                </option>
              ))}
            </SelectInput>
          </FormField>
        )}
      </form>
    </Modal>
  )
}

/** Ադմինի մեկնարկային էջը. իր ֆակուլտետի (կամ բոլոր ֆակուլտետների) կուրսերը՝ խմբագրման համար։ */
export const DashboardPage = () => {
  useDocumentTitle('Դասացուցակ')
  const { user, hasFullScope, can, canEditFaculty } = useAuth()
  const { data, error, isLoading, reload } = useFaculties()
  const { settings } = useSettings()
  const toast = useToast()
  const [newCohortFaculty, setNewCohortFaculty] = useState<FacultyWithCohorts | null>(null)
  // Դասացուցակի էջերի հերթականությունը. քննագրաֆիկինը դասավորվում է առանձին
  const [orderFaculty, setOrderFaculty] = useState<FacultyWithCohorts | null>(null)
  const [publishingId, setPublishingId] = useState('')
  const [exportingFacultyId, setExportingFacultyId] = useState('')
  const [isExportingAll, setIsExportingAll] = useState(false)
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null)
  const editable = data?.filter((faculty) => canEditFaculty(faculty.id)) ?? []
  // Անունները պետք են՝ ազդանշանի մեջ հստակ երևա, թե ո՞ր կուրսն է չհրապարակված
  const draftCohorts = editable.flatMap((faculty) =>
    faculty.isPublished
      ? faculty.cohorts
          .filter((cohort) => !cohort.isPublished)
          .map((cohort) => ({ id: cohort.id, name: cohort.name, parentName: faculty.name }))
      : [],
  )
  const draftFaculties = editable
    .filter((faculty) => !faculty.isPublished)
    .map((faculty) => ({ id: faculty.id, name: faculty.name }))

  /** Հրապարակում է կուրսը. դրանից հետո այն երևում է ուսանողներին։ */
  const publishCohort = async (cohortId: string) => {
    setPublishingId(cohortId)
    try {
      await scheduleRequests.setCohortPublished(cohortId, true)
      await reload()
      toast.success('Կուրսը հրապարակվեց և այժմ տեսանելի է բոլորին')
    } catch (publishError) {
      toast.error(getErrorMessage(publishError))
    } finally {
      setPublishingId('')
    }
  }

  const publishDivision = async (divisionId: string) => {
    setPublishingId(divisionId)
    try {
      await facultiesRequests.setDivisionPublished(divisionId, true)
      await reload()
      toast.success('Բաժինը հրապարակվեց իր կուրսերով')
    } catch (publishError) {
      toast.error(getErrorMessage(publishError))
    } finally {
      setPublishingId('')
    }
  }

  const publishFaculty = async (facultyId: string) => {
    setPublishingId(facultyId)
    try {
      await facultiesRequests.setPublished(facultyId, true)
      await reload()
      toast.success('Ֆակուլտետը հրապարակվեց իր կուրսերով')
    } catch (publishError) {
      toast.error(getErrorMessage(publishError))
    } finally {
      setPublishingId('')
    }
  }

  /** Ընդհանուր հաղորդագրություններ զանգվածային Excel արտահանման արդյունքի համար։ */
  const notifyBulkExcelResult = (result: BulkExcelResult, successPrefix: string) => {
    if (result.failed > 0) {
      const reason = result.firstError ? ` (${result.firstError})` : ''
      toast.error(`${result.failed} կուրսի դասացուցակը չհաջողվեց ներբեռնել${reason}։`)
    }
    if (result.sheets > 0) {
      toast.success(`${successPrefix} ${result.sheets} թերթ։`)
    } else if (result.failed === 0) {
      toast.info('Դասեր դեռ չկան՝ արտահանելու համար։')
    }
  }

  /** Մեկ ֆակուլտետի բոլոր կուրսերի դասացուցակները՝ մեկ Excel ֆայլով։ */
  const exportFacultyExcel = async (faculty: FacultyWithCohorts) => {
    setExportingFacultyId(faculty.id)
    try {
      const result = await downloadFacultyExcel(faculty.id, { settings })
      notifyBulkExcelResult(result, `«${faculty.name}» ֆակուլտետի դասացուցակները ներբեռնվեցին՝`)
    } catch (exportError) {
      toast.error(getErrorMessage(exportError, 'Excel ֆայլը ստեղծել չհաջողվեց։'))
    } finally {
      setExportingFacultyId('')
    }
  }

  /** Վահանակում երևացող բոլոր ֆակուլտետների դասացուցակները՝ մեկ Excel ֆայլով։ */
  const exportAllFacultiesExcel = async () => {
    setIsExportingAll(true)
    setExportProgress(null)
    try {
      const result = await downloadAllFacultiesExcel(editable, {
        settings,
        onProgress: (done, total) => setExportProgress({ done, total }),
      })
      notifyBulkExcelResult(result, 'Ամբողջ դասացուցակը ներբեռնվեց՝')
    } catch (exportError) {
      toast.error(getErrorMessage(exportError, 'Excel ֆայլը ստեղծել չհաջողվեց։'))
    } finally {
      setIsExportingAll(false)
      setExportProgress(null)
    }
  }

  return (
    <>
      <PageHeader
        title={`Բարի գալուստ, ${user?.displayName ?? ''}`}
        description={user ? <Badge className="mt-1">{ROLE_LABELS[user.role]}</Badge> : null}
        actions={
          <Button
            variant="secondary"
            // Նեղ հեռախոսում երկար անվանումը տեղափոխվում է հաջորդ տող
            className="max-sm:h-auto max-sm:min-h-10 max-sm:shrink max-sm:py-2 max-sm:text-left max-sm:whitespace-normal"
            icon={<FileSpreadsheet className="size-4 shrink-0" />}
            isLoading={isExportingAll}
            disabled={editable.length === 0 || exportingFacultyId !== ''}
            onClick={exportAllFacultiesExcel}
            title={editable.length === 0 ? 'Արտահանելու ֆակուլտետներ չկան' : undefined}
          >
            {isExportingAll
              ? exportProgress && exportProgress.total > 0
                ? `Ներբեռնվում է… (${exportProgress.done}/${exportProgress.total})`
                : 'Ներբեռնվում է…'
              : 'Ներբեռնել ամբողջ դասացուցակը (Excel)'}
          </Button>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        <Link to={APP_ROUTES.admin.conflicts} className={quickLinkClass}>
          <span className="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
            <TriangleAlert className="size-5" />
          </span>
          Ստուգել խաչվող դասերը
        </Link>
        <Link to={APP_ROUTES.admin.freeRooms} className={quickLinkClass}>
          <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
            <DoorOpen className="size-5" />
          </span>
          Գտնել ազատ լսարան
        </Link>
      </div>

      {can(PERMISSIONS.PUBLISH) && <PublishBanner faculties={draftFaculties} cohorts={draftCohorts} />}

      <h2 className="mb-3 text-lg font-bold">{hasFullScope ? 'Բոլոր ֆակուլտետները' : 'Իմ ֆակուլտետը'}</h2>
      {isLoading && !data && <PageLoader />}
      {error && <ErrorState message={error} onRetry={reload} />}

      {/* grid-cols-1՝ նեղ էկրանում քարտը չի լայնանում իր պարունակության չափով */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {editable.map((faculty) => (
          <Card key={faculty.id} className="p-4">
            {/* Հեռախոսում կոճակները անցնում են անվան տակ՝ քարտից դուրս չգալով */}
            <div className="mb-3 flex flex-wrap items-start gap-3">
              <Building2 className="mt-0.5 size-5 shrink-0 text-brand-600" />
              <div className="min-w-36 flex-1">
                <h3 className="leading-snug font-bold">{faculty.name}</h3>
                {!faculty.isPublished && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    <EyeOff className="size-3" />
                    Սևագիր՝ տեսնում եք միայն Դուք
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-start gap-3">
              {can(PERMISSIONS.PUBLISH) && !faculty.isPublished && (
                <Button
                  variant="success"
                  size="sm"
                  icon={<Eye className="size-4" />}
                  isLoading={publishingId === faculty.id}
                  onClick={() => publishFaculty(faculty.id)}
                >
                  Հրապարակել
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                icon={<FileSpreadsheet className="size-4" />}
                isLoading={exportingFacultyId === faculty.id}
                disabled={isExportingAll || (exportingFacultyId !== '' && exportingFacultyId !== faculty.id)}
                onClick={() => exportFacultyExcel(faculty)}
                title="Ներբեռնել ֆակուլտետի դասացուցակները"
              >
                Excel
              </Button>
              {can(PERMISSIONS.MANAGE_FACULTIES) && faculty.cohorts.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<ListOrdered className="size-4" />}
                  onClick={() => setOrderFaculty(faculty)}
                  title="Փոխել դասացուցակի էջերի հերթականությունը"
                  aria-label="Փոխել դասացուցակի էջերի հերթականությունը"
                >
                  <span className="hidden sm:inline">Դասավորել</span>
                </Button>
              )}
              {can(PERMISSIONS.MANAGE_FACULTIES) && (
                <Button variant="ghost" size="sm" icon={<Plus className="size-4" />} onClick={() => setNewCohortFaculty(faculty)}>
                  Կուրս
                </Button>
              )}
              </div>
            </div>
            {groupCohorts(faculty).map((group) => (
            <div key={group.division?.id ?? 'main'} className="mb-3 last:mb-0">
              {group.division && (
                <div className="mb-1.5 flex items-center gap-2">
                  <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">{group.division.name}</p>
                  {!group.division.isPublished && <EyeOff className="size-3.5 text-amber-600" />}
                  {can(PERMISSIONS.PUBLISH) && !group.division.isPublished && faculty.isPublished && (
                    <Button
                      variant="success"
                      size="sm"
                      icon={<Eye className="size-3.5" />}
                      isLoading={publishingId === group.division.id}
                      onClick={() => publishDivision(group.division!.id)}
                    >
                      Հրապարակել
                    </Button>
                  )}
                </div>
              )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {group.cohorts.map((cohort) => (
                <div key={cohort.id} className="flex flex-col gap-1">
                  <Link
                    to={APP_ROUTES.admin.editor(cohort.id)}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-slate-800',
                      !cohort.isPublished
                        ? 'border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/20'
                        : cohort.kind === 'program'
                          ? 'border-emerald-200 dark:border-emerald-900'
                          : 'border-slate-200 dark:border-slate-700',
                    )}
                  >
                    <span className="truncate">{cohort.name}</span>
                    {!cohort.isPublished && <EyeOff className="size-4 shrink-0 text-amber-600" />}
                    <Pencil className="size-4 shrink-0 text-slate-400" />
                  </Link>
                  {can(PERMISSIONS.PUBLISH) && faculty.isPublished && !cohort.isPublished && (
                    <Button
                      variant="success"
                      size="sm"
                      className="self-start"
                      icon={<Eye className="size-4" />}
                      isLoading={publishingId === cohort.id}
                      onClick={() => publishCohort(cohort.id)}
                    >
                      Հրապարակել
                    </Button>
                  )}
                </div>
              ))}
            </div>
            </div>
            ))}
          </Card>
        ))}
      </div>

      <NewCohortModal
        suggestions={[...new Set((data ?? []).flatMap((item) => item.cohorts.map((cohort) => cohort.name)))].sort((a, b) =>
          a.localeCompare(b, 'hy'),
        )}
        key={newCohortFaculty?.id ?? 'closed'}
        faculty={newCohortFaculty}
        onClose={() => setNewCohortFaculty(null)}
        onCreated={reload}
      />
      <CohortOrderModal
        key={orderFaculty?.id ?? 'order-closed'}
        faculty={orderFaculty}
        onClose={() => setOrderFaculty(null)}
        onSaved={reload}
      />
    </>
  )
}
