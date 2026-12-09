import { DAY_KEYS, partLabel, SLOT_KEYS, SLOTS_PER_DAY, type DayKey, type SlotKey } from './schedule.constants'
import type { SlotTime } from '../settings/settings.types'
import type { Cohort, CohortSettings, Lesson, LessonKey, LessonLocation, LessonPart, Occupant } from './schedule.types'

export const lessonKeyId = ({ day, slot, streamId }: LessonKey): string => `${day}|${slot}|${streamId}`

export const buildDaySlots = (start: SlotKey = '1-2'): SlotKey[] => {
  const startIndex = SLOT_KEYS.indexOf(start)
  return SLOT_KEYS.slice(startIndex, startIndex + SLOTS_PER_DAY)
}

export const getDaySlots = (settings: CohortSettings, day: DayKey): SlotKey[] =>
  buildDaySlots(settings.daySlotStart[day] ?? '1-2')

export const indexLessons = (lessons: Lesson[]): Map<string, Lesson> =>
  new Map(lessons.map((lesson) => [lessonKeyId(lesson), lesson]))

export const isLessonEmpty = (parts: LessonPart[]): boolean => parts.every((part) => !part.subject.trim())

/** Դասերը, որոնք դուրս կմնան աղյուսակից նոր կարգավորումներով (պետք է զգուշացնել)։ */
export const countLessonsOutsideGrid = (lessons: Lesson[], settings: CohortSettings): number => {
  const streamIds = new Set(settings.streams.map((stream) => stream.id))
  return lessons.filter(
    (lesson) =>
      !streamIds.has(lesson.streamId) ||
      !settings.days.includes(lesson.day) ||
      !getDaySlots(settings, lesson.day).includes(lesson.slot),
  ).length
}

/** Այսօրվա օրը, եթե այն կա աղյուսակում, հակառակ դեպքում՝ առաջին օրը։ */
export const pickInitialDay = (days: DayKey[]): DayKey => {
  const todayIndex = (new Date().getDay() + 6) % 7
  const today = DAY_KEYS[todayIndex] ?? 'monday'
  return days.includes(today) ? today : (days[0] ?? 'monday')
}

export const formatLocation = (location: LessonLocation): string => {
  const parts = [location.facultyName.replace(/ ֆակուլտետ$/, ''), location.cohortName, location.streamName]
  if (location.partsCount > 1) parts.push(partLabel(location.partIndex))
  return parts.join(' • ')
}

export const formatParts = (parts: LessonPart[] | null): string => {
  if (!parts || isLessonEmpty(parts)) return '—'
  return parts
    .map((part, index) => {
      const content = part.subject
        ? [part.subject, part.lecturers.join(', '), part.rooms.join(', ')].filter(Boolean).join(' / ')
        : '—'
      return parts.length > 1 ? `${partLabel(index)}: ${content}` : content
    })
    .join(' | ')
}

/** «1-ին», «2-րդ»… — կուրսի համարը անունից։ */
const ORDINAL_PATTERN = /(\d+)\s*-\s*(?:ին|րդ)/u

/**
 * Անունը բաժանում է «ընտանիքի» և համարի. «Հեռակա Սերվիս 2-րդ կուրս» →
 * ընտանիք՝ «հեռակա սերվիս կուրս», համար՝ 2։ Առանց համարի անունը մնում է
 * ամբողջությամբ և դասվում է ընտանիքի վերջում։
 */
const splitCohortName = (name: string): { family: string; order: number } => {
  const normalized = name.trim().replace(/\s+/g, ' ')
  const match = ORDINAL_PATTERN.exec(normalized)
  if (!match) return { family: normalized.toLocaleLowerCase('hy'), order: Number.MAX_SAFE_INTEGER }
  const family = `${normalized.slice(0, match.index)} ${normalized.slice(match.index + match[0].length)}`
  return { family: family.replace(/\s+/g, ' ').trim().toLocaleLowerCase('hy'), order: Number(match[1]) }
}

/**
 * Կուրսերը դասավորվում են ընտանիքներով. «Սերվիս 1-ին», «Սերվիս 2-րդ»… իրար
 * հետևից, այլ ոչ թե ցրված ցանկի սկզբում ու վերջում։ Ընտանիքների հերթը որոշում
 * է առաջին հանդիպածի `sortOrder`-ը, որպեսզի ադմինի ընտրած կարգը պահպանվի։
 */
export const sortCohorts = (cohorts: Cohort[]): Cohort[] => {
  const byOrder = [...cohorts].sort((a, b) =>
    a.kind === b.kind ? a.sortOrder - b.sortOrder : a.kind === 'year' ? -1 : 1,
  )
  const keyOf = (cohort: Cohort): string => `${cohort.kind}|${splitCohortName(cohort.name).family}`
  const familyRank = new Map<string, number>()
  for (const cohort of byOrder) {
    const key = keyOf(cohort)
    if (!familyRank.has(key)) familyRank.set(key, familyRank.size)
  }
  return byOrder.sort((a, b) => {
    const rank = (familyRank.get(keyOf(a)) ?? 0) - (familyRank.get(keyOf(b)) ?? 0)
    if (rank !== 0) return rank
    const order = splitCohortName(a.name).order - splitCohortName(b.name).order
    return order !== 0 ? order : a.sortOrder - b.sortOrder
  })
}

