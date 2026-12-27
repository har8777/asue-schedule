import { DAY_KEYS, partLabel, SLOT_KEYS, SLOTS_PER_DAY, type DayKey, type SlotKey } from './schedule.constants'
import { partPosition } from './lesson-halves'
import { expandPart } from './lesson-rows'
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
      return parts.length > 1 ? `${partLabel(partPosition(parts, index).partIndex)}: ${content}` : content
    })
    .join(' | ')
}

/**
 * Դասացուցակի ցանկերում կուրսերը դասավորվում են **ճիշտ այնպես, ինչպես ադմինը
 * դասավորել է** վահանակի «Դասավորել» պատուհանում (`sortOrder`)։ Ոչ մի
 * ավտոմատ խմբավորում կամ վերադասավորում չի կիրառվում, որպեսզի արդյունքը
 * կանխատեսելի լինի։ Քննագրաֆիկը ունի իր առանձին կարգը՝ `sortExamCohorts`։
 */
export const sortCohorts = (cohorts: Cohort[]): Cohort[] =>
  [...cohorts].sort((a, b) => (a.sortOrder !== b.sortOrder ? a.sortOrder - b.sortOrder : a.name.localeCompare(b.name, 'hy')))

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
        // Դաշտերի տեղերով՝ պատուհանում նույն տողերում լրացնելու համար
        const { lecturers, rooms } = expandPart(part)
        return { lecturers, rooms }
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
  const position = partPosition(parts, partIndex)
  const names = new Map<string, string>()
  for (const name of [...catalogNames, ...occupants.map((occupant) => occupant.name)]) {
    if (!names.has(normalizeName(name))) names.set(normalizeName(name), name)
  }

  return [...names.entries()].map(([key, value]) => {
    const busy = occupants.find(
      (occupant) =>
        normalizeName(occupant.name) === key &&
        (occupant.partsCount === 1 || position.partsCount === 1 || occupant.partIndex === position.partIndex),
    )
    if (busy) return { value, disabledReason: `զբաղված է՝ ${formatLocation(busy.location)}` }

    // Նույն դասախոսն ու լսարանը համարիչում և հայտարարում թույլատրվում են՝ դրանք տարբեր
    // շաբաթներ են։ Փակ է միայն նույն ժամին (ընտրովի խմբում) արդեն նշված դասախոսը։
    if (field === 'lecturers') {
      const otherPart = parts.findIndex(
        (part, index) =>
          index !== partIndex &&
          part.half === parts[partIndex]?.half &&
          part[field].some((item) => normalizeName(item) === key),
      )
      if (otherPart >= 0) return { value, disabledReason: `արդեն նշված է «${partLabel(partPosition(parts, otherPart).partIndex)}»-ում` }
    }
    return { value }
  })
}

/**
 * «Ժամ» վանդակի գրվածքը. ձեռքով փոխվածը (օր.՝ «16:00–17:20»), իսկ եթե չկա՝
 * դասաժամի համարը (օր.՝ «1-2»)։
 */
export const resolveSlotLabel = (settings: CohortSettings, day: string, slot: SlotKey): string =>
  settings.slotLabels?.[day]?.[slot] ?? slot

/** Դասաժամի ժամերը. կուրսի ուսումնական պլանով հաստատվածը գերակայում է ընդհանուրին։ */
export const resolveSlotTime = (
  settings: CohortSettings,
  globalTimes: Record<SlotKey, SlotTime>,
  slot: SlotKey,
): SlotTime => settings.slotTimes?.[slot] ?? globalTimes[slot]
