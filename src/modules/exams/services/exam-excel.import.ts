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
 * Թերթը կապվում է կուրսին երեք հատկանիշով՝ կուրսի անունը, ուսուցման ձևը և
 * աստիճանը (բակալավր/մագիստրատուրա)։ Աստիճանը կայքում առանձին դաշտ չէ, ուստի
 * կարդացվում է կուրսի և բաժնի անուններից։
 */
export const matchCohort = (sheet: ParsedExamSheet, cohorts: Cohort[], divisionNames: Map<string, string>): string => {
  const courseKey = normalize(sheet.courseName)
  if (!courseKey) return ''

  const candidates = cohorts.filter((cohort) => normalize(cohort.name) === courseKey)
  if (candidates.length === 0) return ''
  if (candidates.length === 1) return candidates[0]!.id

  const byStudyForm = sheet.studyForm
    ? candidates.filter((cohort) => cohort.studyForm === sheet.studyForm)
    : candidates
  const pool = byStudyForm.length > 0 ? byStudyForm : candidates
  if (pool.length === 1) return pool[0]!.id

  const isMaster = (cohort: Cohort): boolean =>
    /մագ/iu.test(`${cohort.name} ${cohort.divisionId ? (divisionNames.get(cohort.divisionId) ?? '') : ''}`)
  const byDegree = sheet.degree ? pool.filter((cohort) => isMaster(cohort) === (sheet.degree === 'master')) : pool
  return (byDegree.length > 0 ? byDegree : pool)[0]!.id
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
