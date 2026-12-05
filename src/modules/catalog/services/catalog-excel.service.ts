import { downloadBlob } from '../../common/utils/download'
import type { CatalogImportRow, CatalogType } from '../catalog.types'
import {
  normalizeCatalogName,
  parseCatalogMatrix,
  type ParsedCatalogRow,
  type ParsedCatalogSheet,
} from './catalog-excel.parser'

/**
 * Ֆակուլտետի տեղեկատուի Excel ձևանմուշները և ընթերցումը։ Ամեն կատեգորիա ունի
 * իր ձևանմուշը՝ մեկ վերնագրային տող և մեկ օրինակ։ Ֆայլում բացատները, մեծատառ/
 * փոքրատառը և սյունակների կարգը նշանակություն չունեն։
 */
export interface CatalogExcelFormat {
  /** Ձևանմուշի հիմնական սյունակի վերնագիրը։ */
  nameHeader: string
  example: Record<string, string>
  /** Ներբեռնվող ֆայլի անունը (kebab-case)։ */
  templateFile: string
  hint: string
}

export const CATALOG_EXCEL_FORMATS: Record<CatalogType, CatalogExcelFormat> = {
  subject: {
    nameHeader: 'Դասընթաց',
    example: { 'Դասընթաց': 'Մենեջմենթ' },
    templateFile: 'dasentacner-dzevanmush.xlsx',
    hint: 'Սյունակը ճանաչվում է «Դասընթաց» կամ «Առարկա» բառով',
  },
  lecturer: {
    nameHeader: 'Դասախոս',
    example: { 'Ազգանուն Անուն Հայրանուն': 'Խալաթյան Անի Սարգսի' },
    templateFile: 'dasaxosner-dzevanmush.xlsx',
    hint: 'Սյունակը ճանաչվում է «Դասախոս» կամ «Ազգանուն Անուն Հայրանուն» բառերով',
  },
  room: {
    nameHeader: 'Լսարան',
    example: { 'Լսարան': '305', 'Հարկ': '3-րդ հարկ' },
    templateFile: 'lsaranner-dzevanmush.xlsx',
    hint: 'Սյունակը ճանաչվում է «Լսարան» բառով · «Հարկ»-ը ըստ ցանկության',
  },
}

export interface ParsedCatalogFile extends ParsedCatalogSheet {
  fileName: string
}

export type { ParsedCatalogRow, ParsedCatalogSheet }
export { normalizeCatalogName }

/**
 * Կարդում է օգտատիրոջ Excel ֆայլը տվյալ կատեգորիայի համար։ Սյունակը ճանաչվում է
 * վերնագրի բանալի բառով (տես `catalog-excel.parser.ts`), ուստի ՀՊՏՀ-ի ներքին
 * ցուցակները աշխատում են առանց ձեռքով ձևափոխելու. վերնագրի տողը կարող է ֆայլի
 * առաջին տողը չլինել, ավելորդ սյունակները անտեսվում են։
 */
export const parseCatalogItemsWorkbook = async (file: File, type: CatalogType): Promise<ParsedCatalogFile> => {
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const sheet = workbook.Sheets[workbook.SheetNames[0] ?? '_']
  if (!sheet) throw new Error('Ֆայլում թերթ չգտնվեց։')

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet as never, {
    header: 1,
    defval: '',
    blankrows: true,
  })
  return { ...parseCatalogMatrix(matrix, type), fileName: file.name }
}

/** Ներբեռնում է կատեգորիայի ձևանմուշը՝ մեկ վերնագրային տողով և մեկ օրինակով։ */
export const downloadCatalogItemsTemplate = async (type: CatalogType): Promise<void> => {
  const format = CATALOG_EXCEL_FORMATS[type]
  const XLSX = await import('xlsx')
  const sheet = XLSX.utils.json_to_sheet([format.example])
  sheet['!cols'] = Object.keys(format.example).map((header) => ({ wch: header === 'Հարկ' ? 18 : 40 }))

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, format.nameHeader)
  const data = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' })
  downloadBlob(
    new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    format.templateFile,
  )
}

/**
 * Հին «ընդհանուր բազայի» ձևաչափը (ֆակուլտետ · տեսակ · անվանում · հարկ)։
 * Պահվում է «Տեղեկատու» էջի գերտերային ներմուծման համար։
 */
export const CATALOG_SHEET_NAME = 'Ընդհանուր բազա'

const TYPE_BY_LABEL: Record<string, CatalogType> = {
  'Դասընթաց': 'subject',
  'Առարկա': 'subject',
  'Դասախոս': 'lecturer',
  'Լսարան': 'room',
}

export const parseCatalogWorkbook = async (file: File): Promise<CatalogImportRow[]> => {
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const sheet = workbook.Sheets[CATALOG_SHEET_NAME] ?? workbook.Sheets[workbook.SheetNames[0] ?? '_']
  if (!sheet) return []

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet)
  return rows.flatMap((row) => {
    const facultyName = String(row['Ֆակուլտետ'] ?? '').trim()
    const type = TYPE_BY_LABEL[String(row['Տեսակ'] ?? '').trim()]
    const name = String(row['Անվանում'] ?? '').trim()
    const floor = String(row['Հարկ'] ?? '').trim()
    return facultyName && type && name ? [{ facultyName, type, name, floor: floor || undefined }] : []
  })
}

export const downloadCatalogTemplate = async (facultyNames: string[]): Promise<void> => {
  const XLSX = await import('xlsx')
  const example = facultyNames[0] ?? 'Կառավարման ֆակուլտետ'
  const sheet = XLSX.utils.json_to_sheet([
    { 'Ֆակուլտետ': example, 'Տեսակ': 'Դասընթաց', 'Անվանում': 'Մենեջմենթ', 'Հարկ': '' },
    { 'Ֆակուլտետ': example, 'Տեսակ': 'Դասախոս', 'Անվանում': 'Ազգանուն Անուն', 'Հարկ': '' },
    { 'Ֆակուլտետ': example, 'Տեսակ': 'Լսարան', 'Անվանում': '305', 'Հարկ': '3-րդ հարկ' },
  ])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, CATALOG_SHEET_NAME)
  XLSX.writeFile(workbook, 'tegekatu-dzevanmush.xlsx')
}
