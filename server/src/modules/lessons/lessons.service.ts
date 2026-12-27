import type { Database } from '../../core/database/database.ts'
import { conflict, notFound } from '../../core/http/http-error.ts'
import { normalizeName } from '../../core/utils/id.ts'
import { createId, nowIso } from '../../core/utils/id.ts'
import { assertFacultyAccess, hasFullScope } from '../auth/auth.guards.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { CatalogService } from '../catalog/catalog.service.ts'
import type { ChangeLogRepository } from '../change-log/change-log.repository.ts'
import type { CohortsRepository } from '../cohorts/cohorts.repository.ts'
import type { CurriculumService } from '../curriculum/curriculum.service.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import type { DivisionsRepository } from '../divisions/divisions.repository.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { Faculty } from '../faculties/faculties.types.ts'
import { detectConflictsFor } from './conflict-detector.ts'
import { isHalved, mergeSharedHalves, partPosition, sharedCodeAt } from './lesson-halves.ts'
import type { LessonsRepository } from './lessons.repository.ts'
import type {
  Lesson,
  LessonKey,
  LessonLocation,
  LessonPart,
  LessonWithContext,
  SaveLessonInput,
  ScheduleConflict,
  SlotOccupancy,
} from './lessons.types.ts'
import { isEmptyLesson } from './lessons.validation.ts'
import { sharedElectiveCode } from './shared-elective.ts'

export interface CohortSchedule {
  faculty: Faculty
  cohort: Cohort
  lessons: Lesson[]
}

export interface SaveLessonResult {
  lesson: Lesson | null
  conflicts: ScheduleConflict[]
}

/** Մյուս հոսքի վանդակի փոփոխությունը. `parts: null`՝ վանդակը ջնջվում է։ */
interface StreamChange {
  key: LessonKey
  existing: Lesson | null
  parts: LessonPart[] | null
}

/**
 * Դասը պահպանելուն հետևող գործողությունները։ Քննագրաֆիկի «Դասախոս» դաշտը
 * լրացվում է հենց այստեղից, բայց դասերի մոդուլը քննությունների մասին ոչինչ
 * չգիտի՝ ստանում է միայն այս կանչը։
 */
export interface LessonHooks {
  onLessonSaved?: (user: AuthUser, cohortId: string) => void
}

export class LessonsService {
  private readonly db: Database
  private readonly lessons: LessonsRepository
  private readonly cohorts: CohortsRepository
  private readonly faculties: FacultiesRepository
  private readonly divisions: DivisionsRepository
  private readonly catalog: CatalogService
  private readonly curriculum: CurriculumService
  private readonly changeLog: ChangeLogRepository
  private readonly hooks: LessonHooks

  constructor(
    db: Database,
    lessons: LessonsRepository,
    cohorts: CohortsRepository,
    faculties: FacultiesRepository,
    divisions: DivisionsRepository,
    catalog: CatalogService,
    curriculum: CurriculumService,
    changeLog: ChangeLogRepository,
    hooks: LessonHooks = {},
  ) {
    this.hooks = hooks
    this.db = db
    this.lessons = lessons
    this.cohorts = cohorts
    this.faculties = faculties
    this.divisions = divisions
    this.catalog = catalog
    this.curriculum = curriculum
    this.changeLog = changeLog
  }

  getCohortContext(cohortId: string): { cohort: Cohort; faculty: Faculty } {
    const cohort = this.cohorts.findById(cohortId)
    if (!cohort) throw notFound('Կուրսը չի գտնվել')
    const faculty = this.faculties.findById(cohort.facultyId)
    if (!faculty) throw notFound('Ֆակուլտետը չի գտնվել')
    return { cohort, faculty }
  }

  /** Սևագիր կուրսի (կամ ֆակուլտետի) դասացուցակը տեսնում է միայն գլխավոր ադմինը։ */
  /**
   * Կուրսի մասնաշենքը։ Կցված բաժինը կարող է ունենալ սեփականը, հակառակ դեպքում
   * օգտագործվում է մայր ֆակուլտետինը (լսարանների բախումը ստուգվում է միասին)։
   */
  private resolveBuilding(cohort: Cohort, faculty: Faculty): string {
    if (!cohort.divisionId) return faculty.building
    return this.divisions.findById(cohort.divisionId)?.building || faculty.building
  }

