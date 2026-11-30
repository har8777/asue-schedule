/**
 * ՀՊՏՀ-ի ուսումնական պլանի Excel ֆայլի **մաքուր** վերլուծիչը՝ առանց `xlsx`-ի և
 * առանց բրաուզերի։ Ստանում է բջիջների աղյուսակը (տողեր × սյունակներ) և վերադարձնում
 * պատրաստի տողերը։ Առանձնացված է, որպեսզի կանոնները հնարավոր լինի ստուգել թեստով։
 *
 * Սխեման նկարագրված է նախագծի «ՊԼԱՆԻ-ՆԵՐՄՈՒԾՄԱՆ-ՍԽԵՄԱ.md» փաստաթղթում։
 * Հիմնական սկզբունքը՝ սյունակները գտնվում են **վերնագրի տեքստով**, ոչ թե դիրքով,
 * ուստի նույն ձևաչափի ցանկացած նոր ֆայլ կարդացվում է առանց կոդը փոխելու։
 */

/** Ո՞ր կիսամյակի ժամերն են ներմուծվում։ */
export type PlanSemester = 'first' | 'second'

/** Ժամաքանակի սահմանները՝ նույնը, ինչ սերվերում։ */
export const MAX_IMPORT_HOURS = 320
/** Վերնագիրը փնտրվում է ֆայլի առաջին տողերում՝ ձևավորման տողերը բաց թողնելով։ */
export const HEADER_SEARCH_DEPTH = 10

export interface PlanHeaderColumns {
  subject: number
  year: number | null
  sem1: number | null
  sem2: number | null
  /** Հին ձևանմուշի «Ժամաքանակ» սյունակը։ */
  generic: number | null
  faculty: number | null
  cohort: number | null
}

export type PlanRowStatus = 'ready' | 'zero'

export interface ParsedPlanRow {
  /** Excel-ի տողի համարը՝ 1-ից սկսած։ */
  line: number
  subject: string
  facultyName: string
  cohortName: string
  hoursYear: number | null
  hoursSem1: number | null
  hoursSem2: number | null
  /** Ընտրված կիսամյակի ժամաքանակը։ Դատարկ սյունակի դեպքում՝ 0։ */
  hours: number
  status: PlanRowStatus
}

export interface ParsedPlanSheet {
  headerLine: number
  columns: PlanHeaderColumns
  rows: ParsedPlanRow[]
  /** Տողեր, որոնք կարդալ չհաջողվեց (ժամը թիվ չէ, դուրս է սահմաններից)։ */
  problems: { row: number; reason: string }[]
  /** Զգուշացումներ՝ ներմուծմանը չեն խանգարում։ */
  warnings: string[]
  /** Ֆայլի «Ընդամենը» տողում նշված ժամերը՝ ընտրված կիսամյակի սյունակից։ */
  fileTotal: number | null
  hasSemesterColumns: boolean
  hasCohortColumns: boolean
}

