import { Fragment, useMemo } from 'react'
import { cn } from '../../common/utils/classnames'
import { ScheduleSignatures } from '../../schedule/components/schedule-signatures.component'
import type { Cohort } from '../../schedule/schedule.types'
import { useSettings } from '../../settings/settings.context'
import type { ExamCellField } from '../exams.cells'
import {
  buildExamSubtitle,
  examFormLabel,
  examKindLabel,
  formatOfficialDate,
  groupExamRows,
  shortOrdinal,
} from '../exams.official'
import type { Exam } from '../exams.types'
import { ExamLetterhead } from './exam-letterhead.component'

interface OfficialExamTableProps {
  cohort: Cohort
  facultyName: string
  /** Ֆակուլտետի դեկանի անունը՝ ստորագրության տողի համար։ */
  deanName?: string
  deanSignature?: string
  divisionName?: string
  exams: Exam[]
  isEditable?: boolean
  /** Վանդակի վրա սեղմելը՝ բացում է միայն այդ սյունակի փոքր պատուհանը։ */
  onCellClick?: (exam: Exam, field: ExamCellField) => void
  /** «Կուրսը» վանդակի վրա սեղմելը՝ ամբողջ տողի ձևը (բոլոր դաշտերը և ջնջելը)։ */
  onRowClick?: (exam: Exam) => void
}

/**
 * Սյունակների լայնությունները՝ տոկոսներով։ Հարաբերությունները վերցված են
 * պաշտոնական Excel ֆայլից (A=22, B..D=7, E=12.5, F=26, G,H=17, I=16,
 * J..L=10.5, M=9, N=10.5, O=9, P=15.5 → ընդամենը 197.5)։
 */
const COLUMN_WIDTHS = [22, 7, 7, 7, 12.5, 26, 17, 17, 16, 10.5, 10.5, 10.5, 9, 10.5, 9, 15.5]
const TOTAL_WIDTH = COLUMN_WIDTHS.reduce((sum, width) => sum + width, 0)

const HEADINGS = [
  'Կրթական ծրագիրը',
  'Կուրսը',
  'Հոսքը',
  'Խումբը',
  'Քննություն/\nստուգարք',
  'Առարկա',
  'Դասախոս',
  'Սեմինարավար',
  'Սեմինարավար',
  'Քննության\nօր',
  'Քննության\nժամ',
  '1-ին\nլուծարքի օր',
  '1-ին\nլուծարքի ժամ',
  '2-րդ\nլուծարքի օր',
  '2-րդ\nլուծարքի ժամ',
  'Քննության\nձև',
]

/** Վերնագրի ֆոնը՝ ճիշտ ինչպես թղթային ձևում (Excel-ում՝ 800000)։ */
const HEAD_BG = 'bg-[#800000] text-white'
const CELL = 'border border-slate-400 px-1 py-1 align-middle dark:border-slate-500'
const HEAD_CELL = `${CELL} ${HEAD_BG} text-center text-[8.5px] leading-tight font-bold whitespace-pre-line`
const BODY_CELL = `${CELL} text-[9px] leading-tight`
const CLICKABLE = 'cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-900/30'

/**
 * Պաշտոնական քննագրաֆիկ՝ ՀՊՏՀ-ի թղթային ձևաչափով։ 16 սյունակ, մուգ կարմիր
 * վերնագիր, ձախ սյունակը միաձուլված է խմբի բոլոր տողերի վրա, ներքևում՝
 * ստորագրությունները։
 *
 * Աղյուսակը `table-fixed` է, որպեսզի սյուների լայնությունները չկախվեն
 * բովանդակությունից և տպելիս համընկնեն Excel-ի ձևաչափին։
 */