  getSchedule(cohortId: string, user: AuthUser | null = null): CohortSchedule {
    const { cohort, faculty } = this.getCohortContext(cohortId)
    if (!hasFullScope(user) && (!cohort.isPublished || !faculty.isPublished)) {
      throw notFound('Կուրսը չի գտնվել')
    }
    return { faculty, cohort, lessons: this.lessons.findByCohort(cohortId) }
  }

  /**
   * Տվյալ ժամին զբաղված դասախոսները (ամբողջ համալսարանում) և լսարանները (նույն մասնաշենքում)՝
   * բացառությամբ խմբագրվող վանդակի։ Խմբագրիչը դրանք ցույց է տալիս որպես ոչ ակտիվ։
   */
  getOccupancy(key: LessonKey): SlotOccupancy {
    const { cohort, faculty } = this.getCohortContext(key.cohortId)
    const building = normalizeName(this.resolveBuilding(cohort, faculty))
    const others = this.lessons
      .findWithContext({ day: key.day, slot: key.slot })
      .filter((lesson) => !(lesson.cohortId === key.cohortId && lesson.streamId === key.streamId))

    const occupancy: SlotOccupancy = { lecturers: [], rooms: [] }
    for (const lesson of others) {
      lesson.parts.forEach((part, partIndex) => {
        // Նույն կուրսի ընդհանուր ընտրովին մյուս հոսքերում նույն դասն է՝ զբաղվածություն չէ
        if (lesson.cohortId === key.cohortId && sharedCodeAt(lesson.parts, partIndex)) return
        const position = partPosition(lesson.parts, partIndex)
        const location: LessonLocation = {
          facultyId: lesson.facultyId,
          facultyName: lesson.facultyName,
          cohortId: lesson.cohortId,
          cohortName: lesson.cohortName,
          streamId: lesson.streamId,
          streamName: lesson.streamName,
          ...position,
        }
        const base = { ...position, location }
        part.lecturers.forEach((name) => occupancy.lecturers.push({ ...base, name }))
        if (normalizeName(lesson.building) === building) {
          part.rooms.forEach((name) => occupancy.rooms.push({ ...base, name }))
        }
      })
    }
    return occupancy
  }

  checkConflicts(input: SaveLessonInput): ScheduleConflict[] {
    if (isEmptyLesson(input.parts)) return []
    const { cohort, faculty } = this.getCohortContext(input.cohortId)
    const target: LessonWithContext = {
      ...input,
      id: 'candidate',
      updatedAt: nowIso(),
      updatedBy: null,
      facultyId: faculty.id,
      facultyName: faculty.name,
      facultyShortName: faculty.shortName,
      building: this.resolveBuilding(cohort, faculty),
      cohortName: cohort.name,
      streamName: cohort.settings.streams.find((stream) => stream.id === input.streamId)?.name ?? input.streamId,
    }
    // Ընդհանուր ընտրովին փոխարինում է կուրսի մյուս հոսքերի դասերը նույն ժամին,
    // ուստի դրանց հետ չի համեմատվում
    const isShared = !isHalved(input.parts) && sharedElectiveCode(input.parts) !== null
    const before = this.lessons.findOne(input)?.parts ?? null
    const hasHalves = !isShared && (isHalved(input.parts) || isHalved(before))
    const sameTime = this.lessons
      .findWithContext({ day: input.day, slot: input.slot })
      .filter((lesson) => !(isShared && lesson.cohortId === input.cohortId))
      .flatMap((lesson) => {
        // Կեսում դրված ընտրովին կուրսի մյուս հոսքերում փոխում է միայն այդ կեսը.
        // համեմատվում է այն, ինչ կլինի պահպանելուց հետո
        if (!hasHalves || lesson.cohortId !== input.cohortId) return [lesson]
        const parts = mergeSharedHalves(before, input.parts, lesson.parts)
        return parts ? [{ ...lesson, parts }] : []
      })
    // Տրամադրված լսարանը ստուգվում է իր ֆիզիկական հասցեով (Կ205 = Կառավարման 205)
    return detectConflictsFor(target, sameTime, this.catalog.roomResolver())
  }

