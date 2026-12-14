import type { Range } from 'xlsx'
import { toFileName } from '../../common/utils/download'
import { DAY_KEYS, DAY_LABELS, SLOT_KEYS, type DayKey, type SlotKey } from '../../schedule/schedule.constants'
import type { SlotTime } from '../../settings/settings.types'
import { formatEntries, entriesForHours, PLAN_SEMESTERS, semesterName } from '../curriculum.constants'
import type { PlanContent, PlanSubject, SubjectUsage } from '../curriculum.types'

export interface PlanExportOptions {
  facultyName: string
  cohortName: string
  universityName: string
  content: PlanContent
  usage: SubjectUsage[]
  /** Հաստատվա՞ծ պլան է, թե սևագիր։ Գրվում է վերնագրում՝ շփոթությունից խուսափելու համար։ */
  isPublished: boolean
  /** Կայքի լռելյայն ժամերը՝ պլանում չնշվածների համար։ */
  defaultSlotTimes: Record<SlotKey, SlotTime>
}

/** «կ5» խմբի կամ ընտրովիի նշումը մեկ սյունակում։ */
export const subjectGroupLabel = (subject: PlanSubject): string => {
  const parts: string[] = []
  if (subject.group) parts.push(`խումբ ${subject.group}`)
  if (subject.isElective) parts.push('ընտրովի')
  return parts.join(', ')
}

/** Կիսամյակի առարկաները՝ անունով դասավորված։ */
export const subjectsOfSemester = (content: PlanContent, semester: number): PlanSubject[] =>
  content.subjects
    .filter((subject) => subject.semester === semester)
    .sort((a, b) => a.subject.localeCompare(b.subject, 'hy'))

/** Քանի՞ մուտք է արդեն լրացված դասացուցակում այս առարկայի համար։ */
export const usedEntriesOf = (usage: SubjectUsage[], subject: PlanSubject): number =>
  usage.find((item) => item.subject === subject.subject && item.semester === subject.semester)?.entries ?? 0

export const planDaysOf = (content: PlanContent): DayKey[] => DAY_KEYS.filter((day) => content.days.includes(day))

export const planTitle = ({ facultyName, cohortName }: PlanExportOptions): string =>
  `${facultyName} — ${cohortName} — Ուսումնական պլան`

/**
 * Ուսումնական պլանը Excel-ով՝ երկու թերթով։
 *
 * Առաջինը դասընթացներն են՝ ըստ կիսամյակների, ժամաքանակով և շաբաթական
 * մուտքերով (ժամաքանակ / 32), երկրորդը՝ օրերն ու դասաժամերը։ Ֆայլը
 * աշխատանքային փաստաթուղթ է, ուստի սյուները նույնն են, ինչ էկրանին։
 */
export const downloadPlanExcel = async (options: PlanExportOptions): Promise<void> => {
  const XLSX = await import('xlsx')
  const { facultyName, cohortName, universityName, content, usage, isPublished } = options
  const workbook = XLSX.utils.book_new()

  // ── Թերթ 1՝ դասընթացներ ──────────────────────────────────────────
  const rows: (string | number)[][] = [
    ['ՈՒՍՈՒՄՆԱԿԱՆ ՊԼԱՆ'],
    [universityName],
    [`${facultyName} — ${cohortName}`],
    [isPublished ? 'Հաստատված պլան' : 'Սևագիր (դեռ հաստատված չէ)'],
    [],
  ]
  const merges: Range[] = [0, 1, 2, 3].map((row) => ({ s: { r: row, c: 0 }, e: { r: row, c: 5 } }))

  for (const semester of PLAN_SEMESTERS) {
    const subjects = subjectsOfSemester(content, semester)
    if (subjects.length === 0) continue

    merges.push({ s: { r: rows.length, c: 0 }, e: { r: rows.length, c: 5 } })
    rows.push([semesterName(semester)])
    rows.push(['№', 'Առարկա', 'Ժամաքանակ', 'Շաբաթական մուտք', 'Նշում', 'Լրացված մուտք'])

    subjects.forEach((subject, index) => {
      rows.push([
        index + 1,
        subject.subject,
        subject.hours,
        formatEntries(entriesForHours(subject.hours)),
        subjectGroupLabel(subject),
        formatEntries(usedEntriesOf(usage, subject)),
      ])
    })

    const totalHours = subjects.reduce((sum, subject) => sum + subject.hours, 0)
    rows.push(['', 'Ընդամենը', totalHours, formatEntries(entriesForHours(totalHours)), '', ''])
    rows.push([])
  }

  if (content.subjects.length === 0) rows.push(['Պլանում դասընթացներ դեռ չկան'])

  const sheet = XLSX.utils.aoa_to_sheet(rows)
  sheet['!cols'] = [{ wch: 5 }, { wch: 46 }, { wch: 12 }, { wch: 18 }, { wch: 18 }, { wch: 16 }]
  sheet['!merges'] = merges
  XLSX.utils.book_append_sheet(workbook, sheet, 'Դասընթացներ')

  // ── Թերթ 2՝ օրեր և ժամեր ─────────────────────────────────────────
  const days = planDaysOf(content)
  const gridRows: (string | number)[][] = [
    ['ՕՐԵՐ ԵՎ ԴԱՍԱԺԱՄԵՐ'],
    [`${facultyName} — ${cohortName}`],
    [],
    ['Օր', 'Առաջին դասաժամը'],
  ]
  for (const day of days) {
    gridRows.push([DAY_LABELS[day], content.daySlotStart[day] ?? SLOT_KEYS[0]])
  }
  if (days.length === 0) gridRows.push(['Օրեր նշված չեն', ''])

  gridRows.push([], ['Դասաժամ', 'Սկիզբ', 'Ավարտ'])
  for (const slot of SLOT_KEYS) {
    const time = content.slotTimes[slot] ?? options.defaultSlotTimes[slot]
    if (!time) continue
    gridRows.push([slot, time.start, time.end])
  }

  const gridSheet = XLSX.utils.aoa_to_sheet(gridRows)
  gridSheet['!cols'] = [{ wch: 18 }, { wch: 18 }, { wch: 14 }]
  gridSheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 2 } },
  ]
  XLSX.utils.book_append_sheet(workbook, gridSheet, 'Օրեր և ժամեր')

  XLSX.writeFile(workbook, `${toFileName(planTitle(options))}.xlsx`)
}
