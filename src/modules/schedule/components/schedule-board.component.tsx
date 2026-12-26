import { FileText, Rows3, Table2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { SegmentedControl } from '../../common/components/form-controls.component'
import { useIsDesktop } from '../../common/hooks/use-media-query'
import { cn } from '../../common/utils/classnames'
import type { SlotKey } from '../schedule.constants'
import type { Cohort, Lesson, LessonKey } from '../schedule.types'
import { OfficialScheduleTable } from './official-schedule-table.component'
import { ScheduleDayView } from './schedule-day-view.component'
import { ScheduleTable } from './schedule-table.component'

export const SCHEDULE_EXPORT_ELEMENT_ID = 'schedule-export'

/** «days»՝ օրերով քարտեր (հեռախոս), «table»՝ շաբաթական աղյուսակ, «official»՝ ՀՊՏՀ-ի ձևաչափ։ */
export type ScheduleView = 'days' | 'table' | 'official'

interface ScheduleBoardProps {
  cohort: Cohort
  facultyName: string
  title: string
  subtitle?: string
  lessons: Map<string, Lesson>
  isEditable?: boolean
  /** Ֆակուլտետի կարճ անունը՝ պաշտոնական ձևի հոսքերի վերնագրերում։ */
  facultyShortName?: string
  /** Ֆակուլտետի դեկանը՝ պաշտոնական ձևի ստորագրության տողում։ */
  deanName?: string
  /** Ֆակուլտետի դեկանի ստորագրությունը՝ data URL։ */
  deanSignature?: string
  /** Ո՞ր տեսքով բացվի (խմբագրիչում՝ աղյուսակ, հանրային էջում՝ պաշտոնական)։ */
  defaultView?: ScheduleView
  /** Հեռախոսի համար նախնական տեսքը. չնշվածի դեպքում՝ `defaultView`։ */
  mobileDefaultView?: ScheduleView
  /** Տեղեկացնում է էջին ընթացիկ տեսքի մասին (օր.՝ PDF-ը «Օրերով» տեսքում անջատելու համար)։ */
  onViewChange?: (view: ScheduleView) => void
  onCellClick?: (key: LessonKey, lesson: Lesson | undefined) => void
  /** Պաշտոնական տեսքի «Ժամ» վանդակի սեղմում (միայն թույլտվությամբ)։ */
  onSlotClick?: (day: string, slot: SlotKey, daySlots: SlotKey[]) => void
}

/**
 * Դասացուցակի ցուցադրում երեք տեսքով։ Արտահանումը (PDF, տպում) վերցնում է հենց
 * ընտրված տեսքը, ուստի պաշտոնական ձևը ստացվում է և՛ էկրանին, և՛ ֆայլում։
 */
export const ScheduleBoard = ({
  cohort,
  facultyName,
  title,
  subtitle,
  lessons,
  isEditable,
  facultyShortName,
  deanName,
  deanSignature,
  defaultView = 'table',
  mobileDefaultView,
  onViewChange,
  onCellClick,
  onSlotClick,
}: ScheduleBoardProps) => {
  const isDesktop = useIsDesktop()
  // null՝ օգտատերը դեռ չի ընտրել, ուստի տեսքը հետևում է էկրանի չափին
  const [view, setView] = useState<ScheduleView | null>(null)

  // Հեռախոսում «Օրերով» տեսքը ավելի հարմար է, համակարգչում՝ ավելորդ
  const options = [
    ...(isDesktop ? [] : [{ value: 'days' as const, label: (<><Rows3 className="size-3.5" /> Օրերով</>) }]),
    { value: 'table' as const, label: (<><Table2 className="size-3.5" /> Շաբաթական</>) },
    { value: 'official' as const, label: (<><FileText className="size-3.5" /> Պաշտոնական</>) },
  ]
  const preferredView = view ?? (isDesktop ? defaultView : (mobileDefaultView ?? defaultView))
  // «Օրերով» տեսքը չկա համակարգչում. այնտեղ ցույց ենք տալիս շաբաթականը
  const activeView = !isDesktop || preferredView !== 'days' ? preferredView : 'table'

  useEffect(() => {
    onViewChange?.(activeView)
  }, [activeView, onViewChange])

  return (
    <div className="flex flex-col gap-3">
      <div className="print-hidden flex flex-wrap items-center gap-2">
        <SegmentedControl<ScheduleView> className="self-start" value={activeView} onChange={setView} options={options} />
      </div>

      {activeView === 'days' && (
        // Տպելիս օգտագործվում է ներքևի աղյուսակը, որ քարտերը և աղյուսակը միասին չտպվեն
        <div className="print-hidden">
          <ScheduleDayView cohort={cohort} lessons={lessons} isEditable={isEditable} onCellClick={onCellClick} />
        </div>
      )}

      <div
        id={SCHEDULE_EXPORT_ELEMENT_ID}
        className={cn('bg-white dark:bg-slate-950', activeView === 'days' && 'hidden print:block')}
      >
        {/*
          Ֆակուլտետի ու կուրսի մակագրությունը պետք է միայն շաբաթական տեսքին, որը
          ձևաթուղթ չունի։ Պաշտոնական տեսքն իր գլխամասն ունի (լոգո, «ՀԱՍՏԱՏՈՒՄ ԵՄ»,
          «ԴԱՍԱՑՈՒՑԱԿ», ենթավերնագիր), ուստի այստեղ ոչինչ չի ավելացվում՝ արտահանվածը
          ճիշտ նույնն է, ինչ թղթային նմուշը։
        */}
        {activeView !== 'official' && (
          <div className="print-only hidden pb-2">
            <h2 className="text-lg font-bold">{title}</h2>
            {subtitle && <p className="text-sm">{subtitle}</p>}
          </div>
        )}
        {activeView === 'official' ? (
          <OfficialScheduleTable
            cohort={cohort}
            lessons={lessons}
            facultyName={facultyName}
            facultyShortName={facultyShortName}
            deanName={deanName}
            deanSignature={deanSignature}
            isEditable={isEditable}
            onCellClick={onCellClick}
            onSlotClick={onSlotClick}
          />
        ) : (
          <ScheduleTable cohort={cohort} lessons={lessons} isEditable={isEditable} onCellClick={onCellClick} />
        )}
      </div>
    </div>
  )
}
