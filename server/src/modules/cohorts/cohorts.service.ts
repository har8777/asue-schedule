import type { Database } from '../../core/database/database.ts'
import { badRequest, conflict, forbidden, notFound } from '../../core/http/http-error.ts'
import { createId } from '../../core/utils/id.ts'
import { asRecord, requireArray, requireOneOf, requireString, optionalString } from '../../core/validation/validators.ts'
import { PERMISSIONS, USER_ROLES } from '../auth/auth.constants.ts'
import { assertFacultyAccess, assertPermission, hasFullScope } from '../auth/auth.guards.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { ChangeLogRepository } from '../change-log/change-log.repository.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { LessonsRepository } from '../lessons/lessons.repository.ts'
import { splitLessonsByGrid } from '../lessons/lessons.validation.ts'
import {
  DAY_KEYS,
  MAX_GROUPS,
  MAX_STREAMS,
  MIN_STREAMS,
  SLOT_KEYS,
  type DayKey,
  type SlotKey,
} from '../schedule-config/schedule-config.constants.ts'
import { withStructureGroups } from './cohort-groups.ts'
import { createDefaultCohortSettings } from './cohorts.constants.ts'
import type { CohortsRepository } from './cohorts.repository.ts'
import type { Cohort, CohortGroup, CohortKind, CohortSettings, CohortStream } from './cohorts.types.ts'

const COHORT_KINDS: CohortKind[] = ['year', 'program']
/** Որ ցանկի հերթականությունն է փոխվում. դասացուցակի՞, թե՞ քննագրաֆիկի։ */
const COHORT_ORDER_SCOPES = ['schedule', 'exams'] as const
/** Օրվա առաջին դասաժամը կարող է լինել մինչև 13-14 (ինչպես հին տարբերակում)։ */
export const ALLOWED_DAY_STARTS: SlotKey[] = SLOT_KEYS.slice(0, 7)
const STREAM_ID_PATTERN = /^stream-\d{1,2}$/
/** Խմբի id-ն՝ `group-1`, `group-2`… ։ */
const GROUP_ID_PATTERN = /^group-\d{1,2}$/
/** Նստաշրջանային (հեռակա) օրը՝ ամսաթիվ, օր.՝ 2026-11-09։ */
const SESSION_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
/** «Ժամ» վանդակի գրվածքի առավելագույն երկարությունը (օր.՝ «16:00–17:20»)։ */
export const MAX_SLOT_LABEL_LENGTH = 30

export interface UpdateCohortResult {
  cohort: Cohort
  removedLessons: number
  /** Դասեր, որոնց օրը այս կոդը չի ճանաչում — պահվել են, ոչ թե ջնջվել։ */
  keptUnknownLessons: number
}

export class CohortsService {
  private readonly db: Database
  private readonly cohorts: CohortsRepository
  private readonly faculties: FacultiesRepository
  private readonly lessons: LessonsRepository
  private readonly changeLog: ChangeLogRepository

  constructor(
    db: Database,
    cohorts: CohortsRepository,
    faculties: FacultiesRepository,
    lessons: LessonsRepository,
    changeLog: ChangeLogRepository,
  ) {
    this.db = db
    this.cohorts = cohorts
    this.faculties = faculties
    this.lessons = lessons
    this.changeLog = changeLog
  }

  getById(id: string): Cohort {
    const cohort = this.cohorts.findById(id)
    if (!cohort) throw notFound('Կուրսը չի գտնվել')
    return cohort
  }

  /** Սևագիր կուրսը տեսնում է միայն գլխավոր ադմինը. մնացածի համար այն չկա։ */
  getVisible(id: string, user: AuthUser | null): Cohort {
    const cohort = this.getById(id)
    if (!hasFullScope(user) && !this.isVisible(cohort)) throw notFound('Կուրսը չի գտնվել')
    return cohort
  }

