import { normalizeName } from '../../core/utils/id.ts'
import { halfOf, isHalved, partPosition, sharedCodeAt } from './lesson-halves.ts'
import type { ConflictKind, LessonLocation, LessonWithContext, ScheduleConflict } from './lessons.types.ts'

interface Usage {
  kind: ConflictKind
  key: string
  displayName: string
  lessonId: string
  partIndex: number
  partsCount: number
  /** Զբաղեցրած կեսը, `null`՝ ամբողջ դասաժամը։ */
  half: number | null
  /** Վանդակում ընտրովի խումբը կեսում է (մասերը նշում են իրենց կեսը)։ */
  isHalved: boolean
  /** Կուրսի ընդհանուր ընտրովու բանալին, `null`՝ եթե ընդհանուր չէ։ */
  shareKey: string | null
  location: LessonLocation
}

/**
 * Երկու մաս զբաղեցնում են նույն ժամանակը, եթե դրանցից մեկը ամբողջական դաս է
 * (մեկ մաս), կամ երկուսն էլ նույն հերթական մասն են (օր.՝ երկուսն էլ «Համարիչ»)։
 * Կեսում դրված ընտրովի խմբի հետ համեմատվում են կեսերը, ոչ թե մասի համարը։
 */
const partsOverlap = (a: Usage, b: Usage): boolean =>
  a.isHalved || b.isHalved
    ? a.half === null || b.half === null || a.half === b.half
    : a.partsCount === 1 || b.partsCount === 1 || a.partIndex === b.partIndex

const toLocation = (lesson: LessonWithContext, partIndex: number): LessonLocation => ({
  facultyId: lesson.facultyId,
  facultyName: lesson.facultyName,
  cohortId: lesson.cohortId,
  cohortName: lesson.cohortName,
  streamId: lesson.streamId,
  streamName: lesson.streamName,
  ...partPosition(lesson.parts, partIndex),
})

/**
 * Ուրիշ ֆակուլտետից տրամադրված լսարանը վերադարձնում է իր **ֆիզիկական** հասցեին։
 * «Կ205»-ը Հաշվապահականի մոտ նույն սենյակն է, ինչ Կառավարման «205»-ը, ուստի
 * առանց այս քայլի երկու ֆակուլտետ կարող էին նույն ժամին զբաղեցնել նույն լսարանը։
 */
export type RoomResolver = (facultyId: string, roomName: string) => { building: string; name: string } | null

const collectUsages = (lessons: LessonWithContext[], resolveRoom?: RoomResolver): Usage[] =>
  lessons.flatMap((lesson) =>
    lesson.parts.flatMap((part, partIndex) => {
      const sharedCode = sharedCodeAt(lesson.parts, partIndex)
      const base = {
        lessonId: lesson.id,
        partIndex,
        partsCount: lesson.parts.length,
        half: halfOf(lesson.parts, partIndex),
        isHalved: isHalved(lesson.parts),
        shareKey: sharedCode ? `${lesson.cohortId}|${sharedCode}` : null,
        location: toLocation(lesson, partIndex),
      }
      return [
        ...part.lecturers.map((name) => ({ ...base, kind: 'lecturer' as const, key: normalizeName(name), displayName: name })),
        ...part.rooms.map((name) => {
          const physical = resolveRoom?.(lesson.facultyId, name) ?? null
          return {
            ...base,
            kind: 'room' as const,
            // Լսարանը բախվում է միայն նույն մասնաշենքի ներսում
            key: `${normalizeName(physical?.building ?? lesson.building)}|${normalizeName(physical?.name ?? name)}`,
            displayName: name,
          }
        }),
      ]
    }),
  )

/** Գտնում է բախումները նույն օրվա և դասաժամի դասերի միջև։ */
const detectInGroup = (lessons: LessonWithContext[], resolveRoom?: RoomResolver): ScheduleConflict[] => {
  if (lessons.length === 0) return []
  const { day, slot } = lessons[0]
  // Նույն կուրսի ընդհանուր ընտրովին բոլոր հոսքերում նույն դասն է. հոսքերի միջև
  // նույն դասախոսը կամ լսարանը բախում չէ (տե՛ս shared-elective.ts)
  const isSameShared = (a: Usage, b: Usage): boolean => a.shareKey !== null && a.shareKey === b.shareKey
  const byKey = new Map<string, Usage[]>()
  for (const usage of collectUsages(lessons, resolveRoom)) {
    const groupKey = `${usage.kind}:${usage.key}`
    byKey.set(groupKey, [...(byKey.get(groupKey) ?? []), usage])
  }

  const conflicts: ScheduleConflict[] = []
  for (const usages of byKey.values()) {
    if (usages.length < 2) continue
    const external = new Set<Usage>()
    const internalByLesson = new Map<string, Set<Usage>>()

    usages.forEach((a, i) => {
      usages.slice(i + 1).forEach((b) => {
        if (a.lessonId !== b.lessonId) {
          if (isSameShared(a, b)) return
          if (partsOverlap(a, b)) {
            external.add(a)
            external.add(b)
          }
          return
        }
        // Համարիչն ու հայտարարը տարբեր շաբաթներ են. նույն վանդակում բախում է միայն
        // նույն ժամանակը, այսինքն՝ նույն կեսի կամ լրիվ ընտրովի խմբի առարկաները
        const isSameTime = a.half === null || b.half === null || a.half === b.half
        if (a.partIndex !== b.partIndex && isSameTime) {
          const set = internalByLesson.get(a.lessonId) ?? new Set<Usage>()
          set.add(a)
          set.add(b)
          internalByLesson.set(a.lessonId, set)
        }
      })
    })

    const { kind, displayName } = usages[0]
    if (external.size > 0) {
      conflicts.push({ kind, name: displayName, day, slot, isInternal: false, locations: [...external].map((u) => u.location) })
    }
    // Խմբի ներսում նույն լսարանի կրկնությունը բախում չի համարվում
    if (kind === 'room') continue
    for (const set of internalByLesson.values()) {
      conflicts.push({ kind, name: displayName, day, slot, isInternal: true, locations: [...set].map((u) => u.location) })
    }
  }
  return conflicts
}

/** Ամբողջ համալսարանի բախումների հաշվետվություն։ */
export const detectAllConflicts = (lessons: LessonWithContext[], resolveRoom?: RoomResolver): ScheduleConflict[] => {
  const groups = new Map<string, LessonWithContext[]>()
  for (const lesson of lessons) {
    const key = `${lesson.day}|${lesson.slot}`
    groups.set(key, [...(groups.get(key) ?? []), lesson])
  }
  return [...groups.values()].flatMap((group) => detectInGroup(group, resolveRoom))
}

/** Ստուգում է մեկ դասը նույն ժամի մյուս դասերի հետ և վերադարձնում միայն դրան վերաբերող բախումները։ */
export const detectConflictsFor = (
  target: LessonWithContext,
  sameTimeLessons: LessonWithContext[],
  resolveRoom?: RoomResolver,
): ScheduleConflict[] => {
  const others = sameTimeLessons.filter(
    (lesson) => !(lesson.cohortId === target.cohortId && lesson.streamId === target.streamId),
  )
  return detectInGroup([target, ...others], resolveRoom).filter((conflict) =>
    conflict.locations.some((location) => location.cohortId === target.cohortId && location.streamId === target.streamId),
  )
}
