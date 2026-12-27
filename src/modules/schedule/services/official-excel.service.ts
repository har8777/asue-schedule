import type { Range, WorkSheet } from 'xlsx'
import type { PublicSettings } from '../../settings/settings.types'
import { toFileName } from '../../common/utils/download'
import { buildOfficialRows, collectSlots, formatDate } from '../schedule.calendar'
import { subjectWithoutGroup } from '../../curriculum/curriculum.utils'
import { DAY_KEYS, DAY_LABELS, type DayKey, type SlotKey } from '../schedule.constants'
import { getDaySlots, resolveSlotLabel } from '../schedule.utils'
import { alignedRows } from '../lesson-rows'
import { buildDocumentSubtitle } from '../schedule.official'
import type { Cohort, CohortStream, Lesson } from '../schedule.types'

export type XLSXModule = typeof import('xlsx')

export interface OfficialSheetSource {
  cohort: Cohort
  lessons: Map<string, Lesson>
  facultyName: string
  /** Ֆակուլտետի դեկանը՝ ստորագրության երկրորդ տողում։ */
  deanName?: string
  /** Այս թերթի հոսքը։ */
  stream: CohortStream
}

export interface OfficialExcelOptions {
  cohort: Cohort
  lessons: Map<string, Lesson>
  settings: PublicSettings
  facultyName: string
  /** Ֆակուլտետի դեկանը՝ ստորագրության երկրորդ տողում։ */
  deanName?: string
  /** Եթե տրված է՝ արտահանվում է միայն այս հոսքի թերթը։ */
  streamId?: string
}

/** Մեկ կուրս × հոսք՝ մեկ թերթով, զանգվածային արտահանման համար։ */
export interface ScheduleExcelItem {
  facultyName: string
  deanName?: string
  cohort: Cohort
  lessons: Map<string, Lesson>
  /** Եթե տրված է՝ միայն այս հոսքի թերթերը։ */
  streamId?: string
}

/** Excel-ում թերթի անունը չի կարող ունենալ այս նիշերը և լինել 31-ից երկար։ */
const sheetName = (value: string): string => {
  const cleaned = value
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31)
    .trim()
  return cleaned || 'Թերթ'
}

/** Կրկնվող անունների համար ավելացնում է « (2)», « (3)» …՝ պահպանելով 31 նիշը։ */
const uniqueSheetName = (base: string, used: Set<string>): string => {
  let name = base
  let index = 2
  while (used.has(name.toLocaleLowerCase('hy'))) {
    const suffix = ` (${index})`
    name = `${base.slice(0, 31 - suffix.length).trimEnd()}${suffix}`
    index += 1
  }
  used.add(name.toLocaleLowerCase('hy'))
  return name
}

/**
 * «Ժամ»-ի գրվածքը Excel-ի սյունակի վերնագրում։ Այստեղ վերնագիրը մեկն է բոլոր
 * օրերի համար, ուստի ձեռքով փոխված ժամը (օր.՝ «16:00–17:20») դրվում է միայն
 * այն դեպքում, երբ այդ դասաժամն ունեցող բոլոր օրերում այն նույնն է. այլապես՝
 * դասաժամի համարը։
 */
const excelSlotLabel = (cohort: Cohort, rowDays: string[], slot: SlotKey): string => {
  const days = [...new Set(rowDays)].filter((day) =>
    (DAY_KEYS as readonly string[]).includes(day) ? getDaySlots(cohort.settings, day as DayKey).includes(slot) : true,
  )
  const labels = new Set(days.map((day) => resolveSlotLabel(cohort.settings, day, slot)))
  const [only] = labels
  return labels.size === 1 && only ? only : slot
}

/**
 * Կառուցում է պաշտոնական ձևաչափի մեկ թերթ՝ տրված կուրսի մեկ հոսքի համար։
 * Կառուցվածքը կրկնում է ՀՊՏՀ-ի դասացուցակը՝ շաբաթներ, ամսաթվեր և դասաժամեր՝
 * Առարկա / Դասախոս / Լսարան ենթասյունակներով։
 */
