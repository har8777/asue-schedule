/**
 * ՀՊՏՀ-ի ուսումնական պլանի Excel ֆայլի **մաքուր** վերլուծիչը՝ առանց `xlsx`-ի և
 * առանց բրաուզերի։ Ստանում է բջիջների աղյուսակը (տողեր × սյունակներ) և վերադարձնում
 * պատրաստի տողերը։ Առանձնացված է, որպեսզի կանոնները հնարավոր լինի ստուգել թեստով։
 *
 * Սխեման նկարագրված է նախագծի «ՊԼԱՆԻ-ՆԵՐՄՈՒԾՄԱՆ-ՍԽԵՄԱ.md» փաստաթղթում։
 * Հիմնական սկզբունքը՝ սյունակները գտնվում են **վերնագրի տեքստով**, ոչ թե դիրքով,
 * ուստի նույն ձևաչափի ցանկացած նոր ֆայլ կարդացվում է առանց կոդը փոխելու։
 */

/** Կիսամյակը՝ 1 կամ 2 (նույնը, ինչ պլանում պահվում է)։ */
export type PlanSemester = 1 | 2

/** «1-ին կիսամյակ» / «2-րդ կիսամյակ»՝ ճիշտ կարգային վերջավորությամբ։ */
const semesterName = (semester: PlanSemester): string => (semester === 2 ? '2-րդ կիսամյակ' : '1-ին կիսամյակ')

/** Ժամաքանակի սահմանները՝ նույնը, ինչ սերվերում։ */
export const MAX_IMPORT_HOURS = 320
/** Վերնագիրը փնտրվում է ֆայլի առաջին տողերում՝ ձևավորման տողերը բաց թողնելով։ */
export const HEADER_SEARCH_DEPTH = 10

/** Ամփոփիչ ստուգման ձևը՝ «Քննություն» / «Ստուգարք» սյունակներից։ */
export type PlanAssessment = 'exam' | 'credit'

/** «Քննություն» և «Ստուգարք» սյունակները մեկ կիսամյակի համար։ */
export interface AssessmentColumns {
  exam: number | null
  credit: number | null
}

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

/**
 * `ready` — կիսամյակի սյունակում ժամ կա։
 * `zero` — ժամ չկա. առարկան պլանի մաս է (օր.՝ օտար լեզվի այլ տարբերակը),
 * կիսամյակը վերցվում է վերևի՝ ժամեր ունեցող տողից։
 */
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
  /** Այս տողի ժամաքանակը տվյալ կիսամյակում (0՝ ժամ չունեցողների համար)։ */
  hours: number
  semester: PlanSemester
  status: PlanRowStatus
  /** Ընտրովի խմբի կոդը ֆայլից՝ «կ5», «կ10»։ */
  group: string | null
  /** Օտար լեզվի տարբերակ (գերմաներեն/ֆրանսերեն/անգլերեն…) — ընտրովի չի համարվում։ */
  isLanguage: boolean
  /** Քննությո՞ւն, թե՞ ստուգարք այս կիսամյակում։ `null`՝ ֆայլում նշված չէ։ */
  assessment: PlanAssessment | null
}

