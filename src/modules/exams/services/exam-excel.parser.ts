/**
 * ՀՊՏՀ-ի քննագրաֆիկի Excel ֆայլի **մաքուր** վերլուծիչը՝ առանց `xlsx`-ի և
 * առանց բրաուզերի։ Ստանում է բջիջների աղյուսակը (տողեր × սյունակներ) և
 * վերադարձնում պատրաստի տողերը։ Առանձնացված է, որպեսզի կանոնները հնարավոր
 * լինի ստուգել թեստով՝ իրական ֆայլերի վրա։
 *
 * Սյունակները գտնվում են **վերնագրի տեքստով**, ոչ թե դիրքով, ուստի նույն ձևի
 * ցանկացած նոր ֆայլ կարդացվում է առանց կոդը փոխելու։ Բացառություն է
 * «Սեմինարավար»-ը, որը ձևում **երկու անգամ** է հանդիպում. երկրորդը վերցվում է
 * առաջինից հետո եկող առաջին նույնանուն սյունակից։
 */

export type ExamRowKind = 'exam' | 'credit'
export type ExamRowForm = 'oral' | 'written' | 'computer'
export type ExamStudyForm = 'full_time' | 'part_time'
export type ExamDegree = 'bachelor' | 'master'

/** Վերնագիրը փնտրվում է ֆայլի սկզբում՝ ձևավորման տողերը բաց թողնելով։ */
export const HEADER_SEARCH_DEPTH = 15

export interface ExamHeaderColumns {
  program: number | null
  course: number | null
  stream: number | null
  group: number | null
  kind: number
  subject: number
  lecturer: number | null
  assistant: number | null
  assistant2: number | null
  date: number
  time: number | null
  retake1Date: number | null
  retake1Time: number | null
  retake2Date: number | null
  retake2Time: number | null
  form: number | null
}

export interface ParsedExamRow {
  /** Excel-ի տողի համարը՝ 1-ից սկսած։ */
  line: number
  programLabel: string
  /** Կարգաթվերը այնպես, ինչպես ֆայլում են՝ «1-ին», «2-րդ»։ */
  course: string
  stream: string
  group: string
  kind: ExamRowKind
  subject: string
  lecturer: string
  assistant: string
  assistant2: string
  /** YYYY-MM-DD՝ ֆայլում DD.MM.YYYY է։ */
  date: string
  startTime: string
  retake1Date: string
  retake1Time: string
  retake2Date: string
  retake2Time: string
  form: ExamRowForm
}

export interface ParsedExamSheet {
  sheetName: string
  /** Ենթավերնագիրը ֆայլից (սովորաբար A6)։ */
  subtitle: string
  headerLine: number
  rows: ParsedExamRow[]
  /** Տողեր, որոնք կարդալ չհաջողվեց. ներմուծմանը չեն մասնակցում։ */
  problems: { row: number; reason: string }[]
  /** Թերթի անունից կարդացվածը՝ կուրսի հետ համընկեցման համար։ */
  studyForm: ExamStudyForm | null
  degree: ExamDegree | null
  /** «1-ին կուրս»՝ ամբողջական անունով, ինչպես կայքում է։ */
  courseName: string
}

export type ExamCellGrid = (string | number | Date | null | undefined)[][]

const text = (value: unknown): string => {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).replace(/\s+/g, ' ').trim()
}

/** Վերնագրերը համեմատվում են առանց բացատների, տողադարձի և մեծատառերի։ */
const normalizeHeader = (value: unknown): string =>
  text(value).toLowerCase().replace(/[\s./]/g, '')

const HEADER_ALIASES = {
  program: ['կրթականծրագիրը', 'կրթականծրագիր'],
  course: ['կուրսը', 'կուրս'],
  stream: ['հոսքը', 'հոսք'],
  group: ['խումբը', 'խումբ'],
  kind: ['քննությունստուգարք', 'քննությունըստուգարք'],
  subject: ['առարկա', 'առարկան', 'դասընթաց'],
  lecturer: ['դասախոս', 'դասախոսը'],
  assistant: ['սեմինարավար', 'սեմինարավարը'],
  date: ['քննությանօր', 'քննությանօրը'],
  time: ['քննությանժամ', 'քննությանժամը'],
  retake1Date: ['1-ինլուծարքիօր', '1ինլուծարքիօր'],
  retake1Time: ['1-ինլուծարքիժամ', '1ինլուծարքիժամ'],
  retake2Date: ['2-րդլուծարքիօր', '2րդլուծարքիօր'],
  retake2Time: ['2-րդլուծարքիժամ', '2րդլուծարքիժամ'],
  form: ['քննությանձև', 'քննությանձևը'],
} as const

