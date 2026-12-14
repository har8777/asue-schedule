import { ChevronDown, FileDown, FileSpreadsheet, Printer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDropdownAlign } from '../../common/hooks/use-dropdown-align'
import { Button } from '../../common/components/button.component'
import { useToast } from '../../common/components/toast.context'
import { exportElementToPdf } from '../../schedule/services/pdf-export.service'
import { downloadExamExcel } from '../services/exam-excel.service'
import type { CohortExams } from '../exams.types'
import { EXAM_SCHEDULE_EXPORT_ELEMENT_ID } from './exam-schedule-list.component'

const menuItemClass =
  'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800'

/** Քննագրաֆիկի արտահանում՝ PDF, Excel և տպում (նույն օրինակով, ինչ դասացուցակը)։ */
export const ExamExportMenu = ({ schedule }: { schedule: CohortExams }) => {
  const toast = useToast()
  const [isOpen, setIsOpen] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  // Հեռախոսում մենյուն չպետք է դուրս գա էկրանից
  const menuSide = useDropdownAlign(menuRef, isOpen, 256)
  const { faculty, cohort, exams } = schedule
  const title = `${faculty.name} — ${cohort.name} — Քննագրաֆիկ`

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
    setIsExporting(true)
    try {
      await exportElementToPdf(EXAM_SCHEDULE_EXPORT_ELEMENT_ID, title)
    } catch {
      toast.error('PDF ֆայլը ստեղծել չհաջողվեց։ Փորձեք «Տպել» → «Պահպանել որպես PDF»։')
    } finally {
      setIsExporting(false)
    }
  }

  const exportExcel = async () => {
    setIsOpen(false)
    setIsExporting(true)
    try {
      await downloadExamExcel({ cohort, facultyName: faculty.name, exams })
    } catch {
      toast.error('Excel ֆայլը ստեղծել չհաջողվեց')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div ref={menuRef} className="print-hidden relative">
      <Button variant="secondary" isLoading={isExporting} icon={<FileDown className="size-4" />} onClick={() => setIsOpen((open) => !open)}>
        Արտահանել
        <ChevronDown className="size-4" />
      </Button>
      {isOpen && (
        <div className={`absolute ${menuSide} z-20 mt-2 w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900`}>
          <button type="button" className={menuItemClass} onClick={exportPdf}>
            <FileDown className="size-4 text-red-500" /> Ներբեռնել PDF
          </button>
          <button type="button" className={menuItemClass} onClick={exportExcel}>
            <FileSpreadsheet className="size-4 text-emerald-600" /> Excel (քննագրաֆիկ)
          </button>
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
        </div>
      )}
    </div>
  )
}
