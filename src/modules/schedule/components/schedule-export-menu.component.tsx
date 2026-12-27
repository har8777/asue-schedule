import { CalendarPlus, ChevronDown, FileDown, FileSpreadsheet, Printer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDropdownAlign } from '../../common/hooks/use-dropdown-align'
import { Button } from '../../common/components/button.component'
import { useToast } from '../../common/components/toast.context'
import { useSettings } from '../../settings/settings.context'
import { cn } from '../../common/utils/classnames'
import { partPosition } from '../lesson-halves'
import type { CohortSchedule } from '../schedule.types'
import { indexLessons } from '../schedule.utils'
import { downloadIcsCalendar, type CalendarLesson } from '../services/ics-export.service'
import { downloadOfficialExcel } from '../services/official-excel.service'
import { exportElementToPdf } from '../services/pdf-export.service'
import { SCHEDULE_EXPORT_ELEMENT_ID } from './schedule-board.component'

const menuItemClass =
  'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800'

/** PDF-ը հասանելի չէ «Օրերով» տեսքում. այդ դեպքում արտահանվում է աղյուսակ, ոչ թե քարտերը։ */
const PDF_DAY_VIEW_MESSAGE = 'PDF-ը հասանելի է «Շաբաթական» կամ «Պաշտոնական» տեսքում։'

interface ScheduleExportMenuProps {
  schedule: CohortSchedule
  /** true՝ երբ էկրանին «Օրերով» տեսքն է, և PDF-ը չէր համապատասխանի տեսածին։ */
  pdfDisabled?: boolean
}

/** Արտահանում՝ PDF, տպում և օրացույց (.ics) ըստ հոսքի։ */
export const ScheduleExportMenu = ({ schedule, pdfDisabled = false }: ScheduleExportMenuProps) => {
  const { settings } = useSettings()
  const toast = useToast()
  const [isOpen, setIsOpen] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  // Հեռախոսում մենյուն չպետք է դուրս գա էկրանից
  const menuSide = useDropdownAlign(menuRef, isOpen, 256)
  const { faculty, cohort, lessons } = schedule
  const title = `${faculty.name} — ${cohort.name}`
  const hasLessons = lessons.length > 0

  useEffect(() => {
    if (!isOpen) return
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setIsOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [isOpen])

  const exportPdf = async () => {
    setIsOpen(false)
    if (pdfDisabled) {
      toast.info(PDF_DAY_VIEW_MESSAGE)
      return
    }
    setIsExporting(true)
    try {
      await exportElementToPdf(SCHEDULE_EXPORT_ELEMENT_ID, title)
    } catch {
      toast.error('PDF ֆայլը ստեղծել չհաջողվեց։ Փորձեք «Տպել» → «Պահպանել որպես PDF»։')
    } finally {
      setIsExporting(false)
    }
  }

  /**
   * Պաշտոնական ձևաչափով Excel՝ յուրաքանչյուր հոսքի համար առանձին թերթ։ Երբ տրված է
   * `streamId`, գրվում է միայն այդ հոսքի թերթը։
   */
  const exportOfficialExcel = async (streamId?: string, streamName?: string) => {
    setIsOpen(false)
    if (streamId && !lessons.some((lesson) => lesson.streamId === streamId)) {
      toast.info(`«${streamName ?? ''}» հոսքում դեռ դասեր չկան`)
      return
    }
    setIsExporting(true)
    try {
      await downloadOfficialExcel({
        cohort,
        lessons: indexLessons(lessons),
        settings,
        facultyName: faculty.name,
        deanName: faculty.dean,
        streamId,
      })
    } catch {
      toast.error('Excel ֆայլը ստեղծել չհաջողվեց')
    } finally {
      setIsExporting(false)
    }
  }

  const exportIcs = (streamId: string, streamName: string) => {
    setIsOpen(false)
    const events: CalendarLesson[] = lessons
      .filter((lesson) => lesson.streamId === streamId)
      .flatMap((lesson) =>
        lesson.parts.map((part, partIndex) => ({
          uid: `${lesson.id}-${partIndex}`,
          day: lesson.day,
          slot: lesson.slot,
          ...partPosition(lesson.parts, partIndex),
          summary: part.subject,
          description: `Դասախոս՝ ${part.lecturers.join(', ') || '—'} | ${cohort.name}, ${streamName}`,
          location: part.rooms.length ? `Լսարան ${part.rooms.join(', ')}` : '',
        })),
      )
    if (events.length === 0) {
      toast.info('Այս հոսքում դեռ դասեր չկան')
      return
    }
    downloadIcsCalendar(events, settings, `${cohort.name} ${streamName}`, cohort.settings)
    toast.success('Օրացույցի ֆայլը ներբեռնվեց։ Բացեք այն՝ դասերը Ձեր օրացույց ավելացնելու համար։')
  }

  return (
    <div ref={menuRef} className="print-hidden relative">
      <Button
        variant="secondary"
        isLoading={isExporting}
        icon={<FileDown className="size-4" />}
        onClick={() => setIsOpen((open) => !open)}
        disabled={!hasLessons}
        title={hasLessons ? undefined : 'Դասեր դեռ չկան՝ արտահանելու համար'}
      >
        Արտահանել
        <ChevronDown className="size-4" />
      </Button>
      {isOpen && hasLessons && (
        <div className={`absolute ${menuSide} z-20 mt-2 w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900`}>
          <button
            type="button"
            className={cn(menuItemClass, pdfDisabled && 'cursor-not-allowed opacity-50 hover:bg-transparent dark:hover:bg-transparent')}
            onClick={exportPdf}
            disabled={pdfDisabled}
            title={pdfDisabled ? PDF_DAY_VIEW_MESSAGE : undefined}
          >
            <FileDown className="size-4 text-red-500" /> Ներբեռնել PDF
          </button>
          <button type="button" className={menuItemClass} onClick={() => exportOfficialExcel()}>
            <FileSpreadsheet className="size-4 text-emerald-600" /> Excel (շաբաթներով, ամսաթվերով)
          </button>
          {cohort.settings.streams.map((stream) => (
            <button
              key={`excel-${stream.id}`}
              type="button"
              className={cn(menuItemClass, 'pl-8')}
              onClick={() => exportOfficialExcel(stream.id, stream.name)}
            >
              <FileSpreadsheet className="size-4 text-emerald-500" /> Excel — {stream.name}
            </button>
          ))}
          <button
            type="button"
            className={menuItemClass}
            onClick={() => {
              setIsOpen(false)
              window.print()
            }}
          >
            <Printer className="size-4 text-slate-500" /> Տպել
          </button>
          <p className="px-3 pt-2 pb-1 text-[11px] font-bold text-slate-400 uppercase">Ավելացնել օրացույցում (.ics)</p>
          {cohort.settings.streams.map((stream) => (
            <button key={stream.id} type="button" className={menuItemClass} onClick={() => exportIcs(stream.id, stream.name)}>
              <CalendarPlus className="size-4 text-brand-600" /> {stream.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