const findColumn = (row: unknown[], aliases: readonly string[], from = 0): number | null => {
  for (let index = from; index < row.length; index += 1) {
    if (aliases.includes(normalizeHeader(row[index]))) return index
  }
  return null
}

/** Վերնագրի տողը՝ այն, որտեղ կան և՛ «Առարկա», և՛ «Քննության օր» սյունակները։ */
export const findExamHeader = (grid: ExamCellGrid): { line: number; columns: ExamHeaderColumns } | null => {
  const depth = Math.min(grid.length, HEADER_SEARCH_DEPTH)
  for (let index = 0; index < depth; index += 1) {
    const row = grid[index] ?? []
    const subject = findColumn(row, HEADER_ALIASES.subject)
    const date = findColumn(row, HEADER_ALIASES.date)
    const kind = findColumn(row, HEADER_ALIASES.kind)
    if (subject === null || date === null || kind === null) continue

    const assistant = findColumn(row, HEADER_ALIASES.assistant)
    return {
      line: index + 1,
      columns: {
        program: findColumn(row, HEADER_ALIASES.program),
        course: findColumn(row, HEADER_ALIASES.course),
        stream: findColumn(row, HEADER_ALIASES.stream),
        group: findColumn(row, HEADER_ALIASES.group),
        kind,
        subject,
        lecturer: findColumn(row, HEADER_ALIASES.lecturer),
        assistant,
        // Երկրորդ «Սեմինարավար»-ը՝ առաջինից անմիջապես հետո
        assistant2: assistant === null ? null : findColumn(row, HEADER_ALIASES.assistant, assistant + 1),
        date,
        time: findColumn(row, HEADER_ALIASES.time),
        retake1Date: findColumn(row, HEADER_ALIASES.retake1Date),
        retake1Time: findColumn(row, HEADER_ALIASES.retake1Time),
        retake2Date: findColumn(row, HEADER_ALIASES.retake2Date),
        retake2Time: findColumn(row, HEADER_ALIASES.retake2Time),
        form: findColumn(row, HEADER_ALIASES.form),
      },
    }
  }
  return null
}

/** DD.MM.YYYY → YYYY-MM-DD։ Արդեն ISO-ի դեպքում վերադարձվում է ինչպես կա։ */
export const parseExamDate = (value: unknown): string => {
  const raw = text(value)
  if (!raw) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const match = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/.exec(raw)
  if (!match) return ''
  const [, day, month, year] = match
  return `${year}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}`
}

/** «9:00» → «09:00»։ Անվավերի դեպքում՝ դատարկ տող։ */
export const parseExamTime = (value: unknown): string => {
  const raw = text(value)
  if (!raw) return ''
  const match = /^(\d{1,2}):(\d{2})/.exec(raw)
  if (!match) return ''
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return ''
  return `${String(hours).padStart(2, '0')}:${match[2]}`
}

const parseKind = (value: unknown): ExamRowKind | null => {
  const raw = text(value).toLowerCase()
  if (raw.startsWith('ստուգարք')) return 'credit'
  if (raw.startsWith('քննություն')) return 'exam'
  return null
}

const parseForm = (value: unknown): ExamRowForm => {
  const raw = text(value).toLowerCase()
  if (raw.startsWith('գրավոր')) return 'written'
  if (raw.startsWith('համակարգ')) return 'computer'
  return 'oral'
}

/**
 * Թերթի անունից կարդում է ուսուցման ձևը, աստիճանը և կուրսը.
 * «Առկա բակ. 1-ին կուրս» → full_time, bachelor, «1-ին կուրս»։
 */
export const parseSheetName = (
  sheetName: string,
): { studyForm: ExamStudyForm | null; degree: ExamDegree | null; courseName: string } => {
  const raw = text(sheetName)
  const lower = raw.toLowerCase()
  const studyForm = lower.includes('հեռակա') ? 'part_time' : lower.includes('առկա') ? 'full_time' : null
  const degree = lower.includes('մագ') ? 'master' : lower.includes('բակ') ? 'bachelor' : null
  const course = /(\d+-(?:ին|րդ))\s*կուրս/u.exec(raw)
  return { studyForm, degree, courseName: course ? `${course[1]} կուրս` : '' }
}