  /** Կուրսը հրապարակված է, եթե և՛ ինքը, և՛ իր ֆակուլտետը հրապարակված են։ */
  isVisible(cohort: Cohort): boolean {
    return cohort.isPublished && (this.faculties.findById(cohort.facultyId)?.isPublished ?? false)
  }

  setPublished(id: string, isPublished: boolean): Cohort {
    const cohort = this.getById(id)
    if (isPublished) {
      const faculty = this.faculties.findById(cohort.facultyId)
      if (!faculty) throw notFound('Ֆակուլտետը չի գտնվել')
      // Սևագիր ֆակուլտետի կուրսը հրապարակելը ոչինչ չի տալիս. նա հանրությանը
      // դեռ չի երևում, ուստի «հաջող» պատասխանը կլիներ կեղծ
      if (!faculty.isPublished) throw badRequest('Նախ հրապարակեք ֆակուլտետը, ապա՝ կուրսը')
    }
    const updated = { ...cohort, isPublished }
    this.cohorts.update(updated)
    return updated
  }

  create(user: AuthUser, facultyId: string, input: unknown): Cohort {
    assertFacultyAccess(user, facultyId)
    if (!this.faculties.findById(facultyId)) throw notFound('Ֆակուլտետը չի գտնվել')
    const body = asRecord(input)
    const name = requireString(body.name, 'Անվանում', { max: 80 })
    if (this.cohorts.findByName(facultyId, name)) throw conflict(`«${name}» անունով կուրս արդեն կա`)

    const divisionId = this.resolveDivision(
      facultyId,
      body.divisionId === undefined || body.divisionId === null ? null : requireString(body.divisionId, 'Բաժին', { max: 100 }),
    )
    const studyForm = body.studyForm === 'part_time' ? 'part_time' : 'full_time'
    const defaults = createDefaultCohortSettings()
    const cohort: Cohort = {
      id: createId(),
      facultyId,
      divisionId,
      studyForm,
      name,
      kind: body.kind === undefined ? 'program' : requireOneOf(body.kind, COHORT_KINDS, 'Տեսակ'),
      sortOrder: this.cohorts.nextSortOrder(facultyId),
      examSortOrder: this.cohorts.nextExamSortOrder(facultyId),
      // Նոր կուրսը սևագիր է՝ մինչև գլխավոր ադմինի հրապարակումը
      isPublished: false,
      // Կառուցվածքում նախատեսված կուրսը միանգամից ստանում է իր խմբերը,
      // այլապես քննագրաֆիկը կկազմվեր ըստ հոսքերի՝ դատարկ «Խումբը» սյունակով
      settings: { ...defaults, streams: withStructureGroups({ facultyId, name, studyForm }, defaults.streams) },
    }
    this.cohorts.insert(cohort)
    return cohort
  }

