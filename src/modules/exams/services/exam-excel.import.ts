import type { Cohort } from '../../schedule/schedule.types'
import {
  parseExamSheet,
  type ExamCellGrid,
  type ParsedExamRow,
  type ParsedExamSheet,
} from './exam-excel.parser'

/**
 * Պաշտոնական քննագրաֆիկի Excel ֆայլի ընթերցումը բրաուզերում։ `xlsx`-ը բեռնվում
 * է միայն ներմուծման պահին (dynamic import), որպեսզի կայքի սկզբնական բեռնումը
 * չծանրանա։
 *
 * Մեկ ֆայլը մեկ ֆակուլտետի է, ամեն թերթը՝ մեկ կուրսի («Առկա բակ. 1-ին կուրս»)։
 * Թերթը կուրսին կապվում է ինքնաշխատ, բայց կապը երևում է նախադիտման մեջ և
 * կարելի է ձեռքով ուղղել՝ նախքան հաստատելը։
 */

export interface ExamImportSheetPreview extends ParsedExamSheet {
  /** Ընտրված կուրսը. դատարկ՝ թերթը բաց է թողնվելու։ */
  cohortId: string
  /** Ինքնաշխատ համընկեցումը հաջողվե՞ց։ */
  isMatched: boolean
}

export interface ParsedExamWorkbook {
  fileName: string
  sheets: ExamImportSheetPreview[]
  totalRows: number
  totalProblems: number
}

/** Համեմատությունը՝ առանց բացատների, կետերի և մեծատառերի։ */
const normalize = (value: string): string => value.toLowerCase().replace(/[\s.]+/g, ' ').trim()

/**
 * Թերթը կապվում է կուրսին երեք հատկանիշով՝ ուսուցման ձևը, աստիճանը
 * (բակալավր/մագիստրատուրա) և կուրսի անունը։
 *
 * Ուսուցման ձևը և աստիճանը **պարտադիր** են. կայքում կուրսերը կոչվում են
 * «Հեռակա 1-ին կուրս», իսկ թերթում՝ «Հեռակա բակ. 1-ին կուրս», ուստի միայն
 * անունով համեմատելիս հեռակա թերթը կընկներ առկա «1-ին կուրս» էջի մեջ։
 * Երբ վստահ համընկեցում չկա, վերադարձվում է դատարկ՝ էջը ընտրվում է ձեռքով։
 */
export const matchCohort = (sheet: ParsedExamSheet, cohorts: Cohort[], divisionNames: Map<string, string>): string => {
  const isMaster = (cohort: Cohort): boolean =>
    /մագ/iu.test(`${cohort.name} ${cohort.divisionId ? (divisionNames.get(cohort.divisionId) ?? '') : ''}`)

  let pool = sheet.studyForm ? cohorts.filter((cohort) => cohort.studyForm === sheet.studyForm) : [...cohorts]
  if (sheet.degree) pool = pool.filter((cohort) => isMaster(cohort) === (sheet.degree === 'master'))
  if (pool.length === 0) return ''

  const courseKey = normalize(sheet.courseName)
  if (courseKey) {
    const exact = pool.filter((cohort) => normalize(cohort.name) === courseKey)
    if (exact.length === 1) return exact[0]!.id

    // «Հեռակա 1-ին կուրս» պարունակում է «1-ին կուրս»-ը. ամենակարճը ամենաքիչ
    // ավելորդ բառ ունեցողն է, ուստի ամենահարմարը
    const contains = pool.filter((cohort) => normalize(cohort.name).includes(courseKey))
    if (contains.length > 0) return [...contains].sort((a, b) => a.name.length - b.name.length)[0]!.id
  }

  // Մագիստրատուրան հաճախ մեկ էջ է՝ առանց կուրսի համարի («Հեռակա մագիստրատուրա»)
  if (sheet.degree === 'master' && pool.length === 1) return pool[0]!.id
  return ''
}

/** Կարդում է ամբողջ ֆայլը՝ բոլոր թերթերով։ */
export const parseExamWorkbook = async (
  file: File,
  cohorts: Cohort[],
  divisionNames: Map<string, string>,
): Promise<ParsedExamWorkbook> => {
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })

  const sheets: ExamImportSheetPreview[] = workbook.SheetNames.map((sheetName) => {
    const raw = workbook.Sheets[sheetName]
    const grid = (
      raw ? XLSX.utils.sheet_to_json(raw as never, { header: 1, defval: '', blankrows: true }) : []
    ) as ExamCellGrid
    const parsed = parseExamSheet(sheetName, grid)
    const cohortId = matchCohort(parsed, cohorts, divisionNames)
    return { ...parsed, cohortId, isMatched: Boolean(cohortId) }
  })

  return {
    fileName: file.name,
    sheets,
    totalRows: sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0),
    totalProblems: sheets.reduce((sum, sheet) => sum + sheet.problems.length, 0),
  }
}

/** Վերլուծված տողը՝ սերվերին ուղարկելու ձևով։ */
export const toImportRow = (row: ParsedExamRow) => ({
  stream: row.stream,
  group: row.group,
  kind: row.kind,
  subject: row.subject,
  lecturer: row.lecturer,
  assistant: row.assistant,
  assistant2: row.assistant2,
  date: row.date,
  startTime: row.startTime,
  retake1Date: row.retake1Date,
  retake1Time: row.retake1Time,
  retake2Date: row.retake2Date,
  retake2Time: row.retake2Time,
  form: row.form,
})
