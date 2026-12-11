import { ArrowDown, ArrowUp } from 'lucide-react'

const arrowClass =
  'rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-white'

interface ReorderArrowsProps {
  /** Տարրի անունը՝ էկրանի ընթերցիչի համար։ */
  label: string
  isFirst: boolean
  isLast: boolean
  onMove: (step: -1 | 1) => void
}

/** ↑ ↓ կոճակները՝ ցանկի տարրը մեկ քայլ տեղափոխելու համար (քաշելու այլընտրանքը)։ */
export const ReorderArrows = ({ label, isFirst, isLast, onMove }: ReorderArrowsProps) => (
  <div className="flex items-center gap-1">
    <button type="button" aria-label={`«${label}»՝ վեր`} disabled={isFirst} onClick={() => onMove(-1)} className={arrowClass}>
      <ArrowUp className="size-4" />
    </button>
    <button type="button" aria-label={`«${label}»՝ վար`} disabled={isLast} onClick={() => onMove(1)} className={arrowClass}>
      <ArrowDown className="size-4" />
    </button>
  </div>
)
