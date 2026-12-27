import type { Range } from 'xlsx'
import { toFileName } from '../../common/utils/download'
import type { Cohort } from '../../schedule/schedule.types'
import { EXAM_KIND_LABELS } from '../exams.constants'
import type { Exam } from '../exams.types'
import { examStreamName, formatExamDate, getExamWeekday, sortExams } from '../exams.utils'

interface ExamExcelOptions {
  cohort: Cohort
  facultyName: string
  exams: Exam[]
}

/**
 * Արտահանում է քննագրաֆիկը Excel-ով՝ մեկ թերթով, ժամանակագրական կարգով։
 * Սյուները նույնն են, ինչ էկրանի ցուցակում, ուստի ֆայլը հարմար է աշխատանքային փաստաթղթի համար։
 */
export const downloadExamExcel = async ({ cohort, facultyName, exams }: ExamExcelOptions): Promise<void> => {
  const XLSX = await import('xlsx')
  const workbook = XLSX.utils.book_new()
  const data: (string | number)[][] = [
    ['ՔՆՆԱԳՐԱՖԻԿ'],
    [`${facultyName} — ${cohort.name}`],
    [],
    ['Ամսաթիվ', 'Օր', 'Սկիզբ', 'Ավարտ', 'Առարկա', 'Տեսակ', 'Դասախոս', 'Լսարան', 'Հոսք', 'Նշում'],
  ]

  // Դատարկված կմախքի տողերը (առանց առարկայի) քննություն չեն
  for (const exam of sortExams(exams.filter((item) => item.subject))) {
    data.push([
      formatExamDate(exam.date) || exam.date,
      getExamWeekday(exam.date),
      exam.startTime,
      exam.endTime,
      exam.subject,
      EXAM_KIND_LABELS[exam.kind],
      exam.lecturer,
      exam.room,
      examStreamName(cohort, exam.streamId) ?? '',
      exam.note,
    ])
  }

  const sheet = XLSX.utils.aoa_to_sheet(data)
  const merges: Range[] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
  ]
  sheet['!merges'] = merges
  sheet['!cols'] = [
    { wch: 18 },
    { wch: 12 },
    { wch: 8 },
    { wch: 8 },
    { wch: 32 },
    { wch: 16 },
    { wch: 22 },
    { wch: 10 },
    { wch: 14 },
    { wch: 24 },
  ]

  XLSX.utils.book_append_sheet(workbook, sheet, 'Քննագրաֆիկ')
  XLSX.writeFile(workbook, `${toFileName(`${facultyName} ${cohort.name} քննագրաֆիկ`)}.xlsx`)
}