/**
 * Կարդում է մեկ թերթ։ Դատարկ և թերի տողերը բաց են թողնվում՝ պատճառով, իսկ
 * «Կրթական ծրագիրը» վանդակը միաձուլված է, ուստի դատարկ արժեքը ժառանգվում է
 * վերևի տողից՝ ինչպես Excel-ում է երևում։
 */
export const parseExamSheet = (sheetName: string, grid: ExamCellGrid): ParsedExamSheet => {
  const header = findExamHeader(grid)
  const { studyForm, degree, courseName } = parseSheetName(sheetName)
  // Ենթավերնագիրը՝ վերնագրի տողից վերև ամենաերկար տեքստը
  const subtitle = grid
    .slice(0, header ? header.line - 1 : 6)
    .flat()
    .map(text)
    .reduce((longest, value) => (value.length > longest.length ? value : longest), '')

  if (!header) {
    return {
      sheetName,
      subtitle,
      headerLine: 0,
      rows: [],
      problems: [{ row: 0, reason: 'Թերթում չի գտնվել քննագրաֆիկի վերնագրի տողը' }],
      studyForm,
      degree,
      courseName,
    }
  }

  const { columns, line } = header
  const rows: ParsedExamRow[] = []
  const problems: { row: number; reason: string }[] = []
  const cell = (row: unknown[], index: number | null): string => (index === null ? '' : text(row[index]))

  let lastProgram = ''
  let lastCourse = ''
  let lastStream = ''
  let lastGroup = ''

  for (let index = line; index < grid.length; index += 1) {
    const row = grid[index] ?? []
    const lineNumber = index + 1
    const subject = cell(row, columns.subject)
    const kindText = cell(row, columns.kind)
    if (!subject && !kindText) continue

    // Միաձուլված վանդակները դատարկ են գալիս՝ արժեքը ժառանգվում է վերևից
    const programLabel = cell(row, columns.program) || lastProgram
    const course = cell(row, columns.course) || lastCourse
    const stream = cell(row, columns.stream) || lastStream
    const group = cell(row, columns.group) || lastGroup
    lastProgram = programLabel
    lastCourse = course
    lastStream = stream
    lastGroup = group

    if (!subject) {
      problems.push({ row: lineNumber, reason: 'Առարկան լրացված չէ' })
      continue
    }
    const kind = parseKind(kindText)
    if (!kind) {
      problems.push({ row: lineNumber, reason: `«${kindText || '—'}»՝ տեսակը պետք է լինի «Ստուգարք» կամ «Քննություն»` })
      continue
    }
    const date = parseExamDate(row[columns.date])
    if (!date) {
      // Իրական ֆայլերում օրվա փոխարեն հանդիպում է «Ավարտված» — ցույց ենք տալիս,
      // թե կոնկրետ ինչ է գրված, որ պարզ լինի ինչու տողը բաց թողնվեց
      const written = cell(row, columns.date)
      problems.push({
        row: lineNumber,
        reason: written
          ? `«${subject}»՝ քննության օրվա փոխարեն գրված է «${written}»`
          : `«${subject}»՝ քննության օրը լրացված չէ`,
      })
      continue
    }
    const startTime = parseExamTime(cell(row, columns.time)) || '09:00'

    rows.push({
      line: lineNumber,
      programLabel,
      course,
      stream,
      group,
      kind,
      subject,
      lecturer: cell(row, columns.lecturer),
      assistant: cell(row, columns.assistant),
      assistant2: cell(row, columns.assistant2),
      date,
      startTime,
      retake1Date: parseExamDate(columns.retake1Date === null ? '' : row[columns.retake1Date]),
      retake1Time: parseExamTime(cell(row, columns.retake1Time)),
      retake2Date: parseExamDate(columns.retake2Date === null ? '' : row[columns.retake2Date]),
      retake2Time: parseExamTime(cell(row, columns.retake2Time)),
      form: parseForm(cell(row, columns.form)),
    })
  }

  return { sheetName, subtitle, headerLine: line, rows, problems, studyForm, degree, courseName }
}