  /**
   * Թարմացնում է անվանումը և/կամ աղյուսակի կառուցվածքը։ Եթե հոսքը, օրը կամ
   * դասաժամը հեռացվում է, համապատասխան դասերը նույնպես ջնջվում են։
   */
  update(user: AuthUser, id: string, input: unknown): UpdateCohortResult {
    const cohort = this.getById(id)
    assertFacultyAccess(user, cohort.facultyId)
    const body = asRecord(input)

    const name = body.name === undefined ? cohort.name : requireString(body.name, 'Անվանում', { max: 80 })
    if (name !== cohort.name && this.cohorts.findByName(cohort.facultyId, name)) {
      throw conflict(`«${name}» անունով կուրս արդեն կա`)
    }
    // Կարգավորումների հայտնի դաշտերը վերաստուգվում են, իսկ մյուսները (օր.՝ հեռակա
    // դասացուցակի «mode»/«sessionDates»/«sessionSlotStart», որ գրում է
    // import-distance-schedules.ts-ը) պահպանվում են ինչպես կան. ուղղակի
    // փոխարինելը լուռ կջնջեր ներմուծված հեռակա ռեժիմը։
    // Ժամերը սահմանվում են ուսումնական պլանով, ուստի պահպանվում են անփոփոխ։
    const parsed: CohortSettings =
      body.settings === undefined
        ? cohort.settings
        : {
            ...cohort.settings,
            ...this.parseSettings(body.settings),
            slotTimes: cohort.settings.slotTimes,
          }
    const studyForm = body.studyForm === undefined ? cohort.studyForm : body.studyForm === 'part_time' ? 'part_time' : 'full_time'
    // Կարգավորումների պատուհանը խմբերի մասին չգիտի և հոսքերը ուղարկում է առանց
    // դրանց. եղած հոսքի խմբերը պահպանվում են, իսկ նոր հոսքը ստանում է իրենը
    // կառուցվածքով։ Առանց սրա ցանկացած պահպանում լուռ կջնջեր խմբերը։
    const previousStreams = new Map(cohort.settings.streams.map((stream) => [stream.id, stream]))
    const keptStreams = parsed.streams.map((stream): CohortStream => {
      const groups = stream.groups ?? previousStreams.get(stream.id)?.groups
      return groups === undefined ? stream : { ...stream, groups }
    })
    const settings: CohortSettings = {
      ...parsed,
      streams: withStructureGroups({ facultyId: cohort.facultyId, name, studyForm }, keptStreams),
    }
    const updated: Cohort = { ...cohort, name, studyForm, settings }

    return this.db.transaction(() => {
      this.cohorts.update(updated)
      const { removed: removedLessons, keptUnknown } = this.removeLessonsOutsideGrid(updated)
      if (body.settings !== undefined) {
        this.changeLog.insert({
          userId: user.id,
          userName: user.displayName,
          facultyId: cohort.facultyId,
          cohortId: cohort.id,
          cohortName: updated.name,
          action: 'cohort.settings',
          day: '',
          slot: '',
          streamId: '',
          before: null,
          after: null,
        })
      }
      return { cohort: updated, removedLessons, keptUnknownLessons: keptUnknown }
    })
  }

  /**
   * «Ժամ» վանդակի գրվածքը մեկ օրվա համար։ `labels`-ում ամեն դասաժամի դիմաց
   * գրվում է նոր տեքստը, իսկ `null`-ը, դատարկը կամ դասաժամի համարը վերադարձնում
   * են նախնական տեսքը (օր.՝ «1-2»)։ Փոխվում է միայն գրվածքը. դասերը, դասաժամերը
   * և աղյուսակի կառուցվածքը չեն փոխվում։
   */
  setSlotLabels(user: AuthUser, id: string, input: unknown): Cohort {
    const cohort = this.getById(id)
    assertPermission(user, PERMISSIONS.EDIT_SLOT_LABELS)
    // Ֆակուլտետի ադմինը՝ միայն իր ֆակուլտետի կուրսերում
    if (user.role === USER_ROLES.ADMIN && user.facultyId !== cohort.facultyId) {
      throw forbidden('Կարող եք փոխել միայն Ձեր ֆակուլտետի կուրսերի ժամերը')
    }
    const body = asRecord(input)
    const day = requireString(body.day, 'Օր', { max: 10 })
    if (!(DAY_KEYS as readonly string[]).includes(day) && !SESSION_DAY_PATTERN.test(day)) {
      throw badRequest('Օրը անվավեր է')
    }
    const rawLabels = asRecord(body.labels, 'Ժամերը')

    const dayLabels: Partial<Record<SlotKey, string>> = { ...(cohort.settings.slotLabels?.[day] ?? {}) }
    for (const [rawSlot, value] of Object.entries(rawLabels)) {
      const slot = requireOneOf(rawSlot, SLOT_KEYS, 'Դասաժամ')
      if (value !== null && typeof value !== 'string') throw badRequest('Ժամը պետք է լինի տեքստ')
      const label = (value ?? '').replace(/\s+/g, ' ').trim()
      if (label.length > MAX_SLOT_LABEL_LENGTH) {
        throw badRequest(`Ժամը կարող է լինել առավելագույնը ${MAX_SLOT_LABEL_LENGTH} նիշ`)
      }
      if (!label || label === slot) delete dayLabels[slot]
      else dayLabels[slot] = label
    }

    const slotLabels = { ...(cohort.settings.slotLabels ?? {}) }
    if (Object.keys(dayLabels).length > 0) slotLabels[day] = dayLabels
    else delete slotLabels[day]
    const { slotLabels: _previous, ...rest } = cohort.settings
    const settings: CohortSettings = Object.keys(slotLabels).length > 0 ? { ...rest, slotLabels } : rest
    const updated: Cohort = { ...cohort, settings }

    return this.db.transaction(() => {
      this.cohorts.update(updated)
      this.changeLog.insert({
        userId: user.id,
        userName: user.displayName,
        facultyId: cohort.facultyId,
        cohortId: cohort.id,
        cohortName: cohort.name,
        action: 'cohort.settings',
        day,
        slot: '',
        streamId: '',
        before: null,
        after: null,
      })
      return updated
    })
  }

