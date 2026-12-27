import { sharedElectiveCode, subjectWithoutGroup } from '../curriculum/curriculum.utils'
import { alignedRows, compactPart } from './lesson-rows'
import type { LessonPart } from './schedule.types'

/**
 * Ընտրովի խումբը դասաժամի կեսում (համարիչ կամ հայտարար). վանդակի բոլոր մասերը
 * կրում են `half` նշանը՝ 1 կամ 2։ Առանց նշանի խումբը ամբողջ դասաժամն է, իսկ
 * սովորական բաժանված դասը՝ երկու մաս առանց նշանի (տե՛ս server/…/lesson-halves.ts)։
 */
export type Half = 1 | 2
export const HALVES: readonly Half[] = [1, 2]

const EMPTY: LessonPart = { subject: '', lecturers: [], rooms: [] }

const withoutHalf = ({ half: _half, ...part }: LessonPart): LessonPart => part

export const isHalved = (parts: LessonPart[] | null | undefined): boolean => (parts ?? []).some((part) => part.half)

/** Ընտրովի խումբը ամբողջ դասաժամում (առանց կեսերի)։ */
export const isWholeElective = (parts: LessonPart[]): boolean =>
  !isHalved(parts) && parts.length > 1 && parts.every((part) => part.subject) && sharedElectiveCode(parts) !== null

/** Նշանով վանդակի մեկ կեսի մասերը՝ առանց նշանի։ */
export const partsOfHalf = (parts: LessonPart[], half: Half): LessonPart[] =>
  parts.filter((part) => (part.half ?? 1) === half).map(withoutHalf)

/** Մասի տեղը՝ ինչպես ցույց է տրվում և համեմատվում (նշանով վանդակում՝ կեսը երկուսից)։ */
export const partPosition = (parts: LessonPart[], index: number): { partIndex: number; partsCount: number } =>
  isHalved(parts)
    ? { partIndex: (parts[index]?.half ?? 1) - 1, partsCount: 2 }
    : { partIndex: index, partsCount: parts.length }

/**
 * Խմբագրիչում բաժանված դասի մասերը միշտ նշանով են. սովորական համարիչ/հայտարարի
 * դեպքում նշանը հանվում է, և ստացվում է եղած ձևը՝ [համարիչ, հայտարար]։
 */
export const canonicalParts = (parts: LessonPart[]): LessonPart[] => {
  if (!isHalved(parts)) return parts
  const halves = HALVES.map((half) => partsOfHalf(parts, half).filter((part) => part.subject.trim()))
  if (halves.every((half) => half.length <= 1 && sharedElectiveCode(half) === null)) return halves.map((half) => half[0] ?? EMPTY)
  return halves.flatMap((half, index) =>
    (half.length > 0 ? half : [EMPTY]).map((part): LessonPart => ({ ...part, half: index === 0 ? 1 : 2 })),
  )
}

/** Վանդակում կա՞ ընդհանուր ընտրովի՝ ամբողջ դասաժամում կամ որևէ կեսում։ */
export const hasSharedElective = (parts: LessonPart[] | null | undefined): boolean => {
  if (!parts) return false
  if (!isHalved(parts)) return sharedElectiveCode(parts) !== null
  return HALVES.some((half) => sharedElectiveCode(partsOfHalf(parts, half)) !== null)
}

/** Ի՞նչ կա վանդակի տվյալ կեսում. չբաժանված դասը զբաղեցնում է երկու կեսն էլ։ */
export const contentInHalf = (parts: LessonPart[] | null | undefined, half: Half): LessonPart[] => {
  if (!parts) return []
  if (isHalved(parts)) return partsOfHalf(parts, half)
  if (parts.length !== 2 || isWholeElective(parts)) return parts
  return parts.slice(half - 1, half)
}

/**
 * Մեկ տողով ներկայացվող մասը (Excel-ի շաբաթական տող). ընտրովի խմբի բոլոր
 * տարբերակները գրվում են միասին։
 */
export const mergedHalf = (parts: LessonPart[], half: Half): LessonPart | null => {
  const filled = partsOfHalf(parts, half).filter((part) => part.subject)
  if (filled.length === 0) return null
  const rows = filled.flatMap(alignedRows)
  return compactPart({
    subject: filled.map((part) => subjectWithoutGroup(part.subject)).join(' / '),
    lecturers: rows.map((row) => row.lecturer),
    rooms: rows.map((row) => row.room),
  })
}