  /**
   * Պահպանում է դասը։ Ցանկացած բախման դեպքում (դասախոսը կամ լսարանը նույն ժամին
   * այլ տեղում, կամ կրկնություն նույն վանդակի մասերում) վերադարձնում է 409, և
   * շրջանցելու հնարավորություն չկա։
   */
  save(user: AuthUser, input: SaveLessonInput): SaveLessonResult {
    const { cohort, faculty } = this.getCohortContext(input.cohortId)
    assertFacultyAccess(user, faculty.id)

    if (isEmptyLesson(input.parts)) {
      this.remove(user, input)
      return { lesson: null, conflicts: [] }
    }

    const conflicts = this.checkConflicts(input)
    if (conflicts.length > 0) {
      throw conflict('Դասախոսը կամ լսարանը այդ ժամին արդեն զբաղված է։ Ընտրեք այլ տարբերակ։', { conflicts })
    }
    const electiveCode = isHalved(input.parts) ? null : sharedElectiveCode(input.parts)
    if (electiveCode) return this.saveSharedElective(user, cohort, faculty, input, conflicts)

    // Հաստատված ուսումնական պլանի ժամաքանակից ավել նշել հնարավոր չէ
    this.curriculum.assertWithinHours(cohort, input)
    const previous = this.lessons.findOne(input)?.parts ?? null
    const hasHalves = isHalved(input.parts) || isHalved(previous)
    const others = hasHalves ? this.otherStreamsAfter(cohort, input, previous, input.parts) : []
    for (const { key, parts } of others) if (parts) this.curriculum.assertWithinHours(cohort, { ...key, parts })

    return this.db.transaction(() => {
      const existing = this.lessons.findOne(input)
      // Ընդհանուր ընտրովին այլ դասով փոխարինելիս այն հանվում է բոլոր հոսքերից
      this.applyToStreams(user, cohort, faculty, others)
      const previousCode = existing && !hasHalves ? sharedElectiveCode(existing.parts) : null
      if (previousCode) this.removeSharedCopies(user, cohort, faculty, input, previousCode)
      const lesson: Lesson = {
        id: existing?.id ?? createId(),
        cohortId: input.cohortId,
        day: input.day,
        slot: input.slot,
        streamId: input.streamId,
        parts: input.parts,
        updatedAt: nowIso(),
        updatedBy: user.id,
      }
      this.lessons.upsert(lesson)
      this.catalog.learnFromParts(faculty.id, input.parts)
      this.changeLog.insert({
        userId: user.id,
        userName: user.displayName,
        facultyId: faculty.id,
        cohortId: cohort.id,
        cohortName: cohort.name,
        action: 'lesson.save',
        day: input.day,
        slot: input.slot,
        streamId: input.streamId,
        before: existing?.parts ?? null,
        after: input.parts,
      })
      this.hooks.onLessonSaved?.(user, cohort.id)
      return { lesson, conflicts }
    })
  }

  /**
   * Ընդհանուր ընտրովին գրվում է կուրսի **բոլոր հոսքերում** նույն օրը, նույն
   * ժամին՝ փոխարինելով այնտեղ եղած դասը։ Ժամաքանակը ստուգվում է ամեն հոսքի համար։
   */
  private saveSharedElective(
    user: AuthUser,
    cohort: Cohort,
    faculty: Faculty,
    input: SaveLessonInput,
    conflicts: ScheduleConflict[],
  ): SaveLessonResult {
    const streamIds = cohort.settings.streams.map((stream) => stream.id)
    if (!streamIds.includes(input.streamId)) streamIds.push(input.streamId)
    for (const streamId of streamIds) this.curriculum.assertWithinHours(cohort, { ...input, streamId })

    return this.db.transaction(() => {
      let saved: Lesson | null = null
      for (const streamId of streamIds) {
        const key: LessonKey = { cohortId: input.cohortId, day: input.day, slot: input.slot, streamId }
        const existing = this.lessons.findOne(key)
        const lesson: Lesson = {
          id: existing?.id ?? createId(),
          ...key,
          parts: input.parts,
          updatedAt: nowIso(),
          updatedBy: user.id,
        }
        this.lessons.upsert(lesson)
        if (streamId === input.streamId) saved = lesson
        this.changeLog.insert({
          userId: user.id,
          userName: user.displayName,
          facultyId: faculty.id,
          cohortId: cohort.id,
          cohortName: cohort.name,
          action: 'lesson.save',
          day: input.day,
          slot: input.slot,
          streamId,
          before: existing?.parts ?? null,
          after: input.parts,
        })
      }
      this.catalog.learnFromParts(faculty.id, input.parts)
      this.hooks.onLessonSaved?.(user, cohort.id)
      return { lesson: saved, conflicts }
    })
  }

