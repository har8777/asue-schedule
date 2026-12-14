import { SUGGESTED_HOURS } from '../curriculum.constants'
import type { PlanImportRow } from '../curriculum.types'
import {
  parsePlanMatrix,
  type ParsedPlanRow,
  type ParsedPlanSheet,
  type PlanSemester,
} from './plan-excel.parser'

/**
 * Ուսումնական պլանի Excel ֆայլի ընթերցումը։ Սյունակները ճանաչվում են **վերնագրի
 * տեքստով**, ոչ թե դիրքով (տես «ՊԼԱՆԻ-ՆԵՐՄՈՒԾՄԱՆ-ՍԽԵՄԱ.md»)՝
 *
 * - առարկան՝ «Առարկաների անվանումը», «Դասընթաց», «Դասընթացի անվանում» …
 * - ժամերը՝ «Տարեկան ժամերի քանակը …», «Ժամերի քանակը 1-ին կիսամյակում»,
 *   «Ժամերի քանակը 2-րդ կիսամյակում», հին ձևանմուշի «Ժամաքանակ»։
 *
 * Այսպես ՀՊՏՀ-ի իրական պլանի ցանկացած նոր ֆայլ կարդացվում է առանց կոդը փոխելու։
 */
export const PLAN_SHEET_NAME = 'Ուսումնական պլան'

export type { ParsedPlanRow, ParsedPlanSheet, PlanSemester }

export interface ParsedPlanFile extends ParsedPlanSheet {
  /** Ֆայլի անունը՝ նախադիտման համար։ */
  fileName: string
  /** Ներմուծվող տողերը՝ արդեն կուրսին կապված։ */
  rowsForImport: PlanImportRow[]
  cohortLabels: string[]
}

/** Բջիջների աղյուսակ՝ առանց վերնագրերի ենթադրության (վերնագրի տողը գտնում է վերլուծիչը)։ */
const sheetToMatrix = (XLSX: typeof import('xlsx'), sheet: unknown): unknown[][] =>
  XLSX.utils.sheet_to_json<unknown[]>(sheet as never, { header: 1, defval: '', blankrows: true })

/**
 * Կարդում է ֆայլը՝ **երկու կիսամյակն էլ միանգամից**։ Ֆակուլտետն ու կուրսը սովորաբար
 * ֆայլում չկան և վերցվում են էջից (`fallback`)։ Հին ձևանմուշի՝ «Ֆակուլտետ»/«Կուրս»
 * սյունակներով ֆայլերը շարունակում են աշխատել ինչպես առաջ։
 */
export const parsePlanWorkbook = async (
  file: File,
  fallback?: { cohortId: string; label: string },
): Promise<ParsedPlanFile> => {
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const sheet = workbook.Sheets[PLAN_SHEET_NAME] ?? workbook.Sheets[workbook.SheetNames[0] ?? '_']
  if (!sheet) throw new Error('Ֆայլում թերթ չգտնվեց։')

  const parsed = parsePlanMatrix(sheetToMatrix(XLSX, sheet))
  if (!parsed.hasCohortColumns && fallback === undefined) {
    throw new Error('Ընտրեք կուրսը, կամ ֆայլում ավելացրեք «Ֆակուլտետ» և «Կուրս» սյունակները։')
  }

  const labels = new Set<string>()
  const rowsForImport: PlanImportRow[] = parsed.rows.map((row) => {
    if (parsed.hasCohortColumns && row.facultyName && row.cohortName) {
      labels.add(`${row.facultyName} — ${row.cohortName}`)
      return {
        facultyName: row.facultyName,
        cohortName: row.cohortName,
        subject: row.subject,
        hours: row.hours,
        semester: row.semester,
        line: row.line,
        ...(row.assessment ? { assessment: row.assessment } : {}),
      }
    }
    if (fallback) labels.add(fallback.label)
    return {
      cohortId: fallback?.cohortId,
      subject: row.subject,
      hours: row.hours,
      semester: row.semester,
      line: row.line,
      // «Քննություն» / «Ստուգարք»՝ հաստատումից հետո առարկան հայտնվում է քննագրաֆիկում
      ...(row.assessment ? { assessment: row.assessment } : {}),
    }
  })

  return { ...parsed, fileName: file.name, rowsForImport, cohortLabels: [...labels] }
}

/**
 * Ներբեռնում է ձևանմուշը՝ ՀՊՏՀ-ի իրական պլանի սյունակներով։ Առաջին թերթում՝ տվյալները,
 * երկրորդում՝ կարճ բացատրություն ժամահաշվարկի մասին։
 */
export const downloadPlanTemplate = async (options: {
  facultyName: string
  cohortNames: string[]
  subjects: string[]
}): Promise<void> => {
  const XLSX = await import('xlsx')
  const examples = options.subjects.length > 0 ? options.subjects.slice(0, 4) : ['Մենեջմենթ', 'Մարքեթինգ', 'Հայոց լեզու']

  const sheet = XLSX.utils.json_to_sheet(
    examples.map((subject, index) => {
      const hours = SUGGESTED_HOURS[index % 3] ?? 32
      const inFirst = index % 2 === 0
      return {
        'Առարկաների անվանումը': subject,
        'Տարեկան ժամերի քանակը ըստ առկա ուս պլանի': hours,
        'Ժամերի քանակը 1-ին կիսամյակում': inFirst ? hours : '',
        'Ժամերի քանակը 2-րդ կիսամյակում': inFirst ? '' : hours,
      }
    }),
  )
  sheet['!cols'] = [{ wch: 52 }, { wch: 18 }, { wch: 18 }, { wch: 18 }]

  const help = XLSX.utils.aoa_to_sheet([
    ['Ինչպես լրացնել'],
    [''],
    ['1. «Առարկաների անվանումը» սյունակը պարտադիր է — անունները գրվում են այնպես, ինչպես պլանում են։'],
    ['2. Ժամերի սյունակներից բավական է գոնե մեկը. ներմուծման պահին ընտրում եք կիսամյակը։'],
    ['3. Սյունակների հերթականությունը և թաքցված սյունակները նշանակություն չունեն — ճանաչվում է վերնագրի տեքստով։'],
    ['4. Ֆակուլտետն ու կուրսը ֆայլում պետք չեն — ընտրվում են կայքի էջից։'],
    ['5. Ժամ չունեցող տողերը նույնպես ներմուծվում են՝ 0 ժամով (օր.՝ այլընտրանքային օտար լեզուները)։'],
    ['6. «Ընդամենը» տողը բաց է թողնվում, բայց օգտագործվում է ստուգման համար։'],
    [''],
    ['Ժամահաշվարկ. կիսամյակը 16 շաբաթ է, մեկ մուտքը՝ 2 լսարանային ժամ'],
    ['Ժամաքանակ', 'Շաբաթական մուտք'],
    [16, '0,5 (համարիչ/հայտարար)'],
    [32, '1'],
    [48, '1,5'],
    [64, '2'],
    [80, '2,5'],
    [''],
    ['Ներմուծված դասընթացները մնում են սևագրում՝ մինչև «Հաստատել» սեղմելը ոչ ոք չի տեսնում։'],
  ])
  help['!cols'] = [{ wch: 104 }, { wch: 26 }]

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, PLAN_SHEET_NAME)
  XLSX.utils.book_append_sheet(workbook, help, 'Բացատրություն')
  XLSX.writeFile(workbook, 'usumnakan-plan-dzevanmush.xlsx')
}