export interface ParsedPlanSheet {
  headerLine: number
  columns: PlanHeaderColumns
  /** Բոլոր տողերը՝ երկու կիսամյակից։ Տարեկան առարկան տալիս է երկու տող։ */
  rows: ParsedPlanRow[]
  /** Տողեր, որոնք կարդալ չհաջողվեց (ժամը թիվ չէ, դուրս է սահմաններից)։ */
  problems: { row: number; reason: string }[]
  /** Զգուշացումներ՝ ներմուծմանը չեն խանգարում։ */
  warnings: string[]
  /** Ֆայլի «Ընդամենը» տողում նշված ժամերը՝ ըստ կիսամյակների։ */
  fileTotals: { 1: number | null; 2: number | null }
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

/**
 * Գտնում է «Քննություն» և «Ստուգարք» սյունակները՝ **ըստ կիսամյակների**։
 *
 * ՀՊՏՀ-ի պլանում դրանք երկրորդ վերնագրի տողում են՝ յուրաքանչյուր կիսամյակի
 * բլոկի վերջում («…Անհատական պարապմունք | Քննություն | Ստուգարք»)։ Սյունակը
 * պատկանում է այն կիսամյակին, որի ժամերի սյունակից աջ է գտնվում։
 */
export const findAssessmentColumns = (
  matrix: unknown[][],
  headerIndex: number,
  columns: PlanHeaderColumns,
): Record<PlanSemester, AssessmentColumns> => {
  const result: Record<PlanSemester, AssessmentColumns> = {
    1: { exam: null, credit: null },
    2: { exam: null, credit: null },
  }
  const semesterOf = (index: number): PlanSemester => {
    if (columns.sem2 !== null && index > columns.sem2 && (columns.sem1 === null || columns.sem2 > columns.sem1)) return 2
    if (columns.sem1 !== null && columns.sem2 !== null && columns.sem1 > columns.sem2 && index > columns.sem1) return 1
    if (columns.sem1 === null && columns.sem2 !== null) return 2
    return 1
  }
  // Վերնագիրը կարող է լինել մեկ կամ երկու տողով
  for (const rowIndex of [headerIndex, headerIndex + 1]) {
    const cells = matrix[rowIndex] ?? []
    cells.forEach((cell, index) => {
      const text = normalizeHeader(String(cell ?? ''))
      const kind: keyof AssessmentColumns | null = text.startsWith('քննություն')
        ? 'exam'
        : text.startsWith('ստուգարք')
          ? 'credit'
          : null
      if (!kind) return
      const target = result[semesterOf(index)]
      if (target[kind] === null) target[kind] = index
    })
  }
  return result
}

/** Բջիջում նշում կա՞ («Քնն», «Ստ», «+», «1»)։ Դատարկը, գիծը և 0-ն՝ ոչ։ */
const isMarked = (row: unknown[], column: number | null): boolean => {
  if (column === null) return false
  const text = String(row[column] ?? '').replace(/\s/g, '')
  return text !== '' && text !== '-' && text !== '—' && text !== '0'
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

/**
 * Ընտրովի առարկաների խմբի կոդը՝ «/կ5», «/կ10»։ Նույն կոդով առարկաները նույն
 * ընտրության տարբերակներն են, ուստի նույն կիսամյակում են։
 */
export const groupCode = (subject: string): string | null => {
  const match = subject.match(/\/\s*կ\s*(\d+)/i)
  return match ? `կ${match[1]}` : null
}

/** Օտար լեզուների անունները՝ լեզվի խմբերը ընտրովիներից առանձնացնելու համար։ */
const LANGUAGE_WORDS = [
  'օտար լեզու',
  'անգլերեն',
  'գերմաներեն',
  'ֆրանսերեն',
  'ռուսերեն',
  'իսպաներեն',
  'իտալերեն',
  'պարսկերեն',
  'չինարեն',
  'արաբերեն',
  'թուրքերեն',
  'վրացերեն',
  'հունարեն',
  'լատիներեն',
  'ճապոներեն',
  'կորեերեն',
]

/**
 * Լեզվի տարբերակնե՞րն են («Մասնագիտական օտար լեզու - 3 (գերմաներեն) /կ10»)։
 * Այդ խմբերը ժամաքանակ կիսում են, բայց մեկ «Ընտրովի» վանդակում չեն միավորվում՝
 * յուրաքանչյուր լեզու իր խումբն է։
 */
export const isLanguageSubject = (subject: string): boolean => {
  const text = normalizeHeader(subject)
  return LANGUAGE_WORDS.some((word) => text.includes(word))
}

/**
 * Ժամերի գումարը՝ **ընտրովի/լեզվի խումբը հաշվվում է մեկ անգամ**։ Ուսանողը խմբից
 * ընտրում է մեկ տարբերակ, ուստի ցանցում խումբը զբաղեցնում է մեկ տեղ. ֆայլի
 * «Ընդամենը» տողն էլ հենց այդպես է հաշված։
 */
export const sumSharedHours = <T extends { group: string | null; hours: number }>(rows: T[]): number => {
  const counted = new Set<string>()
  let total = 0
  for (const row of rows) {
    if (row.group) {
      if (counted.has(row.group)) continue
      counted.add(row.group)
    }
    total += row.hours
  }
  return total
}

const sumOf = (values: (number | null)[]): number =>
  values.reduce((total: number, value) => total + (value ?? 0), 0)

/**
 * Կարդում է ամբողջ թերթը՝ **երկու կիսամյակը միասին**։
 *
 * Յուրաքանչյուր տող տալիս է այնքան գրառում, քանի կիսամյակում ժամ ունի.
 * «Ժամերի քանակը 1-ին կիսամյակում» → 1-ին կիսամյակի առարկա, «… 2-րդ …» → 2-րդի։
 * Ժամ չունեցող տողը (օր.՝ «Մասնագիտական օտար լեզու - 3 (ֆրանսերեն)», երբ ժամերը
 * գրված են միայն գերմաներենի տողում) մտնում է **վերևի տողի** կիսամյակը՝ 0 ժամով,
 * քանի որ ֆայլում այդ տարբերակները միշտ իրենց հիմնական տողի կողքին են։
 */
export const parsePlanMatrix = (matrix: unknown[][]): ParsedPlanSheet => {
  const headerIndex = findHeaderRow(matrix)
  if (headerIndex === -1) {
    throw new Error(
      'Ֆայլում չգտնվեց առարկաների սյունակը։ Վերնագրում պետք է լինի «Առարկա» կամ «Դասընթաց» բառը։',
    )
  }

  const columns = mapHeaderRow(matrix[headerIndex] ?? [])
  const assessmentColumns = findAssessmentColumns(matrix, headerIndex, columns)
  const hasSemesterColumns = columns.sem1 !== null || columns.sem2 !== null
  if (!hasSemesterColumns && columns.generic === null && columns.year === null) {
    throw new Error('Ֆայլում չգտնվեց ժամերի սյունակը։ Վերնագրում պետք է լինի «ժամ» բառը։')
  }
  // Կիսամյակային սյունակներ չունեցող հին ձևանմուշը ամբողջությամբ 1-ին կիսամյակն է
  const fallbackColumn = hasSemesterColumns ? null : (columns.generic ?? columns.year)

  const rows: ParsedPlanRow[] = []
  const problems: ParsedPlanSheet['problems'] = []
  const warnings: string[] = []
  const seen = new Map<string, number>()
  const fileTotals: ParsedPlanSheet['fileTotals'] = { 1: null, 2: null }

  type RowBase = Omit<ParsedPlanRow, 'hours' | 'semester' | 'status' | 'group' | 'isLanguage' | 'assessment'> & {
    /** Ֆայլի նշումները՝ ըստ կիսամյակների։ */
    marks: Record<PlanSemester, PlanAssessment | null>
  }
  type Entry =
    | { kind: 'resolved'; base: RowBase; semester: PlanSemester; hours: number }
    | { kind: 'deferred'; base: RowBase }
  const entries: Entry[] = []

  const pushRow = (base: RowBase, semester: PlanSemester, hours: number, status: PlanRowStatus): void => {
    const { marks, ...rest } = base
    rows.push({
      ...rest,
      semester,
      hours,
      status,
      group: groupCode(base.subject),
      isLanguage: isLanguageSubject(base.subject),
      assessment: marks[semester],
    })
    const key = `${semester}::${normalizeHeader(base.subject)}`
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }

  for (let index = headerIndex + 1; index < matrix.length; index += 1) {
    const cells = matrix[index] ?? []
    const line = index + 1
    const subject = readText(cells, columns.subject)
    if (!subject) continue

    const hoursYearRaw = parseHours(readText(cells, columns.year))
    const hoursSem1Raw = parseHours(readText(cells, hasSemesterColumns ? columns.sem1 : fallbackColumn))
    const hoursSem2Raw = parseHours(readText(cells, hasSemesterColumns ? columns.sem2 : null))

    if (isTotalsRow(subject)) {
      if (hoursSem1Raw !== null && !Number.isNaN(hoursSem1Raw)) fileTotals[1] = hoursSem1Raw
      if (hoursSem2Raw !== null && !Number.isNaN(hoursSem2Raw)) fileTotals[2] = hoursSem2Raw
      continue
    }

    if (Number.isNaN(hoursSem1Raw) || Number.isNaN(hoursSem2Raw)) {
      problems.push({ row: line, reason: `«${subject}»՝ ժամաքանակը թիվ չէ` })
      continue
    }

    const hoursYear = hoursYearRaw === null || Number.isNaN(hoursYearRaw) ? null : hoursYearRaw
    const hoursSem1 = hoursSem1Raw
    const hoursSem2 = hoursSem2Raw
    const base = {
      line,
      subject,
      facultyName: readText(cells, columns.faculty),
      cohortName: readText(cells, columns.cohort),
      hoursYear,
      hoursSem1,
      hoursSem2,
      marks: {
        1: isMarked(cells, assessmentColumns[1].exam) ? 'exam' : isMarked(cells, assessmentColumns[1].credit) ? 'credit' : null,
        2: isMarked(cells, assessmentColumns[2].exam) ? 'exam' : isMarked(cells, assessmentColumns[2].credit) ? 'credit' : null,
      } as Record<PlanSemester, PlanAssessment | null>,
    }

    const outOfRange = [hoursSem1, hoursSem2].some(
      (value) => value !== null && (value < 0 || Math.round(value) > MAX_IMPORT_HOURS),
    )
    if (outOfRange) {
      problems.push({ row: line, reason: `«${subject}»՝ ժամաքանակը պետք է լինի 0–${MAX_IMPORT_HOURS} միջակայքում` })
      continue
    }

    /**
     * Ո՞ր կիսամյակինն է տողը։ Առաջնահերթ՝ որտեղ ժամ կա (> 0)։ Եթե ժամ չկա, բայց
     * բջիջում **գրված է 0** (օր.՝ «Ավարտական աշխատանք»՝ 2-րդ կիսամյակում 0 ժամ),
     * այդ սյունակն է որոշում կիսամյակը։ Լրիվ դատարկ տողը որոշվում է հետո։
     */
    const positive: PlanSemester[] = []
    if (hoursSem1 !== null && hoursSem1 > 0) positive.push(1)
    if (hoursSem2 !== null && hoursSem2 > 0) positive.push(2)
    const explicit: PlanSemester[] = []
    if (hoursSem1 !== null) explicit.push(1)
    if (hoursSem2 !== null) explicit.push(2)
    const target = positive.length > 0 ? positive : explicit

    if (target.length === 0) {
      entries.push({ base, kind: 'deferred' })
      continue
    }

    for (const semester of target) {
      const hours = Math.round((semester === 1 ? hoursSem1 : hoursSem2) ?? 0)
      entries.push({ base, kind: 'resolved', semester, hours })
    }
  }

  /**
   * Ժամ չունեցող տողերի կիսամյակը։ Նախ՝ նույն ընտրովի խմբի («/կ5») առարկայի
   * կիսամյակը, ապա՝ ամենամոտ վերևի, ապա՝ ամենամոտ ներքևի լուծված տողի։
   */
  const byGroup = new Map<string, PlanSemester>()
  // Նախապատվությունը տրվում է այն կիսամյակին, որտեղ խումբն իրապես ժամ ունի.
  // «օտար լեզու /կ10»-ի 48 ժամը 2-րդ կիսամյակում է, թեև 1-ինում գրված է 0։
  for (const onlyPositive of [true, false]) {
    for (const entry of entries) {
      if (entry.kind !== 'resolved') continue
      if (onlyPositive && entry.hours <= 0) continue
      const code = groupCode(entry.base.subject)
      if (code && !byGroup.has(code)) byGroup.set(code, entry.semester)
    }
  }
  const semesterAt = (index: number, step: number): PlanSemester | null => {
    for (let i = index + step; i >= 0 && i < entries.length; i += step) {
      const entry = entries[i]
      if (entry?.kind === 'resolved') return entry.semester
    }
    return null
  }

  entries.forEach((entry, index) => {
    if (entry.kind === 'resolved') {
      pushRow(entry.base, entry.semester, entry.hours, 'ready')
      return
    }
    const code = groupCode(entry.base.subject)
    const semester =
      (code ? byGroup.get(code) : undefined) ?? semesterAt(index, -1) ?? semesterAt(index, 1) ?? 1
    pushRow(entry.base, semester, 0, 'zero')
  })

  /**
   * Նույն խմբի («/կ8») առարկաները նույն ժամաքանակն ունեն. ֆայլում ժամերը գրվում են
   * միայն այն տարբերակի տողում, որի խումբը կազմվել է (օր.՝ գերմաներենի 48 ժամը
   * վերաբերում է նաև անգլերենին և ֆրանսերենին)։ Վերցվում է խմբի առավելագույնը։
   */
  const groupMax = new Map<string, number>()
  for (const row of rows) {
    if (!row.group) continue
    const key = `${row.semester}::${row.group}`
    groupMax.set(key, Math.max(groupMax.get(key) ?? 0, row.hours))
  }
  for (const row of rows) {
    if (!row.group) continue
    const shared = groupMax.get(`${row.semester}::${row.group}`) ?? 0
    if (shared > row.hours) {
      row.hours = shared
      row.status = 'ready'
    }
  }

  // Նույնը՝ ստուգման ձևի համար. «Ստ»/«Քնն» գրվում է միայն ժամեր ունեցող տարբերակի տողում
  const groupAssessment = new Map<string, PlanAssessment>()
  for (const row of rows) {
    if (row.group && row.assessment && !groupAssessment.has(`${row.semester}::${row.group}`)) {
      groupAssessment.set(`${row.semester}::${row.group}`, row.assessment)
    }
  }
  for (const row of rows) {
    if (row.group && !row.assessment) row.assessment = groupAssessment.get(`${row.semester}::${row.group}`) ?? null
  }

  // Զգուշացումներ — ներմուծմանը չեն խանգարում, բայց օգտատերը պետք է տեսնի
  const checked = new Set<number>()
  for (const row of rows) {
    if (checked.has(row.line)) continue
    checked.add(row.line)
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
      const [semester, name] = key.split('::')
      const sample = rows.find((row) => String(row.semester) === semester && normalizeHeader(row.subject) === name)
      warnings.push(
        `«${sample?.subject ?? name}» անունը ${semesterName(Number(semester) === 2 ? 2 : 1)}ում հանդիպում է ${count} անգամ`,
      )
    }
  }
  for (const semester of [1, 2] as PlanSemester[]) {
    const total = fileTotals[semester]
    if (total === null) continue
    const computed = sumSharedHours(rows.filter((row) => row.semester === semester))
    if (Math.round(total) !== computed) {
      warnings.push(
        `${semesterName(semester)}՝ ֆայլի «Ընդամենը» տողում ${Math.round(total)} ժամ է, հաշվվեց ${computed}`,
      )
    }
  }

  return {
    headerLine: headerIndex + 1,
    columns,
    rows,
    problems,
    warnings,
    fileTotals,
    hasSemesterColumns,
    hasCohortColumns: columns.faculty !== null && columns.cohort !== null,
  }
}
