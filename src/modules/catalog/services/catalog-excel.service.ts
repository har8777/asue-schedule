import { downloadBlob } from '../../common/utils/download'
import type { CatalogImportItemRow, CatalogImportRow, CatalogType } from '../catalog.types'

/**
 * Ֆակուլտետի տեղեկատուի Excel ձևանմուշները և ընթերցումը։ Ամեն կատեգորիա ունի
 * իր ձևանմուշը՝ մեկ վերնագրային տող և մեկ օրինակ։ Ֆայլում բացատները, մեծատառ/
 * փոքրատառը և սյունակների կարգը նշանակություն չունեն։
 */
export interface CatalogExcelFormat {
  /** Ձևանմուշի հիմնական սյունակի վերնագիրը։ */
  nameHeader: string
  /** Ճանաչվող վերնագրերը (փոքրատառ, առանց ավելորդ բացատների)։ */
  nameAliases: string[]
  /** Միայն լսարանների համար՝ «Հարկ» սյունակի ճանաչվող վերնագրերը (ըստ ցանկության)։ */
  floorAliases?: string[]
  example: Record<string, string>
  /** Ներբեռնվող ֆայլի անունը (kebab-case)։ */
  templateFile: string
  hint: string
}

export const CATALOG_EXCEL_FORMATS: Record<CatalogType, CatalogExcelFormat> = {
  subject: {
    nameHeader: 'Դասընթաց',
    nameAliases: ['դասընթաց', 'առարկա', 'անվանում', 'դասընթացի անվանում', 'առարկայի անվանում'],
    example: { 'Դասընթաց': 'Մենեջմենթ' },
    templateFile: 'dasentacner-dzevanmush.xlsx',
    hint: 'Սյունակը՝ Դասընթաց',
  },
  lecturer: {
    nameHeader: 'Դասախոս',
    nameAliases: ['դասախոս', 'դասախոսի անվանում', 'ազգանուն անուն', 'անվանում'],
    example: { 'Դասախոս': 'Ազգանուն Անուն' },
    templateFile: 'dasaxosner-dzevanmush.xlsx',
    hint: 'Սյունակը՝ Դասախոս',
  },
  room: {
    nameHeader: 'Լսարան',
    nameAliases: ['լսարան', 'լսարանի համար', 'սենյակ', 'անվանում'],
    floorAliases: ['հարկ', 'հարկը'],
    example: { 'Լսարան': '305', 'Հարկ': '3-րդ հարկ' },
    templateFile: 'lsaranner-dzevanmush.xlsx',
    hint: 'Սյունակները՝ Լսարան · Հարկ (ըստ ցանկության)',
  },
}

export interface ParsedCatalogRow extends CatalogImportItemRow {
  /** Ֆայլի տողի համարը (վերնագիրը՝ 1-ին)։ */
  line: number
}

export interface ParsedCatalogProblem {
  line: number
  reason: string
}

export interface ParsedCatalogDuplicate {
  line: number
  name: string
}

export interface ParsedCatalogFile {
  /** Մաքրված, ֆայլի ներսում եզակի տողերը՝ ներմուծման համար։ */
  rows: ParsedCatalogRow[]
  /** Տողեր, որոնք չեն կարդացվել (դատարկ կամ չափազանց երկար անվանում/հարկ)։ */
  problems: ParsedCatalogProblem[]
  /** Ֆայլի ներսում կրկնված տողերը (բաց են թողնվում)։ */
  duplicates: ParsedCatalogDuplicate[]
  /** Ոչ դատարկ տողերի ընդհանուր քանակը՝ ներառյալ սխալներն ու կրկնությունները։ */
  totalRows: number
}

/** Անունների համեմատման բանալին՝ նույնը, ինչ սերվերում (առանց մեծատառի և ավելորդ բացատների)։ */
export const normalizeCatalogName = (value: string): string =>
  value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hy')

const normalizeHeader = (value: string): string => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hy')

const readCell = (row: Record<string, unknown>, column: string | undefined): string =>
  column === undefined ? '' : String(row[column] ?? '').replace(/\s+/g, ' ').trim()

const findHeader = (sample: Record<string, unknown>, aliases: string[]): string | undefined => {
  for (const key of Object.keys(sample)) {
    if (aliases.includes(normalizeHeader(key))) return key
  }
  return undefined
}

const emptyParsedFile = (): ParsedCatalogFile => ({ rows: [], problems: [], duplicates: [], totalRows: 0 })

/**
 * Կարդում է օգտատիրոջ Excel ֆայլը տվյալ կատեգորիայի համար։ Վերնագիր չգտնելու
 * դեպքում նետում է հայերեն սխալ, որպեսզի օգտատերը հասկանա, թե որ սյունակն է պետք։
 */
export const parseCatalogItemsWorkbook = async (file: File, type: CatalogType): Promise<ParsedCatalogFile> => {
  const format = CATALOG_EXCEL_FORMATS[type]
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) return emptyParsedFile()

  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
  if (raw.length === 0) return emptyParsedFile()

  const nameColumn = findHeader(raw[0], format.nameAliases)
  if (nameColumn === undefined) {
    throw new Error(`Ֆայլում չկա «${format.nameHeader}» սյունակը։ Ներբեռնեք ձևանմուշը և լրացրեք ըստ նրա։`)
  }
  const floorColumn = format.floorAliases ? findHeader(raw[0], format.floorAliases) : undefined

  const result = emptyParsedFile()
  const seen = new Set<string>()

  raw.forEach((row, index) => {
    const line = index + 2
    const name = readCell(row, nameColumn)
    const floor = readCell(row, floorColumn)

    // Լրիվ դատարկ տողերը լուռ անտեսվում են՝ Excel-ում դրանք սովորական են
    if (!name && !floor) return
    result.totalRows++

    if (!name) {
      result.problems.push({ line, reason: 'Անվանումը դատարկ է' })
      return
    }
    if (name.length > 200) {
      result.problems.push({ line, reason: `«${name.slice(0, 40)}…»՝ անվանումը 200 նիշից երկար է` })
      return
    }
    if (floor.length > 60) {
      result.problems.push({ line, reason: `«${name}»՝ հարկը 60 նիշից երկար է` })
      return
    }

    const key = normalizeCatalogName(name)
    if (seen.has(key)) {
      result.duplicates.push({ line, name })
      return
    }
    seen.add(key)
    result.rows.push({ name, floor: floor || undefined, line })
  })

  return result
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
  const sheet = workbook.Sheets[CATALOG_SHEET_NAME] ?? workbook.Sheets[workbook.SheetNames[0]]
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
