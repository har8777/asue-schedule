import { GripVertical, ListOrdered, Plus, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '../../common/components/button.component'
import { DangerConfirmModal } from '../../common/components/danger-confirm-modal.component'
import { FormField, SegmentedControl, SelectInput, TextInput } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { ReorderArrows } from '../../common/components/reorder-arrows.component'
import { useToast } from '../../common/components/toast.context'
import { useReorderList } from '../../common/hooks/use-reorder-list'
import { getErrorMessage } from '../../common/http/http-error'
import { cn } from '../../common/utils/classnames'
import type { FacultyDivision } from '../../faculties/faculties.types'
import { scheduleRequests } from '../../schedule/schedule.requests'
import type { Cohort, CohortKind, StudyForm } from '../../schedule/schedule.types'
import { sortExamCohorts } from '../exams.utils'

interface ExamCohortManagerModalProps {
  isOpen: boolean
  facultyId: string
  facultyName: string
  cohorts: Cohort[]
  divisions: FacultyDivision[]
  /** Ջնջվող կուրսը՝ ընթացիկ էջը։ Էջը փակվելուց հետո պետք է այլ տեղ տանել։ */
  currentCohortId?: string
  onClose: () => void
  /** Կանչվում է ամեն հաջող ավելացումից/ջնջումից հետո։ */
  onChanged: (change: { kind: 'created' | 'deleted'; cohort: Cohort } | { kind: 'reordered' }) => void
}

const KIND_OPTIONS: { value: CohortKind; label: string }[] = [
  { value: 'year', label: 'Կուրս' },
  { value: 'program', label: 'Ծրագիր' },
]

const STUDY_FORM_OPTIONS: { value: StudyForm; label: string }[] = [
  { value: 'full_time', label: 'Առկա' },
  { value: 'part_time', label: 'Հեռակա' },
]

/**
 * Ֆակուլտետի էջերի (կուրսերի) կառավարումը՝ ուղիղ քննագրաֆիկի էջից։
 *
 * Կուրսը ընդհանուր է դասացուցակի և քննագրաֆիկի համար, ուստի ջնջելը
 * հեռացնում է **երկուսն էլ**։ Դրա համար ջնջելը պահանջում է ձեռքով հաստատում։
 *
 * Հերթականությունը, ընդհակառակը, **միայն քննագրաֆիկինն է**. դասացուցակի
 * էջերը դասավորվում են առանձին՝ վահանակից։
 */
export const ExamCohortManagerModal = ({
  isOpen,
  facultyId,
  facultyName,
  cohorts,
  divisions,
  currentCohortId,
  onClose,
  onChanged,
}: ExamCohortManagerModalProps) => {
  const toast = useToast()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<CohortKind>('year')
  const [studyForm, setStudyForm] = useState<StudyForm>('full_time')
  const [divisionId, setDivisionId] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Cohort | null>(null)
  // Հերթականությունը խմբագրվում է տեղում և պահպանվում մեկ կոճակով
  const savedOrder = useMemo(() => sortExamCohorts(cohorts), [cohorts])
  const reorder = useReorderList(savedOrder)
  const [isSavingOrder, setIsSavingOrder] = useState(false)
  // Ցանկը կողպված է. քաշելը միացվում է հատուկ կոճակով, որ պատահական
  // շարժումը չփոխի քննագրաֆիկի էջերի կարգը
  const [isReordering, setIsReordering] = useState(false)

  const saveOrder = async () => {
    setIsSavingOrder(true)
    try {
      await scheduleRequests.reorderCohorts(
        facultyId,
        reorder.order.map((cohort) => cohort.id),
        'exams',
      )
      toast.success('Քննագրաֆիկի էջերի հերթականությունը պահպանվեց')
      setIsReordering(false)
      onChanged({ kind: 'reordered' })
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsSavingOrder(false)
    }
  }

  const ordered = [...divisions].sort((a, b) => a.sortOrder - b.sortOrder)
  const divisionName = (id: string | null): string =>
    id ? (ordered.find((division) => division.id === id)?.name ?? 'Այլ') : 'Հիմնական'

  const create = async () => {
    const trimmed = name.trim()
    if (!trimmed) {
      toast.error('Գրեք էջի անվանումը')
      return
    }
    setIsSaving(true)
    try {
      const created = await scheduleRequests.createCohort(facultyId, {
        name: trimmed,
        kind,
        divisionId: divisionId || null,
      })
      // Ուսուցման ձևը ստեղծման հարցումի մաս չէ՝ դրվում է առանձին
      const cohort =
        studyForm === 'full_time' ? created : (await scheduleRequests.updateCohort(created.id, { studyForm })).cohort
      toast.success(`«${cohort.name}» էջը ավելացվեց`)
      setName('')
      onChanged({ kind: 'created', cohort })
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  const remove = async () => {
    if (!deleteTarget) return
    try {
      await scheduleRequests.deleteCohort(deleteTarget.id)
      toast.success(`«${deleteTarget.name}» էջը ջնջվեց`)
      // Հաստատման պատուհանը փակվում է առաջինը. onChanged-ը կարող է
      // փակել մայր պատուհանը կամ տանել այլ էջ։
      setDeleteTarget(null)
      onChanged({ kind: 'deleted', cohort: deleteTarget })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <>
      <Modal
        isOpen={isOpen}
        title="Էջերի կառավարում"
        description={facultyName}
        size="lg"
        closeOnBackdrop={false}
        onClose={onClose}
        footer={
          <Button variant="secondary" onClick={onClose}>
            Փակել
          </Button>
        }
      >
        <div className="flex flex-col gap-5">
          {isReordering ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-3 dark:bg-brand-950/40">
              <p className="text-sm font-semibold text-brand-900 dark:text-brand-100">
                Քաշեք տողը ուզած տեղը
                <span className="block text-xs font-normal text-brand-800/80 dark:text-brand-200/80">
                  Կարող եք նաև ↑ ↓ սլաքներով։ Ջնջելը ժամանակավորապես անջատված է։
                </span>
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<X className="size-4" />}
                  onClick={() => {
                    reorder.reset()
                    setIsReordering(false)
                  }}
                >
                  Չեղարկել
                </Button>
                <Button size="sm" isLoading={isSavingOrder} disabled={!reorder.isChanged} onClick={saveOrder}>
                  Պահպանել
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Այս հերթականությունը միայն քննագրաֆիկինն է։ Դասացուցակի էջերը դասավորվում են առանձին՝ վահանակից։
              </p>
              <Button
                variant="secondary"
                size="sm"
                icon={<ListOrdered className="size-4" />}
                onClick={() => setIsReordering(true)}
              >
                Փոխել հերթականությունը
              </Button>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-left text-xs dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2 font-semibold">Էջ</th>
                  <th className="px-3 py-2 font-semibold">Բաժին</th>
                  <th className="px-3 py-2 font-semibold">Ուսուցում</th>
                  {isReordering && <th className="px-3 py-2 font-semibold">Հերթ</th>}
                  <th className="px-3 py-2 text-right font-semibold">Գործողություն</th>
                </tr>
              </thead>
              <tbody>
                {reorder.order.map((cohort, index) => (
                  <tr
                    key={cohort.id}
                    {...reorder.rowProps(index, isReordering)}
                    className={cn(
                      'border-t border-slate-200 dark:border-slate-800',
                      isReordering && 'cursor-grab select-none active:cursor-grabbing',
                      reorder.isDragged(index) && 'opacity-40',
                      reorder.isDropTarget(index) && 'bg-brand-50 dark:bg-brand-950/40',
                    )}
                  >
                    <td className="px-3 py-2 font-medium">
                      {isReordering && (
                        <GripVertical className="mr-1.5 inline size-4 align-text-bottom text-slate-400" />
                      )}
                      {cohort.name}
                      {cohort.id === currentCohortId && (
                        <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
                          (ընթացիկ էջը)
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{divisionName(cohort.divisionId)}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                      {cohort.studyForm === 'part_time' ? 'Հեռակա' : 'Առկա'}
                    </td>
                    {isReordering && (
                      <td className="px-3 py-2">
                        <ReorderArrows
                          label={cohort.name}
                          isFirst={index === 0}
                          isLast={index === reorder.order.length - 1}
                          onMove={(step) => reorder.move(index, step)}
                        />
                      </td>
                    )}
                    <td className="px-3 py-2 text-right">
                      {/* Դասավորելիս ջնջելը թաքնված է՝ պատահական սեղմումից խուսափելու համար */}
                      {!isReordering && (
                        <button
                          type="button"
                          aria-label={`Ջնջել «${cohort.name}»`}
                          onClick={() => setDeleteTarget(cohort)}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-red-600 ring-1 ring-red-200 transition-colors hover:bg-red-600 hover:text-white hover:ring-red-600 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-600 dark:hover:text-white"
                        >
                          <Trash2 className="size-3.5" />
                          Ջնջել
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {cohorts.length === 0 && (
                  <tr>
                    <td colSpan={isReordering ? 5 : 4} className="px-3 py-6 text-center text-slate-500 dark:text-slate-400">
                      Այս ֆակուլտետում էջեր դեռ չկան
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div
            className={cn(
              'flex flex-col gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60',
              isReordering && 'pointer-events-none opacity-40',
            )}
            aria-hidden={isReordering}
          >
            <p className="text-sm font-semibold">Ավելացնել էջ</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Անվանում" htmlFor="new-cohort-name">
                <TextInput
                  id="new-cohort-name"
                  value={name}
                  placeholder="Օր.՝ 1-ին կուրս"
                  maxLength={80}
                  onChange={(event) => setName(event.target.value)}
                />
              </FormField>
              <FormField label="Բաժին" htmlFor="new-cohort-division">
                <SelectInput
                  id="new-cohort-division"
                  value={divisionId}
                  onChange={(event) => setDivisionId(event.target.value)}
                >
                  <option value="">Հիմնական</option>
                  {ordered.map((division) => (
                    <option key={division.id} value={division.id}>
                      {division.name}
                    </option>
                  ))}
                </SelectInput>
              </FormField>
              <FormField label="Տեսակ">
                <SegmentedControl value={kind} options={KIND_OPTIONS} onChange={setKind} />
              </FormField>
              <FormField label="Ուսուցման ձև">
                <SegmentedControl value={studyForm} options={STUDY_FORM_OPTIONS} onChange={setStudyForm} />
              </FormField>
            </div>
            <div>
              <Button icon={<Plus className="size-4" />} isLoading={isSaving} onClick={create}>
                Ավելացնել
              </Button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Նոր էջը ստեղծվում է սևագիր։ Հրապարակելու համար անցեք դասացուցակի խմբագրիչ։
            </p>
          </div>
        </div>
      </Modal>

      <DangerConfirmModal
        isOpen={deleteTarget !== null}
        title="Ջնջել էջը"
        message={
          deleteTarget ? (
            <>
              <b>«{deleteTarget.name}»</b> էջը կջնջվի անվերադարձ՝ իր դասացուցակով և քննագրաֆիկով միասին։
            </>
          ) : (
            ''
          )
        }
        confirmText="Ջնջել էջը"
        onConfirm={remove}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  )
}
