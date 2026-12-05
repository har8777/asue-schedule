/**
 * Տեղեկատուի (դասախոս · դասընթաց · լսարան) Excel ֆայլի **մաքուր** վերլուծիչը՝
 * առանց `xlsx`-ի և առանց բրաուզերի։ Ստանում է բջիջների աղյուսակը և վերադարձնում
 * պատրաստի անունները։
 *
 * Սկզբունքը նույնն է, ինչ ուսումնական պլանինը. սյունակը գտնվում է **վերնագրի
 * բանալի բառով**, ոչ թե դիրքով կամ ճշգրիտ տեքստով։ Այսպես ՀՊՏՀ-ի ցանկացած
 * ներքին ցուցակ (օր.՝ ամբիոնների ակադեմիական կազմի ֆայլը՝ «Ազգանուն Անուն
 * Հայրանուն» սյունակով) կարդացվում է առանց ձեռքով ձևափոխելու։
 */

export type CatalogKind = 'subject' | 'lecturer' | 'room'

/** Վերնագրի տողը փնտրվում է ֆայլի սկզբում՝ ձևավորման տողերը բաց թողնելով։ */
export const CATALOG_HEADER_SEARCH_DEPTH = 10
export const MAX_CATALOG_NAME_LENGTH = 200
export const MAX_CATALOG_FLOOR_LENGTH = 60

/**
 * `name` — պատրաստի անուն (օր.՝ «Ազգանուն Անուն Հայրանուն», «Դասընթաց», «Լսարան»)։
 * `surname`/`given`/`patronymic` — անվան առանձին մասերը, եթե ֆայլում բաժանված են։
 * `floor` — միայն լսարանների համար։
 */
export type CatalogColumnRole = 'name' | 'surname' | 'given' | 'patronymic' | 'floor'

export interface CatalogColumns {
  name: number | null
  surname: number | null
  given: number | null
  patronymic: number | null
  floor: number | null
}

export interface ParsedCatalogRow {
  /** Excel-ի տողի համարը՝ 1-ից սկսած։ */
  line: number
  name: string
  floor?: string
}

export interface ParsedCatalogSheet {
  headerLine: number
  /** Ճանաչված սյունակի վերնագիրը՝ օգտատիրոջը ցույց տալու համար։ */
  nameHeader: string
  columns: CatalogColumns
  rows: ParsedCatalogRow[]
  problems: { line: number; reason: string }[]
  duplicates: { line: number; name: string }[]
  /** Ոչ դատարկ տողերի քանակը՝ ներառյալ սխալներն ու կրկնությունները։ */
  totalRows: number
}

