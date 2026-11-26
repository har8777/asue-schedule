import { Pencil, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { Button } from '../../common/components/button.component'
import { Badge, Card } from '../../common/components/page-header.component'
import type { Cohort } from '../../schedule/schedule.types'
import type { Exam } from '../exams.types'
import { examStreamName, formatExamTime, getExamWeekday, formatExamDate, groupExamsByDate } from '../exams.utils'
import { ExamKindBadge } from './exam-kind-badge.component'

export const EXAM_SCHEDULE_EXPORT_ELEMENT_ID = 'exam-schedule-export'

interface ExamScheduleListProps {
  cohort: Cohort
  facultyName: string
  exams: Exam[]
  /** true՝ ադմինի խմբագրիչում. ցուցադրվում են խմբագրման/ջնջման կոճակները։ */
  isEditable?: boolean
  onEdit?: (exam: Exam) => void
  onDelete?: (exam: Exam) => void
}

/**
 * Քննագրաֆիկի ցուցակը՝ օրերով խմբավորված (շաբաթվա օրը և ամսաթիվը հայերեն)։
 * Ամբողջ բլոկը տպվող է. PDF-ը և տպումը վերցնում են հենց այս տեսքը։
 */
export const ExamScheduleList = ({ cohort, facultyName, exams, isEditable = false, onEdit, onDelete }: ExamScheduleListProps) => {
  const groups = useMemo(() => groupExamsByDate(exams), [exams])
  if (groups.length === 0) return null

  return (
    <div id={EXAM_SCHEDULE_EXPORT_ELEMENT_ID} className="bg-white dark:bg-slate-950">
      <div className="print-only hidden pb-3 text-center">
        <h2 className="text-lg font-bold">ՔՆՆԱԳՐԱՖԻԿ</h2>
        <p className="text-sm">
          {facultyName} — {cohort.name}
        </p>
      </div>

      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <Card key={group.date} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold">
                {getExamWeekday(group.date)}, {formatExamDate(group.date)}
              </h3>
              <Badge>{group.exams.length} քննություն</Badge>
            </div>
            <div className="print-table-wrapper overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                    <th className="px-3 py-2">Ժամ</th>
                    <th className="px-3 py-2">Առարկա</th>
                    <th className="px-3 py-2">Տեսակ</th>
                    <th className="px-3 py-2">Դասախոս</th>
                    <th className="px-3 py-2">Լսարան</th>
                    <th className="px-3 py-2">Հոսք</th>
                    <th className="px-3 py-2">Նշում</th>
                    {isEditable && <th className="print-hidden px-3 py-2 text-right">Գործողություններ</th>}
                  </tr>
                </thead>
                <tbody>
                  {group.exams.map((exam) => (
                    <tr
                      key={exam.id}
                      className="border-t border-slate-100 align-top dark:border-slate-800"
                    >
                      <td className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">{formatExamTime(exam)}</td>
                      <td className="px-3 py-2.5 font-semibold">{exam.subject}</td>
                      <td className="px-3 py-2.5">
                        <ExamKindBadge kind={exam.kind} />
                      </td>
                      <td className="px-3 py-2.5">{exam.lecturer}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{exam.room}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                        {examStreamName(cohort, exam.streamId) ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">{exam.note || '—'}</td>
                      {isEditable && (
                        <td className="print-hidden px-3 py-2.5">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Խմբագրել"
                              aria-label={`Խմբագրել «${exam.subject}» քննությունը`}
                              onClick={() => onEdit?.(exam)}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Ջնջել"
                              aria-label={`Ջնջել «${exam.subject}» քննությունը`}
                              onClick={() => onDelete?.(exam)}
                            >
                              <Trash2 className="size-4 text-red-500" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