export const normalizeHeader = (value: string): string =>
  String(value ?? '')
    .replace(/ /g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('hy')

/** Վերնագրի տեքստից որոշում է՝ ո՞ր դաշտն է սա։ `null`՝ եթե սյունակը մեզ պետք չէ։ */
export const classifyHeader = (raw: string): keyof PlanHeaderColumns | null => {
  const text = normalizeHeader(raw)
  if (!text) return null

  if (text.includes('առարկա') || text.includes('դասընթաց')) return 'subject'
  if (text.includes('ֆակուլտետ')) return 'faculty'
  if (text.includes('կուրս')) return 'cohort'

  if (!text.includes('ժամ')) return null
  if (text.includes('կիսամյակ')) {
    // «1-ին», «2-րդ», «առաջին», «երկրորդ» — կարգային համարն ավելի հուսալի է, քան պարզ թվանշանը
    const ordinal = text.match(/([12])\s*-?\s*(ին|րդ)/)
    if (ordinal) return ordinal[1] === '1' ? 'sem1' : 'sem2'
    if (text.includes('երկրորդ')) return 'sem2'
    if (text.includes('առաջին')) return 'sem1'
    if (text.includes('2')) return 'sem2'
    if (text.includes('1')) return 'sem1'
    return 'generic'
  }
  if (text.includes('տարեկան') || text.includes('տարվա')) return 'year'
  return 'generic'
}

const emptyColumns = (): PlanHeaderColumns => ({
  subject: -1,
  year: null,
  sem1: null,
  sem2: null,
  generic: null,
  faculty: null,
  cohort: null,
})

/** Տողի բջիջներից կազմում է սյունակների քարտեզը։ */
export const mapHeaderRow = (cells: unknown[]): PlanHeaderColumns => {
  const columns = emptyColumns()
  cells.forEach((cell, index) => {
    const field = classifyHeader(String(cell ?? ''))
    if (!field) return
    if (field === 'subject') {
      if (columns.subject === -1) columns.subject = index
      return
    }
    if (columns[field] === null) columns[field] = index
  })
  return columns
}

/** Գտնում է վերնագրի տողը՝ առաջինը, որտեղ ճանաչվում է առարկայի սյունակը։ */
export const findHeaderRow = (matrix: unknown[][]): number => {
  const depth = Math.min(matrix.length, HEADER_SEARCH_DEPTH)
  for (let index = 0; index < depth; index += 1) {
    if (mapHeaderRow(matrix[index] ?? []).subject !== -1) return index
  }
  return -1
}

const readText = (row: unknown[], column: number | null): string =>
  column === null || column < 0 ? '' : String(row[column] ?? '').replace(/ /g, ' ').trim()

/** «48», «48,5», «48 ժ» → թիվ։ Դատարկը՝ `null`, անընթեռնելին՝ `NaN`։ */
export const parseHours = (raw: string): number | null => {
  const text = raw.replace(/\s/g, '').replace(',', '.')
  if (!text || text === '-' || text === '—') return null
  const value = Number(text)
  return Number.isFinite(value) ? value : Number.NaN
}

const TOTAL_WORDS = ['ընդամենը', 'ընդհանուր', 'ընդամենը՝', 'total', 'ամփոփ']

/** «Ընդամենը» տեսակի ամփոփիչ տողը պլան չի մտնում։ */
export const isTotalsRow = (subject: string): boolean => {
  const text = normalizeHeader(subject)
  return TOTAL_WORDS.some((word) => text.includes(word))
}

const sumOf = (values: (number | null)[]): number =>
  values.reduce((total: number, value) => total + (value ?? 0), 0)

/**
 * Կարդում է ամբողջ թերթը։ `semester`-ը որոշում է, թե որ սյունակն է դառնում
 * առարկայի ժամաքանակը։ Ժամ չունեցող տողերը **նույնպես ներմուծվում են**՝ 0 ժամով,
 * քանի որ դրանք ուսումնական պլանի մաս են (օր.՝ այլընտրանքային օտար լեզուները)։
 */
export const parsePlanMatrix = (matrix: unknown[][], semester: PlanSemester): ParsedPlanSheet => {
  const headerIndex = findHeaderRow(matrix)
  if (headerIndex === -1) {
    throw new Error(
      'Ֆայլում չգտնվեց առարկաների սյունակը։ Վերնագրում պետք է լինի «Առարկա» կամ «Դասընթաց» բառը։',
    )
  }

  const columns = mapHeaderRow(matrix[headerIndex] ?? [])
  const hasSemesterColumns = columns.sem1 !== null || columns.sem2 !== null
  if (!hasSemesterColumns && columns.generic === null && columns.year === null) {
    throw new Error('Ֆայլում չգտնվեց ժամերի սյունակը։ Վերնագրում պետք է լինի «ժամ» բառը։')
  }

  // Ընտրված կիսամյակի սյունակը, իսկ եթե չկա՝ ընդհանուր կամ տարեկան ժամերը
  const chosenColumn = semester === 'first' ? columns.sem1 : columns.sem2
  const hoursColumn = chosenColumn ?? columns.generic ?? columns.year

  const rows: ParsedPlanRow[] = []
  const problems: ParsedPlanSheet['problems'] = []
  const warnings: string[] = []
  const seen = new Map<string, number>()
  let fileTotal: number | null = null

  for (let index = headerIndex + 1; index < matrix.length; index += 1) {
    const cells = matrix[index] ?? []
    const line = index + 1
    const subject = readText(cells, columns.subject)

    const hoursYear = parseHours(readText(cells, columns.year))
    const hoursSem1 = parseHours(readText(cells, columns.sem1))
    const hoursSem2 = parseHours(readText(cells, columns.sem2))
    const chosen = parseHours(readText(cells, hoursColumn))

    if (!subject) continue
    if (isTotalsRow(subject)) {
      if (chosen !== null && Number.isFinite(chosen)) fileTotal = chosen
      continue
    }

    if (Number.isNaN(chosen)) {
      problems.push({ row: line, reason: `«${subject}»՝ ժամաքանակը թիվ չէ` })
      continue
    }
    const hours = chosen === null ? 0 : Math.round(chosen)
    if (hours < 0 || hours > MAX_IMPORT_HOURS) {
      problems.push({ row: line, reason: `«${subject}»՝ ժամաքանակը պետք է լինի 0–${MAX_IMPORT_HOURS} միջակայքում` })
      continue
    }

    const key = normalizeHeader(subject)
    seen.set(key, (seen.get(key) ?? 0) + 1)

    rows.push({
      line,
      subject,
      facultyName: readText(cells, columns.faculty),
      cohortName: readText(cells, columns.cohort),
      hoursYear: Number.isNaN(hoursYear) ? null : hoursYear,
      hoursSem1: Number.isNaN(hoursSem1) ? null : hoursSem1,
      hoursSem2: Number.isNaN(hoursSem2) ? null : hoursSem2,
      hours,
      status: hours > 0 ? 'ready' : 'zero',
    })
  }

  // Զգուշացումներ — ներմուծմանը չեն խանգարում, բայց օգտատերը պետք է տեսնի
  for (const row of rows) {
    if (row.hoursYear === null || (row.hoursSem1 === null && row.hoursSem2 === null)) continue
    const halves = sumOf([row.hoursSem1, row.hoursSem2])
    if (halves !== row.hoursYear) {
      warnings.push(`«${row.subject}»՝ տարեկանը ${row.hoursYear} է, կիսամյակների գումարը՝ ${halves}`)
    }
  }
  for (const row of rows) {
    if (row.hours > 0 && row.hours % 16 !== 0) {
      warnings.push(`«${row.subject}»՝ ${row.hours} ժամը 16-ի պատիկ չէ, շաբաթական ցանցում ամբողջովին չի տեղավորվի`)
    }
  }
  for (const [key, count] of seen) {
    if (count > 1) {
      const sample = rows.find((row) => normalizeHeader(row.subject) === key)
      warnings.push(`«${sample?.subject ?? key}» անունը ֆայլում հանդիպում է ${count} անգամ`)
    }
  }
  if (fileTotal !== null) {
    const computed = sumOf(rows.map((row) => row.hours))
    if (Math.round(fileTotal) !== computed) {
      warnings.push(`Ֆայլի «Ընդամենը» տողում ${Math.round(fileTotal)} ժամ է, հաշվվեց ${computed}`)
    }
  }

  return {
    headerLine: headerIndex + 1,
    columns,
    rows,
    problems,
    warnings,
    fileTotal,
    hasSemesterColumns,
    hasCohortColumns: columns.faculty !== null && columns.cohort !== null,
  }
}
