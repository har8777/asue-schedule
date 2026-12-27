import { partWeight } from '../curriculum/curriculum.constants.ts'
import type { LessonPart } from './lessons.types.ts'
import { sharedElectiveCode } from './shared-elective.ts'

/**
 * Ընտրովի խումբը դասաժամի **կեսում** (համարիչ կամ հայտարար)։
 *
 * Սովորական բաժանված դասը երկու մաս է՝ [համարիչ, հայտարար], առանց նշանի։ Ընտրովի
 * խումբը մի քանի առարկա է, ուստի երբ այն դրված է կեսում, վանդակի **բոլոր** մասերը
 * կրում են `half` նշանը՝ 1 (համարիչ) կամ 2 (հայտարար)։ Առանց նշանի խումբը, ինչպես
 * միշտ, ամբողջ դասաժամն է։ Այս ֆայլը միակ տեղն է, որտեղ նշանը մեկնաբանվում է
 * (հաճախորդում՝ src/modules/schedule/lesson-halves.ts)։
 */
type Half = 0 | 1
type Halves = [LessonPart[], LessonPart[]]

const HALVES: readonly Half[] = [0, 1]
const emptyPart = (): LessonPart => ({ subject: '', lecturers: [], rooms: [] })

export const isHalved = (parts: LessonPart[] | null | undefined): boolean =>
  (parts ?? []).some((part) => part.half !== undefined)

const withoutHalf = ({ subject, lecturers, rooms }: LessonPart): LessonPart => ({ subject, lecturers, rooms })

const isWholeElective = (parts: LessonPart[]): boolean =>
  parts.every((part) => part.subject) && sharedElectiveCode(parts) !== null

/** Մասի տեղը՝ ինչպես ցույց է տրվում և համեմատվում (նշանով վանդակում՝ կեսը երկուսից)։ */
export const partPosition = (parts: LessonPart[], index: number): { partIndex: number; partsCount: number } =>
  isHalved(parts)
    ? { partIndex: (parts[index]?.half ?? 1) - 1, partsCount: 2 }
    : { partIndex: index, partsCount: parts.length }

/** Ո՞ր կեսն է զբաղեցնում մասը, կամ `null`՝ եթե ամբողջ դասաժամը։ */
export const halfOf = (parts: LessonPart[], index: number): number | null => {
  if (isHalved(parts)) return partPosition(parts, index).partIndex
  return parts.length <= 1 || isWholeElective(parts) ? null : index
}

/** Մասի կշիռը մուտքերով. կեսում դրված խումբը միասին 0,5 է, ամբողջ վանդակում՝ 1։ */
export const partWeightAt = (parts: LessonPart[], index: number): number => {
  if (!isHalved(parts)) return partWeight(parts.length)
  const half = parts[index]?.half
  return 0.5 / Math.max(1, parts.filter((part) => part.half === half && part.subject).length)
}

/** Ընդհանուր ընտրովու կոդը այն կեսի (կամ ամբողջ վանդակի) համար, որտեղ մասն է։ */
export const sharedCodeAt = (parts: LessonPart[], index: number): string | null =>
  sharedElectiveCode(isHalved(parts) ? parts.filter((part) => part.half === parts[index]?.half) : parts)

/** Վանդակի երկու կեսի լրացված մասերը, կամ `null`՝ եթե դասը բաժանված չէ։ */
const splitHalves = (parts: LessonPart[]): Halves | null => {
  const take = (test: (index: number) => boolean): LessonPart[] =>
    parts.filter((part, index) => part.subject && test(index)).map(withoutHalf)
  if (isHalved(parts)) return [take((index) => parts[index].half !== 2), take((index) => parts[index].half === 2)]
  if (parts.length !== 2 || isWholeElective(parts)) return null
  return [take((index) => index === 0), take((index) => index === 1)]
}

/** Երկու կեսից վանդակ. նշանը դրվում է միայն այն դեպքում, երբ կեսում ընտրովի խումբ կա։ */
const joinHalves = (halves: Halves): LessonPart[] | null => {
  if (halves.every((half) => half.length === 0)) return null
  if (halves.every((half) => sharedElectiveCode(half) === null)) return halves.map((half) => half[0] ?? emptyPart())
  return HALVES.flatMap((half) =>
    (halves[half].length > 0 ? halves[half] : [emptyPart()]).map((part) => ({ ...part, half: half === 0 ? 1 : 2 }) as LessonPart),
  )
}

/** Մեկ ձև նույն վանդակի համար. առանց ընտրովու կեսերի նշանը հանվում է։ */
export const canonicalParts = (parts: LessonPart[]): LessonPart[] => {
  const halves = isHalved(parts) ? splitHalves(parts) : null
  return halves ? (joinHalves(halves) ?? [emptyPart()]) : parts
}

/** Ընդհանուր ընտրովիների կոդերը ըստ կեսերի (ամբողջ վանդակը զբաղեցնում է երկուսն էլ)։ */
const sharedCodes = (parts: LessonPart[] | null): [string | null, string | null] => {
  if (!parts) return [null, null]
  if (!isHalved(parts)) {
    const code = sharedElectiveCode(parts)
    return [code, code]
  }
  const halves = splitHalves(parts) ?? [[], []]
  return [sharedElectiveCode(halves[0]), sharedElectiveCode(halves[1])]
}

/**
 * Ի՞նչ է դառնում կուրսի **մյուս հոսքի** նույն վանդակը, երբ մեկ հոսքում այն
 * `before`-ից դարձել է `after`։ Ընդհանուր ընտրովի կեսը գրվում կամ հանվում է,
 * մյուս կեսը մնում է այդ հոսքինը։ Մյուս հոսքի ամբողջ դասաժամով դասը կեսի հետ չի
 * տեղավորվում, ուստի փոխարինվում է։ `null`՝ վանդակը դատարկվում է։
 */
export const mergeSharedHalves = (
  before: LessonPart[] | null,
  after: LessonPart[] | null,
  other: LessonPart[] | null,
): LessonPart[] | null => {
  const was = sharedCodes(before)
  const now = sharedCodes(after)
  const has = sharedCodes(other)
  const isRemoved = (half: Half): boolean => now[half] === null && was[half] !== null && has[half] === was[half]
  const otherHalves = other ? splitHalves(other) : null

  if (now.every((code) => code === null)) {
    if (!isRemoved(0) && !isRemoved(1)) return other
    // Ամբողջ դասաժամով դասից կեսը չի հանվում
    if (!otherHalves) return isRemoved(0) && isRemoved(1) ? null : other
  }
  const afterHalves = (after && splitHalves(after)) ?? [[], []]
  const next = HALVES.map((half) => {
    if (now[half] !== null) return afterHalves[half]
    return isRemoved(half) ? [] : (otherHalves?.[half] ?? [])
  }) as Halves
  return joinHalves(next)
}
