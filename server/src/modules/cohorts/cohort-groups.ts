import type { Cohort, CohortGroup, CohortStream } from './cohorts.types.ts'

/** «1-ին», «2-րդ», «3-րդ»… — խմբի անվանումը համարից։ */
export const groupOrdinal = (index: number): string => `${index}-${index === 1 ? 'ին' : 'րդ'}`

/**
 * Հոսք → խմբեր կանոնը. **N-րդ հոսքի մեջ են (2N−1)-րդ և 2N-րդ խմբերը**։
 * 1-ին հոսք՝ 1 և 2, 2-րդ՝ 3 և 4, 3-րդ՝ 5 և 6, 4-րդ՝ 7 և 8։ Կենտ քանակի դեպքում
 * վերջին հոսքը մեկ խումբ ունի (5 խումբ՝ երկու լրիվ հոսք և մեկ կենտ)։
 */
export const groupNumbersOfStream = (streamIndex: number, groupCount: number): number[] =>
  [2 * streamIndex + 1, 2 * streamIndex + 2].filter((number) => number <= groupCount)

/**
 * Կուրսի հոսքերին բաշխում է `groupCount` խումբ՝ ըստ կանոնի։ Նույն անունով
 * արդեն եղած խումբը պահպանում է իր id-ն, որպեսզի դրան կապված քննությունները
 * չկորցնեն կապը։ Կանոնից դուրս մնացած հոսքերին ձեռք չի տրվում։
 */
export const applyGroupRule = (streams: CohortStream[], groupCount: number): CohortStream[] =>
  streams.map((stream, streamIndex) => {
    const numbers = groupNumbersOfStream(streamIndex, groupCount)
    if (numbers.length === 0) return stream

    const existing = stream.groups ?? []
    const taken = new Set(existing.map((group) => group.id))
    const groups: CohortGroup[] = numbers.map((number) => {
      const name = groupOrdinal(number)
      const found = existing.find((group) => group.name.trim() === name)
      if (found) return found
      let id = `group-${number}`
      for (let next = 1; taken.has(id) && next <= 99; next += 1) id = `group-${next}`
      taken.add(id)
      return { id, name }
    })
    // Կանոնին չհամապատասխանող, բայց արդեն օգտագործվող խմբերը մնում են վերջում
    const extra = existing.filter((group) => !groups.includes(group))
    return { ...stream, groups: [...groups, ...extra] }
  })

/**
 * Առկա բակալավրիատի կուրսերի խմբերի քանակը՝ ըստ մասնագիտությունների
 * (օգտատիրոջ export.xlsx ֆայլը, 2026-12-11)։ `groups`-ը՝ 1-ինից 4-րդ կուրս։
 *
 * `prefix` — կուրսի անվան սկիզբը («Սերվիս 2-րդ կուրս»). դատարկը ֆակուլտետի
 * հիմնական կուրսերն են («2-րդ կուրս»)։ Նոր ուսումնական տարում քանակները
 * փոխվում են այստեղ։
 */
const GROUP_STRUCTURE: { facultyId: string; prefix: string; groups: [number, number, number, number] }[] = [
  { facultyId: 'management', prefix: '', groups: [8, 8, 8, 8] },
  { facultyId: 'management', prefix: 'սերվիս', groups: [2, 2, 2, 2] },
  { facultyId: 'finance', prefix: '', groups: [8, 8, 8, 8] },
  { facultyId: 'economics', prefix: '', groups: [8, 8, 6, 6] },
  { facultyId: 'economics', prefix: 'բնապահպանություն', groups: [2, 1, 1, 1] },
  { facultyId: 'marketing', prefix: '', groups: [7, 6, 6, 5] },
  { facultyId: 'marketing', prefix: 'զբոսաշրջություն', groups: [2, 2, 2, 2] },
  { facultyId: 'accounting', prefix: '', groups: [8, 8, 8, 6] },
  { facultyId: 'it', prefix: '', groups: [2, 2, 2, 2] },
  { facultyId: 'it', prefix: 'ակտուարական', groups: [2, 2, 2, 1] },
  { facultyId: 'it', prefix: 'վիճակագր', groups: [2, 2, 2, 2] },
]
const COURSE_LABELS = ['1-ին կուրս', '2-րդ կուրս', '3-րդ կուրս', '4-րդ կուրս']

type StructureKey = Pick<Cohort, 'facultyId' | 'name' | 'studyForm'>

/**
 * Քանի՞ խումբ ունի կուրսը ըստ հաստատված կառուցվածքի։ `null`՝ կառուցվածքում
 * չկա (հեռակա, մագիստրատուրա, անծանոթ անվանում). այդպիսի կուրսի խմբերին
 * ձեռք չի տրվում։
 */
export const structureGroupCount = (cohort: StructureKey): number | null => {
  if (cohort.studyForm !== 'full_time') return null
  const name = cohort.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hy')
  const course = COURSE_LABELS.findIndex((label) => name.endsWith(label))
  const label = COURSE_LABELS[course]
  if (label === undefined) return null
  const prefix = name.slice(0, name.length - label.length).trim()
  const entry = GROUP_STRUCTURE.find(
    (item) => item.facultyId === cohort.facultyId && (item.prefix === '' ? prefix === '' : prefix.startsWith(item.prefix)),
  )
  return entry?.groups[course] ?? null
}

/**
 * Կուրսի հոսքերը՝ կառուցվածքով նախատեսված խմբերով։ Կիրառվում է կուրսը
 * ստեղծելիս և կարգավորումները պահպանելիս, որպեսզի խմբերը չկորչեն, երբ կուրսը
 * ջնջվում և նորից ստեղծվում է կամ հոսքերը փոխվում են։
 */
export const withStructureGroups = (cohort: StructureKey, streams: CohortStream[]): CohortStream[] => {
  const count = structureGroupCount(cohort)
  return count === null ? streams : applyGroupRule(streams, count)
}