export const buildOfficialSheet = (
  XLSX: XLSXModule,
  { cohort, lessons, facultyName, deanName, stream }: OfficialSheetSource,
  settings: PublicSettings,
): { name: string; sheet: WorkSheet } => {
  const slots = collectSlots(cohort, lessons)
  const rows = buildOfficialRows({ cohort, lessons, streamId: stream.id, settings, slots })
  const data: (string | number)[][] = []

  // Գլխամասը՝ ինչպես թղթային նմուշում. «ԴԱՍԱՑՈՒՑԱԿ» և նույն ենթավերնագիրը,
  // ինչ էկրանին ու PDF-ում (ֆակուլտետ/կուրս առանձին տողեր չեն ավելացվում)
  data.push(['ԴԱՍԱՑՈՒՑԱԿ'])
  data.push([buildDocumentSubtitle({ facultyName, settings, cohort, streamName: stream.name })])
  data.push([])

  // Վերնագրի երեք տող՝ ինչպես պաշտոնական ձևում
  const slotHeader: string[] = ['Շաբաթներ', 'Օրեր']
  const fieldHeader: string[] = ['', '']
  slots.forEach((slot) => {
    slotHeader.push(excelSlotLabel(cohort, rows.map((row) => row.day), slot), '', '')
    fieldHeader.push('Առարկա', 'Դասախոս', 'Լսարան')
  })
  const headerRowIndex = data.length
  data.push(slotHeader)
  data.push(fieldHeader)
  data.push(['1', '2', ...slots.flatMap((_, index) => [`${index * 3 + 3}`, `${index * 3 + 4}`, `${index * 3 + 5}`])])

  const firstDataRow = data.length
  rows.forEach((row) => {
    const line: string[] = [
      row.weekRowSpan > 0 ? String(row.week) : '',
      row.date ? formatDate(row.date) : (DAY_LABELS[row.day as DayKey] ?? row.day),
    ]
    row.cells.forEach((cell) => {
      // «/կN» կոդը ցուցակի համար է, ձևաթղթում երևում է մաքուր անունը
      // Լսարանը՝ իր դասախոսի տողում, ինչպես պատուհանում
      const rows = cell.part ? alignedRows(cell.part) : []
      line.push(
        cell.part?.subject ? subjectWithoutGroup(cell.part.subject) : '',
        rows.map((row) => row.lecturer).join('\n').trimEnd(),
        rows.map((row) => row.room).join('\n').trimEnd(),
      )
    })
    data.push(line)
  })

  // Ստորագրողները՝ նույնը, ինչ փաստաթղթի ներքևում
  data.push([])
  data.push([`${settings.partTimeHeadLabel}՝`, '', settings.partTimeHeadName])
  data.push([`${facultyName}ի դեկան՝`, '', deanName ?? ''])

  const sheet = XLSX.utils.aoa_to_sheet(data)
  const merges: Range[] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 1 + slots.length * 3 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 1 + slots.length * 3 } },
    { s: { r: headerRowIndex, c: 0 }, e: { r: headerRowIndex + 1, c: 0 } },
    { s: { r: headerRowIndex, c: 1 }, e: { r: headerRowIndex + 1, c: 1 } },
    ...slots.map((_, index) => ({
      s: { r: headerRowIndex, c: 2 + index * 3 },
      e: { r: headerRowIndex, c: 4 + index * 3 },
    })),
  ]
  // Շաբաթի համարը միավորվում է իր օրերի վրա
  rows.forEach((row, index) => {
    if (row.weekRowSpan > 1) {
      merges.push({
        s: { r: firstDataRow + index, c: 0 },
        e: { r: firstDataRow + index + row.weekRowSpan - 1, c: 0 },
      })
    }
  })
  sheet['!merges'] = merges
  sheet['!cols'] = [{ wch: 10 }, { wch: 13 }, ...slots.flatMap(() => [{ wch: 26 }, { wch: 22 }, { wch: 9 }])]

  return { name: sheetName(`${cohort.name} ${stream.name}`), sheet }
}

/**
 * Արտահանում է պաշտոնական ձևաչափով Excel ֆայլ՝ յուրաքանչյուր հոսքի համար առանձին
 * թերթ։ Երբ տրված է `streamId`, գրվում է միայն այդ հոսքի թերթը։
 */
export const downloadOfficialExcel = async ({
  cohort,
  lessons,
  settings,
  facultyName,
  deanName,
  streamId,
}: OfficialExcelOptions): Promise<void> => {
  const XLSX = await import('xlsx')
  const streams = streamId
    ? cohort.settings.streams.filter((stream) => stream.id === streamId)
    : cohort.settings.streams
  if (streams.length === 0) return

  const workbook = XLSX.utils.book_new()
  const usedNames = new Set<string>()
  streams.forEach((stream) => {
    const { name, sheet } = buildOfficialSheet(XLSX, { cohort, lessons, facultyName, deanName, stream }, settings)
    XLSX.utils.book_append_sheet(workbook, sheet, uniqueSheetName(name, usedNames))
  })

  const streamSuffix = streamId && streams[0] ? ` ${streams[0].name}` : ''
  XLSX.writeFile(workbook, `${toFileName(`${facultyName} ${cohort.name}${streamSuffix}`)}.xlsx`)
}

/**
 * Զանգվածային արտահանում՝ մեկ թերթ յուրաքանչյուր կուրս × հոսքի համար (ամբողջ
 * ֆակուլտետը կամ բոլոր ֆակուլտետները)։ Վերադարձնում է գրված թերթերի քանակը,
 * 0՝ եթե ոչինչ չկար արտահանելու։
 */
export const downloadSchedulesExcel = async (
  items: readonly ScheduleExcelItem[],
  settings: PublicSettings,
  fileName: string,
): Promise<number> => {
  const XLSX = await import('xlsx')
  const workbook = XLSX.utils.book_new()
  const usedNames = new Set<string>()

  items.forEach((item) => {
    const streams = item.streamId
      ? item.cohort.settings.streams.filter((stream) => stream.id === item.streamId)
      : item.cohort.settings.streams
    streams.forEach((stream) => {
      const { name, sheet } = buildOfficialSheet(
        XLSX,
        {
          cohort: item.cohort,
          lessons: item.lessons,
          facultyName: item.facultyName,
          deanName: item.deanName,
          stream,
        },
        settings,
      )
      XLSX.utils.book_append_sheet(workbook, sheet, uniqueSheetName(name, usedNames))
    })
  })

  if (workbook.SheetNames.length === 0) return 0
  XLSX.writeFile(workbook, `${toFileName(fileName)}.xlsx`)
  return workbook.SheetNames.length
}