  delete(user: AuthUser, id: string): void {
    const cohort = this.getById(id)
    assertFacultyAccess(user, cohort.facultyId)
    this.cohorts.delete(id)
  }

  /**
   * Ֆակուլտետի էջերի հերթականությունը՝ ադմինի դասավորածով։ Կայքը ոչ մի
   * ավտոմատ խմբավորում չի անում. ցուցակներում էջերը երևում են հենց այս կարգով։
   * Ուղարկվում է ամբողջ ցանկը՝ ճիշտ ուզած հերթականությամբ։
   *
   * Դասացուցակը և քննագրաֆիկը դասավորվում են **առանձին** (`scope`). մեկի
   * փոփոխությունը մյուսին չի դիպչում։
   */
  reorder(user: AuthUser, facultyId: string, body: unknown): Cohort[] {
    assertFacultyAccess(user, facultyId)
    const payload = (body ?? {}) as { cohortIds?: unknown; scope?: unknown }
    if (!Array.isArray(payload.cohortIds)) throw badRequest('Ուղարկեք էջերի ցանկը')
    const scope = payload.scope === undefined ? 'schedule' : requireOneOf(payload.scope, COHORT_ORDER_SCOPES, 'Բաժին')

    const existing = this.cohorts.findByFaculty(facultyId)
    const ids = payload.cohortIds.map((id) => (typeof id === 'string' ? id : ''))
    if (new Set(ids).size !== ids.length) throw badRequest('Ցանկում կրկնվող էջ կա')
    if (ids.length !== existing.length) throw badRequest('Ուղարկեք ֆակուլտետի բոլոր էջերը')

    const byId = new Map(existing.map((cohort) => [cohort.id, cohort]))
    const ordered = ids.map((id) => {
      const cohort = byId.get(id)
      if (!cohort) throw badRequest('Էջը այս ֆակուլտետինը չէ')
      return cohort
    })

    return this.db.transaction(() => {
      const saved = ordered.map((cohort, index): Cohort =>
        scope === 'exams' ? { ...cohort, examSortOrder: index + 1 } : { ...cohort, sortOrder: index + 1 },
      )
      for (const cohort of saved) this.cohorts.update(cohort)
      return saved
    })
  }