const normalizeName = (name: string): string => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hy')

/**
 * Դասախոսի կամ լսարանի ընտրության տարբերակներ դասի կոնկրետ մասի համար։
 * Տարբերակը ոչ ակտիվ է, եթե՝
 * - նույն ժամին զբաղված է այլ վանդակում/ֆակուլտետում (ամբողջական դասը զբաղեցնում է երկու կեսն էլ),
 * - արդեն նշված է նույն վանդակի մյուս մասում։
 */
/**
 * Նույն օրվա/ժամի մյուս հոսքերում նույն առարկան արդեն ունի՞ լսարան և դասախոս։
 * Հոսքերը սովորաբար միասին են լսում, ուստի լսարանը նույնն է՝ ավտոմատ լրացվում է
 * (մնում է խմբագրելի)։
 */
export const siblingStreamPart = (
  lessons: Lesson[],
  key: LessonKey,
  subject: string,
): { lecturers: string[]; rooms: string[] } | null => {
  const wanted = normalizeName(subject)
  if (!wanted) return null
  for (const lesson of lessons) {
    if (lesson.day !== key.day || lesson.slot !== key.slot || lesson.streamId === key.streamId) continue
    for (const part of lesson.parts) {
      if (normalizeName(part.subject) !== wanted) continue
      if (part.rooms.length > 0 || part.lecturers.length > 0) {
        return { lecturers: part.lecturers, rooms: part.rooms }
      }
    }
  }
  return null
}

/**
 * Տվյալ առարկան արդեն ունեցած դասերի դասախոսները՝ ցուցակի սկզբում։ Նույն դասընթացը
 * սովորաբար նույն մարդիկ են վարում, ուստի ընտրելը հեշտանում է։
 */
export const lecturersForSubject = (lessons: Lesson[], subject: string): string[] => {
  const key = normalizeName(subject)
  if (!key) return []
  const names = new Map<string, string>()
  for (const lesson of lessons) {
    for (const part of lesson.parts) {
      if (normalizeName(part.subject) !== key) continue
      for (const name of part.lecturers) {
        if (!names.has(normalizeName(name))) names.set(normalizeName(name), name)
      }
    }
  }
  return [...names.values()]
}

/** Առաջարկները դասավորում է այնպես, որ `preferred`-ի անունները լինեն սկզբում։ */
export const sortByPreferred = <T extends { value: string }>(options: T[], preferred: string[]): T[] => {
  if (preferred.length === 0) return options
  const rank = new Map(preferred.map((name, index) => [normalizeName(name), index]))
  return [...options].sort((a, b) => {
    const left = rank.get(normalizeName(a.value)) ?? Number.MAX_SAFE_INTEGER
    const right = rank.get(normalizeName(b.value)) ?? Number.MAX_SAFE_INTEGER
    return left - right
  })
}

export const buildResourceOptions = (
  catalogNames: string[],
  occupants: Occupant[],
  parts: LessonPart[],
  partIndex: number,
  field: 'lecturers' | 'rooms',
): { value: string; disabledReason?: string }[] => {
  const partsCount = parts.length
  const names = new Map<string, string>()
  for (const name of [...catalogNames, ...occupants.map((occupant) => occupant.name)]) {
    if (!names.has(normalizeName(name))) names.set(normalizeName(name), name)
  }

  return [...names.entries()].map(([key, value]) => {
    const busy = occupants.find(
      (occupant) =>
        normalizeName(occupant.name) === key &&
        (occupant.partsCount === 1 || partsCount === 1 || occupant.partIndex === partIndex),
    )
    if (busy) return { value, disabledReason: `զբաղված է՝ ${formatLocation(busy.location)}` }

    // Նույն լսարանը համարիչում և հայտարարում թույլատրվում է՝ դրանք տարբեր շաբաթներ են։
    // Դասախոսի համար սահմանափակումը մնում է՝ կրկնակի գրելուց խուսափելու համար։
    if (field === 'lecturers') {
      const otherPart = parts.findIndex(
        (part, index) => index !== partIndex && part[field].some((item) => normalizeName(item) === key),
      )
      if (otherPart >= 0) return { value, disabledReason: `արդեն նշված է «${partLabel(otherPart)}»-ում` }
    }
    return { value }
  })
}

/** Դասաժամի ժամերը. կուրսի ուսումնական պլանով հաստատվածը գերակայում է ընդհանուրին։ */
export const resolveSlotTime = (
  settings: CohortSettings,
  globalTimes: Record<SlotKey, SlotTime>,
  slot: SlotKey,
): SlotTime => settings.slotTimes?.[slot] ?? globalTimes[slot]
