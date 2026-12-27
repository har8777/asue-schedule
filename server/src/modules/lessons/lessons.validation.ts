import { badRequest } from '../../core/http/http-error.ts'
import { normalizeName } from '../../core/utils/id.ts'
import { asRecord, requireArray, requireOneOf, requireString, stringList } from '../../core/validation/validators.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import { isLanguageSubject, planGroupCode } from '../curriculum/curriculum.constants.ts'
import {
  buildDaySlots,
  DAY_KEYS,
  DAY_LABELS,
  MAX_LESSON_PARTS,
  SLOT_KEYS,
  type DayKey,
  type SlotKey,
} from '../schedule-config/schedule-config.constants.ts'
import { canonicalParts, isHalved } from './lesson-halves.ts'
import type { Lesson, LessonKey, LessonPart, SaveLessonInput } from './lessons.types.ts'

/** Պատուհանում մեկ սյունակի դաշտերի առավելագույն քանակը։ */
const MAX_PART_FIELDS = 10

const uniqueNames = (names: string[]): string[] => {
  const seen = new Set<string>()
  return names.filter((name) => {
    const key = normalizeName(name)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Դասախոսների կամ լսարանների սյունակը։ Տողերի համարները պահվում են միայն այն
 * դեպքում, երբ մեջտեղում դատարկ դաշտ կա (տե՛ս LessonPart.roomRows)։
 */
const parseColumn = (
  names: unknown,
  rows: unknown,
  label: string,
  namesKey: 'lecturers' | 'rooms',
  rowsKey: 'lecturerRows' | 'roomRows',
): Partial<LessonPart> => {
  if (rows === undefined || rows === null) return { [namesKey]: uniqueNames(stringList(names, label)) }
  const list = stringList(names, label)
  const numbers = requireArray(rows, `${label}՝ տողերի համարները`, { max: MAX_PART_FIELDS })
  const isValid =
    numbers.length === list.length &&
    numbers.every(
      (row, index) =>
        Number.isInteger(row) &&
        Number(row) >= 0 &&
        Number(row) < MAX_PART_FIELDS &&
        (index === 0 || Number(row) > Number(numbers[index - 1])),
    )
  if (!isValid) throw badRequest(`${label}՝ տողերի համարները սխալ են`)
  const unique = uniqueNames(list)
  const kept = unique.map((name) => Number(numbers[list.indexOf(name)]))
  return { [namesKey]: unique, ...(kept.some((row, index) => row !== index) ? { [rowsKey]: kept } : {}) }
}

export const getCohortDaySlots = (cohort: Cohort, day: DayKey): SlotKey[] =>
  buildDaySlots(cohort.settings.daySlotStart[day] ?? '1-2')

/** Ստուգում է, որ վանդակը գոյություն ունի կուրսի աղյուսակում։ */
export const parseLessonKey = (cohort: Cohort, raw: { day: unknown; slot: unknown; streamId: unknown }): LessonKey => {
  const day = requireOneOf(raw.day, DAY_KEYS, 'Օր')
  const slot = requireOneOf(raw.slot, SLOT_KEYS, 'Դասաժամ')
  const streamId = requireString(raw.streamId, 'Հոսք', { max: 40 })

  if (!cohort.settings.days.includes(day)) throw badRequest(`${DAY_LABELS[day]}-ը ներառված չէ այս կուրսի դասացուցակում`)
  if (!getCohortDaySlots(cohort, day).includes(slot)) throw badRequest(`${slot} դասաժամը ներառված չէ այս օրվա աղյուսակում`)
  if (!cohort.settings.streams.some((stream) => stream.id === streamId)) throw badRequest('Նման հոսք գոյություն չունի')

  return { cohortId: cohort.id, day, slot, streamId }
}

/** Մաքրում է մասերը. դատարկ առարկայով մասը չի կարող ունենալ դասախոս կամ լսարան։ */
export const parseLessonParts = (value: unknown): LessonPart[] => {
  const rawParts = requireArray(value, 'Դասի մասեր', { min: 1, max: MAX_LESSON_PARTS * 2 })
  return rawParts.map((raw, index) => {
    const part = asRecord(raw, `${index + 1}-րդ մասը`)
    const subject = typeof part.subject === 'string' ? part.subject.trim().slice(0, 200) : ''
    if (part.half !== undefined && part.half !== 1 && part.half !== 2) {
      throw badRequest('Դասաժամի կեսը պետք է լինի 1 (համարիչ) կամ 2 (հայտարար)')
    }
    const half: Pick<LessonPart, 'half'> = part.half === undefined ? {} : { half: part.half }
    if (!subject) return { subject: '', lecturers: [], rooms: [], ...half }
    return {
      subject,
      ...parseColumn(part.lecturers, part.lecturerRows, 'Դասախոսներ', 'lecturers', 'lecturerRows'),
      ...parseColumn(part.rooms, part.roomRows, 'Լսարաններ', 'rooms', 'roomRows'),
      ...half,
    } as LessonPart
  })
}

export const isEmptyLesson = (parts: LessonPart[]): boolean => parts.every((part) => !part.subject)

/**
 * Մեկ վանդակում երկուսից ավելի մաս թույլատրվում է **միայն ընտրովի խմբի** համար։
 *
 * Վանդակի մոդելը երկու կես է (համարիչ/հայտարար), բայց ընտրովի խումբը («/կ11»)
 * մեկ վանդակում ցույց է տալիս իր բոլոր տարբերակները՝ ամեն մեկը իր դասախոսով և
 * լսարանով։ Այդ դեպքում բոլոր մասերը պետք է նույն խմբի կոդն ունենան։
 *
 * Խումբը կարող է լինել նաև միայն մեկ կեսում (տե՛ս lesson-halves.ts). այդ դեպքում
 * նույն կանոնը գործում է ամեն կեսի համար առանձին։
 */
export const assertPartsShape = (parts: LessonPart[]): void => {
  if (isHalved(parts)) {
    if (parts.some((part) => part.half === undefined)) throw badRequest('Բաժանված դասի ամեն մասը պետք է նշի իր կեսը')
    for (const half of [1, 2]) assertSingleOrElective(parts.filter((part) => part.half === half), 1)
    return
  }
  assertSingleOrElective(parts, 2)
}

const assertSingleOrElective = (parts: LessonPart[], maxPlain: number): void => {
  if (parts.length > MAX_LESSON_PARTS) throw badRequest(`Մեկ դասաժամում կարող է լինել առավելագույնը ${MAX_LESSON_PARTS} առարկա`)
  const filled = parts.filter((part) => part.subject)
  if (filled.length <= maxPlain) return
  const codes = filled.map((part) => planGroupCode(part.subject))
  const first = codes[0]
  // Օտար լեզուները սովորական առարկաներ են՝ մեկ վանդակում խումբ չեն կազմում
  const allElective = filled.every((part) => !isLanguageSubject(part.subject))
  if (!first || !allElective || codes.some((code) => code !== first)) {
    throw badRequest(
      maxPlain === 1
        ? 'Համարիչում կամ հայտարարում մեկից ավելի առարկա կարող է լինել միայն ընտրովի խմբի դեպքում (նույն «/կ» կոդով)'
        : 'Մեկ վանդակում երկուսից ավելի առարկա կարող է լինել միայն ընտրովի խմբի դեպքում (նույն «/կ» կոդով)',
    )
  }
}

export const parseSaveLessonInput = (cohort: Cohort, body: unknown): SaveLessonInput => {
  const record = asRecord(body)
  const parts = parseLessonParts(record.parts)
  assertPartsShape(parts)
  return {
    ...parseLessonKey(cohort, { day: record.day, slot: record.slot, streamId: record.streamId }),
    parts: canonicalParts(parts),
  }
}

/**
 * Բաժանում է կուրսի դասերը երեք խմբի՝ ցանցում տեղավորվող, ցանցից դուրս մնացած
 * և **չճանաչված**։
 *
 * Չճանաչված է այն դասը, որի `day`-ը շաբաթվա օր չէ (օր.՝ «2026-11-24»)։ Այդպիսի
 * դասը այլ մոդելով է գրված, և այս կոդը իրավունք չունի որոշելու, որ այն ավելորդ է։
 * Այն երբեք չի ջնջվում — չհասկացած տվյալը ջնջելը անվերադարձ կորուստ է։
 *
 * Այս ֆունկցիան միակ տեղն է, որտեղ որոշվում է, թե որ դասն է ջնջելի. և՛ կուրսի
 * կարգավորումները պահպանելիս, և՛ ուսումնական պլանը հաստատելիս օգտագործվում է սա։
 */
export const splitLessonsByGrid = (
  cohort: Cohort,
  lessons: Lesson[],
): { outside: Lesson[]; unknown: Lesson[] } => {
  const streamIds = new Set(cohort.settings.streams.map((stream) => stream.id))
  const isKnownDay = (day: string): day is DayKey => (DAY_KEYS as readonly string[]).includes(day)

  const unknown = lessons.filter((lesson) => !isKnownDay(lesson.day))
  const outside = lessons.filter(
    (lesson) =>
      isKnownDay(lesson.day) &&
      (!streamIds.has(lesson.streamId) ||
        !cohort.settings.days.includes(lesson.day) ||
        !getCohortDaySlots(cohort, lesson.day).includes(lesson.slot)),
  )
  return { outside, unknown }
}
