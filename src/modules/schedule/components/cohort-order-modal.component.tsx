import { GripVertical } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '../../common/components/button.component'
import { Modal } from '../../common/components/modal.component'
import { ReorderArrows } from '../../common/components/reorder-arrows.component'
import { useToast } from '../../common/components/toast.context'
import { useReorderList } from '../../common/hooks/use-reorder-list'
import { getErrorMessage } from '../../common/http/http-error'
import { cn } from '../../common/utils/classnames'
import type { FacultyWithCohorts } from '../../faculties/faculties.types'
import { scheduleRequests } from '../schedule.requests'
import { sortCohorts } from '../schedule.utils'

interface CohortOrderModalProps {
  /** null՝ պատուհանը փակ է։ */
  faculty: FacultyWithCohorts | null
  onClose: () => void
  onSaved: () => void
}

/**
 * Ֆակուլտետի **դասացուցակի** էջերի հերթականությունը՝ վահանակում, ներդիրներում,
 * ուսումնական պլանում։ Քննագրաֆիկի էջերը դասավորվում են առանձին՝ իրենց
 * «Կառավարել էջերը» պատուհանից, և այս փոփոխությունը նրանց չի դիպչում։
 */
export const CohortOrderModal = ({ faculty, onClose, onSaved }: CohortOrderModalProps) => {
  const toast = useToast()
  const savedOrder = useMemo(() => sortCohorts(faculty?.cohorts ?? []), [faculty])
  const reorder = useReorderList(savedOrder)
  const [isSaving, setIsSaving] = useState(false)

  const divisionName = (id: string | null): string =>
    id ? (faculty?.divisions?.find((division) => division.id === id)?.name ?? 'Այլ') : 'Հիմնական'

  const save = async () => {
    if (!faculty) return
    setIsSaving(true)
    try {
      await scheduleRequests.reorderCohorts(
        faculty.id,
        reorder.order.map((cohort) => cohort.id),
        'schedule',
      )
      toast.success('Դասացուցակի էջերի հերթականությունը պահպանվեց')
      onSaved()
      onClose()
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen={faculty !== null}
      title="Դասացուցակի էջերի հերթականությունը"
      description={faculty?.name}
      size="lg"
      closeOnBackdrop={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Չեղարկել
          </Button>
          <Button isLoading={isSaving} disabled={!reorder.isChanged} onClick={save}>
            Պահպանել
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Քաշեք տողը ուզած տեղը կամ օգտվեք ↑ ↓ սլաքներից։ Այս հերթականությունը միայն դասացուցակինն է. քննագրաֆիկի
          էջերը դասավորվում են առանձին։
        </p>
        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-sm">
            <thead className="bg-slate-100 text-left text-xs dark:bg-slate-800">
              <tr>
                <th className="px-3 py-2 font-semibold">Էջ</th>
                <th className="px-3 py-2 font-semibold">Բաժին</th>
                <th className="px-3 py-2 font-semibold">Ուսուցում</th>
                <th className="px-3 py-2 font-semibold">Հերթ</th>
              </tr>
            </thead>
            <tbody>
              {reorder.order.map((cohort, index) => (
                <tr
                  key={cohort.id}
                  {...reorder.rowProps(index)}
                  className={cn(
                    'cursor-grab border-t border-slate-200 select-none active:cursor-grabbing dark:border-slate-800',
                    reorder.isDragged(index) && 'opacity-40',
                    reorder.isDropTarget(index) && 'bg-brand-50 dark:bg-brand-950/40',
                  )}
                >
                  <td className="px-3 py-2 font-medium">
                    <GripVertical className="mr-1.5 inline size-4 align-text-bottom text-slate-400" />
                    {cohort.name}
                  </td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{divisionName(cohort.divisionId)}</td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                    {cohort.studyForm === 'part_time' ? 'Հեռակա' : 'Առկա'}
                  </td>
                  <td className="px-3 py-2">
                    <ReorderArrows
                      label={cohort.name}
                      isFirst={index === 0}
                      isLast={index === reorder.order.length - 1}
                      onMove={(step) => reorder.move(index, step)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  )
}
