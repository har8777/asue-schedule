import { ChevronDown, FileDown, FileSpreadsheet } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDropdownAlign } from '../../common/hooks/use-dropdown-align'
import { Button } from '../../common/components/button.component'
import { useToast } from '../../common/components/toast.context'
import { exportElementToPdf } from '../../schedule/services/pdf-export.service'
import { downloadPlanExcel, planTitle, type PlanExportOptions } from '../services/plan-export.service'
import { PLAN_EXPORT_ELEMENT_ID } from './plan-printable.component'

const menuItemClass =
  'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800'

/** Ուսումնական պլանի արտահանումը՝ PDF և Excel (դասացուցակի և քննագրաֆիկի նույն օրինակով)։ */
export const PlanExportMenu = ({ options }: { options: PlanExportOptions }) => {
  const toast = useToast()
  const [isOpen, setIsOpen] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  // Հեռախոսում մենյուն չպետք է դուրս գա էկրանից
  const menuSide = useDropdownAlign(menuRef, isOpen, 240)

  useEffect(() => {
    if (!isOpen) return
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setIsOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [isOpen])

  const run = async (action: () => Promise<void>, failure: string) => {
    setIsOpen(false)
    setIsExporting(true)
    try {
      await action()
    } catch {
      toast.error(failure)
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div ref={menuRef} className="print-hidden relative">
      <Button
        variant="secondary"
        size="sm"
        isLoading={isExporting}
        icon={<FileDown className="size-4" />}
        onClick={() => setIsOpen((open) => !open)}
      >
        Արտահանել
        <ChevronDown className="size-4" />
      </Button>
      {isOpen && (
        <div className={`absolute ${menuSide} z-20 mt-2 w-60 max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900`}>
          <button
            type="button"
            className={menuItemClass}
            onClick={() =>
              run(
                () => exportElementToPdf(PLAN_EXPORT_ELEMENT_ID, planTitle(options)),
                'PDF ֆայլը ստեղծել չհաջողվեց։ Փորձեք Excel տարբերակը։',
              )
            }
          >
            <FileDown className="size-4 text-red-500" /> Ներբեռնել PDF
          </button>
          <button
            type="button"
            className={menuItemClass}
            onClick={() => run(() => downloadPlanExcel(options), 'Excel ֆայլը ստեղծել չհաջողվեց')}
          >
            <FileSpreadsheet className="size-4 text-emerald-600" /> Ներբեռնել Excel
          </button>
        </div>
      )}
    </div>
  )
}