export const normalizeCatalogHeader = (value: string): string =>
  String(value ?? '')
    .replace(/ /g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('hy')

/** Անունների համեմատման բանալին՝ նույնը, ինչ սերվերում։ */
export const normalizeCatalogName = (value: string): string =>
  value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hy')

const NAME_WORDS: Record<CatalogKind, string[]> = {
  subject: ['դասընթաց', 'առարկա', 'subject', 'course'],
  lecturer: ['դասախոս', 'դասավանդող', 'դասատու', 'lecturer', 'teacher'],
  room: ['լսարան', 'աուդիտոր', 'սենյակ', 'կաբինետ', 'room'],
}

/**
 * Բառեր, որոնք պարունակում են բանալի բառը, բայց **այլ բան են նշանակում**։
 * «Դասախոսություն»-ը ուսումնական պլանում դասաժամի տեսակն է (ժամերի սյունակ),
 * ոչ թե դասախոսի անունը. առանց այս բացառման պլանի ֆայլից «դասախոս» ներմուծելիս
 * ցուցակ էին ընկնում ժամերի թվերը։
 */
const EXCLUDED_WORDS: Record<CatalogKind, string[]> = {
  subject: [],
  lecturer: ['դասախոսություն'],
  room: [],
}

/** Վերնագրի տեքստը՝ առանց խաբուսիկ բառերի։ */
const withoutExcluded = (text: string, kind: CatalogKind): string =>
  EXCLUDED_WORDS[kind].reduce((rest, word) => rest.replaceAll(word, ' '), text)

/**
 * Ո՞ր սյունակն է փնտրվում՝ օգտատիրոջը ցույց տալու համար։
 *
 * **Թույլ կանոն չկա։** Վաղուց կար «անվանում» բառով բավարարվող կանոն, բայց այդ
 * բառը կա և՛ «Առարկաների անվանումը»-ում, և՛ «Ընթացիկ ստորաբաժանման անվանում»-ում,
 * ուստի ուսումնական պլանի ֆայլը ներմուծվում էր որպես դասախոսների ցանկ, իսկ
 * ակադեմիական կազմից «դասընթաց» ներմուծելիս վերցվում էին ամբիոնների անունները։
 * Այժմ ամեն ներմուծում վերցնում է **միայն իր սյունակը**։
 */
export const EXPECTED_COLUMN_LABEL: Record<CatalogKind, string> = {
  subject: '«Դասընթաց» կամ «Առարկա»',
  lecturer: '«Դասախոս» կամ «Ազգանուն Անուն»',
  room: '«Լսարան», «Աուդիտորիա», «Սենյակ» կամ «Կաբինետ»',
}

/**
 * Վերնագրի տեքստից որոշում է՝ ո՞ր դերն է սա տվյալ կատեգորիայի համար։
 * `null`՝ եթե սյունակը մեզ պետք չէ։
 */
export const classifyCatalogHeader = (raw: string, kind: CatalogKind): CatalogColumnRole | null => {
  const text = normalizeCatalogHeader(raw)
  if (!text) return null

  if (kind === 'room' && text.includes('հարկ')) return 'floor'

  if (kind === 'lecturer') {
    // «ազգանուն» և «հայրանուն» բառերն իրենց մեջ պարունակում են «անուն»-ը,
    // ուստի դրանք հանվում են նախքան «անուն»-ը փնտրելը
    const hasSurname = withoutExcluded(text, kind).includes('ազգանուն')
    const hasPatronymic = text.includes('հայրանուն')
    const rest = text.replace(/ազգանուն/g, '').replace(/հայրանուն/g, '')
    const hasGiven = rest.includes('անուն')
    const parts = Number(hasSurname) + Number(hasPatronymic) + Number(hasGiven)
    // Մեկ սյունակում երկու և ավելի մաս՝ «Ազգանուն Անուն Հայրանուն» → պատրաստի անուն
    if (parts >= 2) return 'name'
    if (parts === 1) return hasSurname ? 'surname' : hasPatronymic ? 'patronymic' : 'given'
    if (text.replace(/[.\s]/g, '') === 'աահ') return 'name'
  }

  const meaningful = withoutExcluded(text, kind)
  if (NAME_WORDS[kind].some((word) => meaningful.includes(word))) return 'name'
  return null
}

const emptyColumns = (): CatalogColumns => ({
  name: null,
  surname: null,
  given: null,
  patronymic: null,
  floor: null,
})

/** Տողի բջիջներից կազմում է սյունակների քարտեզը։ */
export const mapCatalogHeaderRow = (cells: unknown[], kind: CatalogKind): CatalogColumns => {
  const columns = emptyColumns()
  cells.forEach((cell, index) => {
    const role = classifyCatalogHeader(String(cell ?? ''), kind)
    if (role && columns[role] === null) columns[role] = index
  })
  return columns
}

const hasNameColumn = (columns: CatalogColumns): boolean =>
  columns.name !== null || columns.surname !== null || columns.given !== null || columns.patronymic !== null

/** Վերնագրի տողը՝ առաջինը, որտեղ ճանաչվում է անվան սյունակը։ */
export const findCatalogHeaderRow = (matrix: unknown[][], kind: CatalogKind): number => {
  const depth = Math.min(matrix.length, CATALOG_HEADER_SEARCH_DEPTH)
  for (let index = 0; index < depth; index += 1) {
    if (hasNameColumn(mapCatalogHeaderRow(matrix[index] ?? [], kind))) return index
  }
  return -1
}

const readCell = (row: unknown[], column: number | null): string =>
  column === null ? '' : String(row[column] ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim()

const TOTAL_WORDS = ['ընդամենը', 'ընդհանուր', 'ամփոփ', 'total']
const isTotalsRow = (name: string): boolean => {
  const text = normalizeCatalogHeader(name)
  return TOTAL_WORDS.some((word) => text === word)
}

/**
 * Կարդում է ամբողջ թերթը։ Դասախոսի անունը վերցվում է «Ազգանուն Անուն Հայրանուն»
 * սյունակից, իսկ եթե ֆայլում դրանք առանձին սյունակներ են՝ միացվում են նույն
 * հերթականությամբ։
 */
export const parseCatalogMatrix = (matrix: unknown[][], kind: CatalogKind): ParsedCatalogSheet => {
  const headerIndex = findCatalogHeaderRow(matrix, kind)
  if (headerIndex === -1) {
    throw new Error(
      `Ֆայլում չգտնվեց ${EXPECTED_COLUMN_LABEL[kind]} սյունակը։ Վերնագրի տողում պետք է լինի այդ բառերից մեկը՝ ` +
        'այլ սյունակներ (օր.՝ «Ստորաբաժանման անվանում») չեն վերցվում։',
    )
  }

  const headerCells = matrix[headerIndex] ?? []
  const columns = mapCatalogHeaderRow(headerCells, kind)
  const parts = [columns.surname, columns.given, columns.patronymic].filter(
    (column): column is number => column !== null,
  )
  const nameHeader =
    columns.name !== null
      ? String(headerCells[columns.name] ?? '').replace(/\s+/g, ' ').trim()
      : parts.map((column) => String(headerCells[column] ?? '').replace(/\s+/g, ' ').trim()).join(' ')

  const sheet: ParsedCatalogSheet = {
    headerLine: headerIndex + 1,
    nameHeader,
    columns,
    rows: [],
    problems: [],
    duplicates: [],
    totalRows: 0,
  }
  const seen = new Set<string>()
  const headerKey = normalizeCatalogName(nameHeader)

  for (let index = headerIndex + 1; index < matrix.length; index += 1) {
    const cells = matrix[index] ?? []
    const line = index + 1
    const name =
      columns.name !== null
        ? readCell(cells, columns.name)
        : parts
            .map((column) => readCell(cells, column))
            .filter(Boolean)
            .join(' ')
    const floor = readCell(cells, columns.floor)

    // Լրիվ դատարկ և ձևավորման տողերը լուռ անտեսվում են՝ Excel-ում դրանք սովորական են։
    // Տվյալ ունեցող, բայց անուն չունեցող տողը երևում է որպես սխալ, որ օգտատերը տեսնի։
    const isBlankRow = cells.every((cell) => String(cell ?? '').trim() === '')
    if (isBlankRow) continue
    // Բաժինների միջև կրկնվող վերնագիրը և «Ընդամենը» տողը տվյալ չեն
    if (name && (normalizeCatalogName(name) === headerKey || isTotalsRow(name))) continue

    sheet.totalRows += 1
    if (!name) {
      sheet.problems.push({ line, reason: 'Անվանումը դատարկ է' })
      continue
    }
    if (name.length > MAX_CATALOG_NAME_LENGTH) {
      sheet.problems.push({ line, reason: `«${name.slice(0, 40)}…»՝ անվանումը ${MAX_CATALOG_NAME_LENGTH} նիշից երկար է` })
      continue
    }
    if (floor.length > MAX_CATALOG_FLOOR_LENGTH) {
      sheet.problems.push({ line, reason: `«${name}»՝ հարկը ${MAX_CATALOG_FLOOR_LENGTH} նիշից երկար է` })
      continue
    }

    const key = normalizeCatalogName(name)
    if (seen.has(key)) {
      sheet.duplicates.push({ line, name })
      continue
    }
    seen.add(key)
    sheet.rows.push({ line, name, floor: floor || undefined })
  }

  return sheet
}
