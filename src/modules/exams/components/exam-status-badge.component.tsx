import { cn } from '../../common/utils/classnames'
import { EXAM_STATUS_LABELS, type ExamStatus } from '../exam-approval.types'

const TONES: Record<ExamStatus, string> = {
  draft: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  submitted: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  reviewed: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  approved: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  published: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
}

/** Քննագրաֆիկի քայլը հաստատման շղթայում՝ կարճ նշանով։ */
export const ExamStatusBadge = ({ status, className }: { status: ExamStatus; className?: string }) => (
  <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold', TONES[status], className)}>
    {EXAM_STATUS_LABELS[status]}
  </span>
)