  /**
   * Կարգավորումների վավերացում։ `allowEmptyDays`-ը միայն պահուստից վերականգնելու
   * համար է. հեռակա կուրսերը պահվում են առանց շաբաթվա օրերի (դասերը՝ ամսաթվերով),
   * և դրանք վերականգնելիս չպետք է «սխալ» համարվեն։
   */
  parseSettings(input: unknown, options: { allowEmptyDays?: boolean } = {}): CohortSettings {
    const body = asRecord(input, 'Կարգավորումները')

    const streams = requireArray(body.streams, 'Հոսքեր', { min: MIN_STREAMS, max: MAX_STREAMS }).map(
      (raw): CohortStream => {
        const stream = asRecord(raw, 'Հոսքը')
        const id = requireString(stream.id, 'Հոսքի id', { max: 20 })
        if (!STREAM_ID_PATTERN.test(id)) throw badRequest('Հոսքի id-ն անվավեր է')
        const name = requireString(stream.name, 'Հոսքի անվանում', { max: 60 })
        if (stream.groups === undefined) return { id, name }

        // Խմբերը ոչ պարտադիր են. հին կուրսերը դրանք չունեն
        const groups = requireArray(stream.groups, 'Խմբեր', { min: 0, max: MAX_GROUPS }).map((rawGroup): CohortGroup => {
          const group = asRecord(rawGroup, 'Խումբը')
          const groupId = requireString(group.id, 'Խմբի id', { max: 20 })
          if (!GROUP_ID_PATTERN.test(groupId)) throw badRequest('Խմբի id-ն անվավեր է')
          return { id: groupId, name: requireString(group.name, 'Խմբի անվանում', { max: 60 }) }
        })
        if (new Set(groups.map((group) => group.id)).size !== groups.length) {
          throw badRequest('Խմբերի id-ները կրկնվում են')
        }
        return { id, name, groups }
      },
    )
    if (new Set(streams.map((stream) => stream.id)).size !== streams.length) throw badRequest('Հոսքերի id-ները կրկնվում են')

    const daySet = new Set(
      requireArray(body.days, 'Օրեր', { min: options.allowEmptyDays ? 0 : 1, max: 7 }).map((day) =>
        requireOneOf(day, DAY_KEYS, 'Օր'),
      ),
    )
    const days = DAY_KEYS.filter((day) => daySet.has(day))

    const daySlotStart: Partial<Record<DayKey, SlotKey>> = {}
    const rawStarts = body.daySlotStart === undefined ? {} : asRecord(body.daySlotStart, 'Դասաժամերը')
    for (const [day, start] of Object.entries(rawStarts)) {
      const dayKey = requireOneOf(day, DAY_KEYS, 'Օր')
      const slot = requireOneOf(start, ALLOWED_DAY_STARTS, 'Առաջին դասաժամ')
      if (slot !== '1-2') daySlotStart[dayKey] = slot
    }

    const programName = optionalString(body.programName, 'Մասնագիտություն', 150) ?? ''
    return { streams, days, daySlotStart, programName }
  }

  /**
   * Ստուգում է, որ կցվող բաժինը պատկանում է հենց այդ ֆակուլտետին։ Առանց այս ստուգման
   * այլ ֆակուլտետի բաժին կցելով՝ ադմինը կստանար օտար մասնաշենքի լսարանները, և
   * լսարանների բախումը կհաշվարկվեր ուրիշ ֆակուլտետի հետ։
   *
   * Բաժինների repository-ն այստեղ չի ներարկվում (կազմի արմատը՝ app.ts, չի փոխվում),
   * ուստի ընթերցումը կատարվում է ուղիղ բազայից։
   */
  private resolveDivision(facultyId: string, divisionId: string | null): string | null {
    if (!divisionId) return null
    const row = this.db.get<{ faculty_id: string }>('SELECT faculty_id FROM faculty_divisions WHERE id = ?', divisionId)
    if (!row) throw badRequest('Ընտրված բաժինը գոյություն չունի')
    if (row.faculty_id !== facultyId) throw badRequest('Բաժինը պատկանում է այլ ֆակուլտետի')
    return divisionId
  }

  /** Ջնջում է ցանցից դուրս մնացած դասերը։ Չճանաչված օրով դասերը պահվում են՝ տե՛ս splitLessonsByGrid։ */
  private removeLessonsOutsideGrid(cohort: Cohort): { removed: number; keptUnknown: number } {
    const { outside, unknown } = splitLessonsByGrid(cohort, this.lessons.findByCohort(cohort.id))
    outside.forEach((lesson) => this.lessons.deleteById(lesson.id))
    return { removed: outside.length, keptUnknown: unknown.length }
  }
}