  /**
   * Կուրսի մյուս հոսքերի այն վանդակները, որոնք փոխվում են, երբ այս հոսքում կեսում
   * դրված ընտրովին `before`-ից դառնում է `after` (տե՛ս mergeSharedHalves)։
   */
  private otherStreamsAfter(
    cohort: Cohort,
    source: LessonKey,
    before: LessonPart[] | null,
    after: LessonPart[] | null,
  ): StreamChange[] {
    return cohort.settings.streams
      .filter((stream) => stream.id !== source.streamId)
      .flatMap((stream) => {
        const key: LessonKey = { cohortId: source.cohortId, day: source.day, slot: source.slot, streamId: stream.id }
        const existing = this.lessons.findOne(key)
        const parts = mergeSharedHalves(before, after, existing?.parts ?? null)
        return parts === (existing?.parts ?? null) ? [] : [{ key, existing, parts }]
      })
  }

  /** Գրում է `otherStreamsAfter`-ի հաշված փոփոխությունները՝ ամեն մեկը պատմության իր տողով։ */
  private applyToStreams(user: AuthUser, cohort: Cohort, faculty: Faculty, changes: StreamChange[]): void {
    for (const { key, existing, parts } of changes) {
      if (parts) {
        this.lessons.upsert({ id: existing?.id ?? createId(), ...key, parts, updatedAt: nowIso(), updatedBy: user.id })
      } else {
        this.lessons.delete(key)
      }
      this.changeLog.insert({
        userId: user.id,
        userName: user.displayName,
        facultyId: faculty.id,
        cohortId: cohort.id,
        cohortName: cohort.name,
        action: parts ? 'lesson.save' : 'lesson.delete',
        day: key.day,
        slot: key.slot,
        streamId: key.streamId,
        before: existing?.parts ?? null,
        after: parts,
      })
    }
  }

  /** Ջնջում է ընդհանուր ընտրովու օրինակները կուրսի մյուս հոսքերից (նույն օր, նույն ժամ)։ */
  private removeSharedCopies(user: AuthUser, cohort: Cohort, faculty: Faculty, key: LessonKey, code: string): void {
    for (const stream of cohort.settings.streams) {
      if (stream.id === key.streamId) continue
      const copyKey: LessonKey = { cohortId: key.cohortId, day: key.day, slot: key.slot, streamId: stream.id }
      const copy = this.lessons.findOne(copyKey)
      if (!copy || sharedElectiveCode(copy.parts) !== code) continue
      this.lessons.delete(copyKey)
      this.changeLog.insert({
        userId: user.id,
        userName: user.displayName,
        facultyId: faculty.id,
        cohortId: cohort.id,
        cohortName: cohort.name,
        action: 'lesson.delete',
        day: key.day,
        slot: key.slot,
        streamId: stream.id,
        before: copy.parts,
        after: null,
      })
    }
  }

  remove(user: AuthUser, key: LessonKey): void {
    const { cohort, faculty } = this.getCohortContext(key.cohortId)
    assertFacultyAccess(user, faculty.id)
    const existing = this.lessons.findOne(key)
    if (!existing) return

    this.db.transaction(() => {
      // Ընդհանուր ընտրովին ջնջվում է բոլոր հոսքերից միասին
      if (isHalved(existing.parts)) {
        this.applyToStreams(user, cohort, faculty, this.otherStreamsAfter(cohort, key, existing.parts, null))
      }
      const code = isHalved(existing.parts) ? null : sharedElectiveCode(existing.parts)
      if (code) this.removeSharedCopies(user, cohort, faculty, key, code)
      this.lessons.delete(key)
      this.changeLog.insert({
        userId: user.id,
        userName: user.displayName,
        facultyId: faculty.id,
        cohortId: cohort.id,
        cohortName: cohort.name,
        action: 'lesson.delete',
        day: key.day,
        slot: key.slot,
        streamId: key.streamId,
        before: existing.parts,
        after: null,
      })
    })
  }

  clearCohort(user: AuthUser, cohortId: string): { deleted: number } {
    const { cohort, faculty } = this.getCohortContext(cohortId)
    assertFacultyAccess(user, faculty.id)
    return this.db.transaction(() => {
      const deleted = this.lessons.deleteByCohort(cohortId)
      this.changeLog.insert({
        userId: user.id,
        userName: user.displayName,
        facultyId: faculty.id,
        cohortId,
        cohortName: cohort.name,
        action: 'cohort.clear',
        day: '',
        slot: '',
        streamId: '',
        before: null,
        after: null,
      })
      return { deleted }
    })
  }
}