export const OfficialExamTable = ({
  cohort,
  facultyName,
  deanName = '',
  deanSignature,
  divisionName = '',
  exams,
  isEditable = false,
  onCellClick,
  onRowClick,
}: OfficialExamTableProps) => {
  const { settings } = useSettings()
  const groups = useMemo(() => groupExamRows(cohort, exams), [cohort, exams])
  const subtitle = buildExamSubtitle({ facultyName, cohort, divisionName, settings })
  const courseLabel = shortOrdinal(cohort.name)

  /** Խմբագրելի վանդակի հատկությունները. դիտման ռեժիմում վանդակը սովորական է։ */
  const cell = (exam: Exam, field: ExamCellField, className: string) =>
    isEditable && onCellClick
      ? { className: cn(className, CLICKABLE), onClick: () => onCellClick(exam, field) }
      : { className }

  return (
    <section className="official-sheet overflow-x-auto rounded-2xl bg-white p-4 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <ExamLetterhead subtitle={subtitle} />

      <table className="w-full min-w-[1100px] table-fixed border-collapse">
        <colgroup>
          {COLUMN_WIDTHS.map((width, index) => (
            <col key={index} style={{ width: `${(width / TOTAL_WIDTH) * 100}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {HEADINGS.map((heading, index) => (
              <th key={index} scope="col" className={HEAD_CELL}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <Fragment key={group.key}>
              {group.exams.map((exam, index) => (
                <tr key={exam.id}>
                  {index === 0 && (
                    <td className={cn(BODY_CELL, 'text-center')} rowSpan={group.exams.length}>
                      {group.programLabel}
                    </td>
                  )}
                  <td
                    className={cn(BODY_CELL, 'text-center', isEditable && onRowClick && CLICKABLE)}
                    onClick={isEditable && onRowClick ? () => onRowClick(exam) : undefined}
                    title={isEditable && onRowClick ? 'Սեղմեք՝ ամբողջ տողը խմբագրելու կամ ջնջելու համար' : undefined}
                  >
                    {courseLabel}
                  </td>
                  <td {...cell(exam, 'streamId', cn(BODY_CELL, 'text-center'))}>{shortOrdinal(group.streamName)}</td>
                  <td {...cell(exam, 'groupId', cn(BODY_CELL, 'text-center'))}>{shortOrdinal(group.groupName)}</td>
                  <td {...cell(exam, 'kind', cn(BODY_CELL, 'text-center'))}>{examKindLabel(exam)}</td>
                  <td {...cell(exam, 'subject', BODY_CELL)}>{exam.subject}</td>
                  <td {...cell(exam, 'lecturer', BODY_CELL)}>{exam.lecturer}</td>
                  <td {...cell(exam, 'assistant', BODY_CELL)}>{exam.assistant}</td>
                  <td {...cell(exam, 'assistant2', BODY_CELL)}>{exam.assistant2}</td>
                  <td {...cell(exam, 'date', cn(BODY_CELL, 'text-center'))}>{formatOfficialDate(exam.date)}</td>
                  <td {...cell(exam, 'startTime', cn(BODY_CELL, 'text-center'))}>{exam.startTime}</td>
                  <td {...cell(exam, 'retake1Date', cn(BODY_CELL, 'text-center'))}>{formatOfficialDate(exam.retake1Date)}</td>
                  <td {...cell(exam, 'retake1Time', cn(BODY_CELL, 'text-center'))}>{exam.retake1Time}</td>
                  <td {...cell(exam, 'retake2Date', cn(BODY_CELL, 'text-center'))}>{formatOfficialDate(exam.retake2Date)}</td>
                  <td {...cell(exam, 'retake2Time', cn(BODY_CELL, 'text-center'))}>{exam.retake2Time}</td>
                  <td {...cell(exam, 'form', cn(BODY_CELL, 'text-center'))}>{examFormLabel(exam)}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>

      <ScheduleSignatures
        showSignatures={settings.showSignatures}
        lines={[
          {
            label: settings.partTimeHeadLabel,
            name: settings.partTimeHeadName,
            signature: settings.partTimeHeadSignature,
            show: settings.showPartTimeHeadSignature,
          },
          { label: `${facultyName}ի դեկան`, name: deanName, signature: deanSignature },
        ]}
      />
    </section>
  )
}
