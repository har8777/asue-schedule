/**
 * Ժամահաշվարկ (առկա բակալավրիատ)։
 *
 * Կիսամյակի տևողությունը 16 շաբաթ է, իսկ մեկ մուտքը (վանդակը) համարժեք է 2
 * լսարանային ժամի։ Հետևաբար առարկայի շաբաթական մուտքերի քանակը հաշվվում է՝
 *
 *     մուտք = ժամաքանակ / 2 / 16 = ժամաքանակ / 32
 *
 * Օրինակ՝ 16 ժամ → 0,5 մուտք (համարիչ/հայտարար), 32 ժամ → 1 ամբողջ մուտք,
 * 48 ժամ → 1,5 մուտք, 64 ժամ → 2 մուտք, 80 ժամ → 2,5 մուտք։
 * Նույն կուրսի բոլոր հոսքերում առարկան անցնում է հավասարաչափ ժամերով։
 */
export const WEEKS_PER_SEMESTER = 16
export const HOURS_PER_ENTRY = 2
/** Մեկ շաբաթական մուտքին համապատասխանող կիսամյակային ժամաքանակը (2 × 16)։ */
export const HOURS_PER_WEEKLY_ENTRY = HOURS_PER_ENTRY * WEEKS_PER_SEMESTER

/** 16-ի պատիկները տալիս են ամբողջ կամ կես մուտք. ձեռքով կարելի է գրել ցանկացած արժեք։ */
export const HOURS_STEP = HOURS_PER_WEEKLY_ENTRY / 2
/** 0-ն թույլատրելի է. ուսումնական պլանում կան առարկաներ առանց ժամերի (այլընտրանքային օտար լեզուները)։ */
export const MIN_SUBJECT_HOURS = 0
export const MAX_SUBJECT_HOURS = 320
/** Երկու կիսամյակի առարկաները մեկ պլանում են, ուստի սահմանը կրկնապատկված է։ */
export const MAX_PLAN_SUBJECTS = 160
/** Ուսումնական պլանը պահվում է երկու կիսամյակի համար՝ 1-ին և 2-րդ։ */
export const PLAN_SEMESTERS = [1, 2] as const
export type PlanSemester = (typeof PLAN_SEMESTERS)[number]
export const DEFAULT_SEMESTER: PlanSemester = 1
/** Անծանոթ կամ բացակայող արժեքը դառնում է 1-ին կիսամյակ (հին տվյալները)։ */
export const toPlanSemester = (value: unknown): PlanSemester => (Number(value) === 2 ? 2 : 1)


/** Առաջարկվող ժամաքանակները (16, 32, 48 … 160)։ */
export const SUGGESTED_HOURS: number[] = Array.from({ length: 10 }, (_, index) => (index + 1) * HOURS_STEP)

/** Ժամաքանակին համապատասխանող շաբաթական մուտքերի քանակը (0,5-ի պատիկ)։ */
export const entriesForHours = (hours: number): number => hours / HOURS_PER_WEEKLY_ENTRY

/** Մուտքերի քանակին համապատասխանող ժամաքանակը։ */
export const hoursForEntries = (entries: number): number => entries * HOURS_PER_WEEKLY_ENTRY

/** Մեկ մասի «կշիռը» մուտքերով. ամբողջ դաս → 1, համարիչ/հայտարար → 0,5։ */
export const partWeight = (partsCount: number): number => (partsCount > 0 ? 1 / partsCount : 0)

/** Կլորացում՝ լողացող կետի սխալները բացառելու համար (0,5-ի ճշտությամբ բավարար է)։ */
export const roundEntries = (value: number): number => Math.round(value * 1000) / 1000

/** Excel-ից մեկ ներմուծման առավելագույն տողերը։ */
export const MAX_IMPORT_ROWS = 5000

/**
 * Ընտրովի/լեզվի խմբի կոդը ուսումնական պլանի ֆայլից՝ «/կ5» → «կ5»։
 * Նույն կոդով առարկաները մեկ ընտրության տարբերակներն են. ուսանողը վերցնում է
 * մեկը, ուստի ցանցում նրանք զբաղեցնում են **մեկ** տեղ՝ նույն ժամաքանակով։
 */
export const planGroupCode = (subject: string): string | null => {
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
 * Օտար լեզվի տարբերա՞կ է։ Լեզվի խմբերը ժամաքանակ կիսում են, բայց մեկ «Ընտրովի»
 * վանդակում չեն միավորվում՝ յուրաքանչյուր լեզու իր առանձին խումբն է։
 */
export const isLanguageSubject = (subject: string): boolean => {
  const text = subject.trim().toLocaleLowerCase('hy')
  return LANGUAGE_WORDS.some((word) => text.includes(word))
}

/** Ընտրովի խմբի անվան նախածանցը՝ «Ընտրովի կ5»։ */
export const ELECTIVE_PREFIX = 'Ընտրովի'

/** Խմբի ցուցադրվող անունը՝ «Ընտրովի կ5»։ */
export const electiveGroupName = (group: string): string => `${ELECTIVE_PREFIX} ${group}`

/** Առարկայի անունը՝ առանց խմբի կոդի («Արժեթղթավորում /կ5» → «Արժեթղթավորում»)։ */
export const subjectWithoutGroup = (subject: string): string =>
  subject.replace(/\s*\/\s*կ\s*\d+\s*/i, ' ').replace(/\s+/g, ' ').trim()

/**
 * Ընտրովի խմբում նույն առարկան կարող է լինել մի քանի անգամ (օր.՝ երկու հոսքի
 * համար)։ Այդ դեպքում անվանը ավելանում է համարը՝ «… (1-ին հոսք)», «… (2-րդ հոսք)»։
 */
const SECTION_SUFFIX = /\s*\((\d+)\s*-\s*(?:ին|րդ)\s+հոսք\)\s*$/

/** Հայերեն դասական թիվը՝ 1-ին, 2-րդ, 3-րդ … ։ */
export const armenianOrdinal = (value: number): string => (value === 1 ? '1-ին' : `${value}-րդ`)

/** Ընտրովի առարկայի հիմնական անունը՝ առանց կոդի և «(N հոսք)» համարի։ */
export const electiveBaseName = (subject: string): string =>
  subjectWithoutGroup(subject).replace(SECTION_SUFFIX, '').trim()

/** «(N հոսք)» համարը անունից, կամ `null`։ */
export const electiveSectionNumber = (subject: string): number | null => {
  const match = SECTION_SUFFIX.exec(subjectWithoutGroup(subject))
  return match ? Number(match[1]) : null
}

/** Ամբողջական անունը՝ համարով և կոդով. «Ֆինանսական … (2-րդ հոսք) /կ4»։ */
export const electiveSectionName = (base: string, section: number, group: string): string =>
  `${base} (${armenianOrdinal(section)} հոսք) /${group}`
