import type { Database } from '../../core/database/database.ts'
import { badRequest, conflict, notFound } from '../../core/http/http-error.ts'
import { normalizeName, nowIso } from '../../core/utils/id.ts'
import { asRecord, optionalString, requireArray, requireOneOf, requireString } from '../../core/validation/validators.ts'
import { PERMISSIONS } from '../auth/auth.constants.ts'
import { hasFullScope, hasPermission } from '../auth/auth.guards.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { ChangeLogRepository } from '../change-log/change-log.repository.ts'
import { ALLOWED_DAY_STARTS } from '../cohorts/cohorts.service.ts'
import type { CohortsRepository } from '../cohorts/cohorts.repository.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import type { LessonsRepository } from '../lessons/lessons.repository.ts'
import { splitLessonsByGrid } from '../lessons/lessons.validation.ts'
import type { Lesson, LessonPart, SaveLessonInput } from '../lessons/lessons.types.ts'
import {
  DAY_KEYS,
  SLOT_KEYS,
  type DayKey,
  type SlotKey,
  type SlotTime,
} from '../schedule-config/schedule-config.constants.ts'
import {
  DEFAULT_SEMESTER,
  electiveBaseName,
  electiveSectionName,
  electiveSectionNumber,
  entriesForHours,
  isLanguageSubject,
  MAX_IMPORT_ROWS,
  MAX_PLAN_SUBJECTS,
  MAX_SUBJECT_HOURS,
  MIN_SUBJECT_HOURS,
  ELECTIVE_PREFIX,
  partWeight,
  planGroupCode,
  PLAN_SEMESTERS,
  roundEntries,
  type PlanSemester,
} from './curriculum.constants.ts'
import { emptyPlanContent, type CurriculumRepository } from './curriculum.repository.ts'
import {
  PLAN_ASSESSMENTS,
  PLAN_IMPORT_MODES,
  type PlanAssessment,
  type CohortPlan,
  type CohortPlanView,
  type FacultyPlanStatus,
  type PlanContent,
  type PlanImportCohortResult,
  type PlanImportMode,
  type PlanImportResult,
  type PlanImportRow,
  type PlanImportSkippedRow,
  type PlanSubject,
  type SubjectUsage,
} from './curriculum.types.ts'

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

/** Սևագիրը և չհրապարակվածը տեսնում են միայն համալսարանական մակարդակի հաշիվները։ */
const canSeeEverything = (user: AuthUser | null): boolean => hasFullScope(user)

const assertCanEditPlan = (user: AuthUser): void => {
  if (!hasPermission(user, PERMISSIONS.EDIT_PLAN)) {
    throw badRequest('Ուսումնական պլանի խմբագրումը բաց չէ Ձեր հաշվի համար')
  }
}

/** Վերջնական հաստատումը առանձին թույլտվություն է՝ խմբագրելուց անկախ։ */
const assertCanConfirmPlan = (user: AuthUser): void => {
  if (!hasPermission(user, PERMISSIONS.CONFIRM_PLAN)) {
    throw badRequest('Ուսումնական պլանի հաստատումը բաց չէ Ձեր հաշվի համար')
  }
}

const sameContent = (a: PlanContent, b: PlanContent | null): boolean =>
  b !== null && JSON.stringify(a) === JSON.stringify(b)

/**
 * Առարկայի ինքնությունը պլանում՝ **կիսամյակ + անուն**։ Նույն անունը կարող է
 * լինել երկու կիսամյակում էլ (օր.՝ տարեկան առարկա՝ բաժանված կիսամյակների)։
 */
const subjectKey = (semester: PlanSemester, subject: string): string => `${semester}::${normalizeName(subject)}`

/**
 * Լրացնում է խմբի տվյալները և **հավասարեցնում ժամաքանակը խմբի ներսում**։
 *
 * Ուսումնական պլանի ֆայլում ժամերը գրվում են միայն այն տարբերակի տողում, որի
 * խումբը կազմվել է (օր.՝ «/կ8» գերմաներենի 48 ժամը վերաբերում է նաև անգլերենին
 * ու ֆրանսերենին)։ Ուստի խմբի բոլոր անդամները ստանում են առավելագույնը։
 */
export const withGroups = (subjects: PlanSubject[]): PlanSubject[] => {
  const maxHours = new Map<string, number>()
  for (const item of subjects) {
    const group = planGroupCode(item.subject)
    if (!group) continue
    const key = `${item.semester}::${group}`
    maxHours.set(key, Math.max(maxHours.get(key) ?? 0, item.hours))
  }
  // Ստուգման ձևը նույնպես խմբինն է. ֆայլում «Ստ»/«Քնն» գրվում է միայն այն
  // տարբերակի տողում, որտեղ ժամերն են
  const groupAssessment = new Map<string, PlanAssessment>()
  for (const item of subjects) {
    const group = planGroupCode(item.subject)
    if (group && item.assessment && !groupAssessment.has(`${item.semester}::${group}`)) {
      groupAssessment.set(`${item.semester}::${group}`, item.assessment)
    }
  }
  return subjects.map((item) => {
    const group = planGroupCode(item.subject)
    if (!group) {
      return {
        subject: item.subject,
        hours: item.hours,
        semester: item.semester,
        ...(item.assessment ? { assessment: item.assessment } : {}),
      }
    }
    const assessment = item.assessment ?? groupAssessment.get(`${item.semester}::${group}`)
    return {
      subject: item.subject,
      hours: maxHours.get(`${item.semester}::${group}`) ?? item.hours,
      semester: item.semester,
      group,
      // Օտար լեզուները խումբ են, բայց ոչ ընտրովի՝ ամեն լեզու իր խումբն է
      isElective: !isLanguageSubject(item.subject),
      ...(assessment ? { assessment } : {}),
    }
  })
}

/** Միավորում է կրկնվող տողերը (վերջինը հաղթում է) և դասավորում՝ կիսամյակ, ապա անուն։ */
const dedupeSubjects = (subjects: PlanSubject[]): PlanSubject[] => {
  const byKey = new Map<string, PlanSubject>()
  for (const item of subjects) byKey.set(subjectKey(item.semester, item.subject), item)
  return withGroups(
    [...byKey.values()].sort((a, b) => a.semester - b.semester || a.subject.localeCompare(b.subject, 'hy')),
  )
}

/** Մեկ սահմանաչափ՝ առարկայի կամ ընտրովի/լեզվի խմբի համար։ */
interface QuotaLimit {
  /** Հաղորդագրություններում երևացող անունը։ */
  label: string
  hours: number
  /** Այս սահմանաչափին ենթարկվող բոլոր անունները (նորմալացված)։ */
  names: string[]
}

/**
 * Սահմանաչափերը՝ **ըստ ընտրովի խմբի, ապա ըստ անվան**։ Ընտրովի խմբի տարբերակները
 * ուսանողի համար մեկ ընտրություն են, ուստի ցանցում խումբը զբաղեցնում է մեկ տեղ.
 * «/կ5»-ի բոլոր առարկաները միասին չեն կարող գերազանցել խմբի ժամաքանակը։
 *
 * Օտար լեզուները խումբ են միայն ժամաքանակի առումով՝ սահմանաչափը չեն կիսում։
 */
const quotaLimits = (subjects: PlanSubject[]): Map<string, QuotaLimit> => {
  const byKey = new Map<string, QuotaLimit>()
  for (const item of subjects) {
    const name = normalizeName(item.subject)
    // Միայն ընտրովի խումբն է կիսում սահմանաչափը. օտար լեզուներից ամեն մեկը
    // առանձին դաս է իր ուսանողների համար և ցանցում իր տեղը պետք է ունենա։
    const key = item.isElective && item.group ? item.group : name
    const current = byKey.get(key)
    if (!current) {
      byKey.set(key, {
        label: item.isElective && item.group ? `${ELECTIVE_PREFIX} ${item.group}` : item.subject,
        hours: item.hours,
        names: [name],
      })
      continue
    }
    if (!current.names.includes(name)) current.names.push(name)
    if (item.hours > current.hours) current.hours = item.hours
  }
  return byKey
}

/** Քանի՞ մուտք են զբաղեցնում տվյալ անունները միասին (խմբի համար՝ բոլոր տարբերակները)։ */
const countNamesEntries = (lessons: Lesson[], streamId: string, names: string[]): number => {
  const wanted = new Set(names)
  let total = 0
  for (const lesson of lessons) {
    if (lesson.streamId !== streamId) continue
    const weight = partWeight(lesson.parts.length)
    for (const part of lesson.parts) {
      if (part.subject && wanted.has(normalizeName(part.subject))) total += weight
    }
  }
  return roundEntries(total)
}

/**
 * Պլանի հաստատմանը հետևող գործողությունները։ Քննագրաֆիկը լրացվում է հենց
 * այստեղից, բայց պլանի մոդուլը քննությունների մասին ոչինչ չգիտի՝ ստանում է
 * միայն այս կանչը (կախվածությունը միակողմանի է)։
 */
export interface PlanPublishHooks {
  /**
   * Հաստատումից **առաջ**. քանի՞ տող կա քննագրաֆիկում այն առարկաների համար,
   * որոնք նոր պլանում այլևս չկան։ Հաստատողը որոշում է՝ ջնջել, թե պահպանել։
   */
  affectedExams?: (cohort: Cohort, previous: PlanContent | null, next: PlanContent) => PlanExamImpact
  /** Հաստատումից հետո. վերադարձնում է քննագրաֆիկում ավելացված և ջնջված տողերի քանակը։ */
  onPublished?: (
    user: AuthUser,
    cohort: Cohort,
    published: PlanContent,
    context: { previous: PlanContent | null; removeExams: boolean },
  ) => { created: number; removed: number }
}

/** Պլանից հանված առարկաների հետքը քննագրաֆիկում։ */
export interface PlanExamImpact {
  /** Քննագրաֆիկի տողերի քանակը։ */
  rows: number
  /** Պլանից հանված առարկաները, որոնք քննագրաֆիկում տող ունեն։ */
  subjects: string[]
}

export class CurriculumService {
  private readonly hooks: PlanPublishHooks
  private readonly db: Database
  private readonly plans: CurriculumRepository
  private readonly cohorts: CohortsRepository
  private readonly faculties: FacultiesRepository
  private readonly lessons: LessonsRepository
  private readonly changeLog: ChangeLogRepository

  constructor(
    db: Database,
    plans: CurriculumRepository,
    cohorts: CohortsRepository,
    faculties: FacultiesRepository,
    lessons: LessonsRepository,
    changeLog: ChangeLogRepository,
    hooks: PlanPublishHooks = {},
  ) {
    this.hooks = hooks
    this.db = db
    this.plans = plans
    this.cohorts = cohorts
    this.faculties = faculties
    this.lessons = lessons
    this.changeLog = changeLog
  }

  private getCohort(cohortId: string): Cohort {
    const cohort = this.cohorts.findById(cohortId)
    if (!cohort) throw notFound('Կուրսը չի գտնվել')
    return cohort
  }

  /** Պլանը, իսկ եթե դեռ չկա՝ կուրսի ներկա կառուցվածքից կազմված սևագիր։ */
  private getOrCreatePlan(cohort: Cohort): CohortPlan {
    const existing = this.plans.findByCohort(cohort.id)
    if (existing) return existing
    return {
      cohortId: cohort.id,
      draft: {
        ...emptyPlanContent(),
        days: [...cohort.settings.days],
        daySlotStart: { ...cohort.settings.daySlotStart },
        slotTimes: { ...(cohort.settings.slotTimes ?? {}) },
      },
      published: null,
      updatedAt: nowIso(),
      publishedAt: null,
      publishedBy: null,
    }
  }

  /** Գործող (հաստատված) առարկաները։ Չհաստատվածը ոչ մի տեղ չի երևում։ */
  getPublishedSubjects(cohortId: string): PlanSubject[] {
    return this.plans.findByCohort(cohortId)?.published?.subjects ?? []
  }

  /**
   * Բոլոր կուրսերի պլանների վիճակը՝ մեկ հարցումով։ Ցույց է տալիս, թե որ պլանն է
   * հաստատված, որը՝ ոչ, և որտեղ կան չհաստատված փոփոխություններ։
   * Ֆակուլտետի ադմինը տեսնում է միայն իր ֆակուլտետը, առանց սևագրի մանրամասների։
   */
  getStatusOverview(user: AuthUser): FacultyPlanStatus[] {
    const canSeeDraft = canSeeEverything(user)
    const plansByCohort = new Map(this.plans.findAll().map((plan) => [plan.cohortId, plan]))

    return this.faculties
      .findAll()
      .filter((faculty) => canSeeDraft || user.facultyId === faculty.id)
      .map((faculty) => ({
        facultyId: faculty.id,
        facultyName: faculty.name,
        isFacultyPublished: faculty.isPublished,
        cohorts: this.cohorts
          .findByFaculty(faculty.id)
          .filter((cohort) => canSeeDraft || cohort.isPublished)
          .map((cohort) => {
            const plan = plansByCohort.get(cohort.id) ?? null
            const countBySemester = (subjects: PlanSubject[]): Record<PlanSemester, number> => ({
              1: subjects.filter((item) => item.semester === 1).length,
              2: subjects.filter((item) => item.semester === 2).length,
            })
            return {
              cohortId: cohort.id,
              cohortName: cohort.name,
              isCohortPublished: cohort.isPublished,
              publishedCounts: countBySemester(plan?.published?.subjects ?? []),
              draftCounts: countBySemester(canSeeDraft ? (plan?.draft.subjects ?? []) : []),
              isPublished: (plan?.published?.subjects.length ?? 0) > 0,
              hasPendingChanges: canSeeDraft && plan !== null && !sameContent(plan.draft, plan.published),
              publishedAt: plan?.publishedAt ?? null,
              updatedAt: plan?.updatedAt ?? cohort.id,
            }
          }),
      }))
  }

  getView(cohortId: string, user: AuthUser | null): CohortPlanView {
    const cohort = this.getCohort(cohortId)
    // Սևագիր կուրսի (կամ չհրապարակված ֆակուլտետի) պլանը դրսից գոյություն չունի՝
    // ինչպես և նրա դասացուցակը
    if (!canSeeEverything(user)) {
      const faculty = this.faculties.findById(cohort.facultyId)
      if (!cohort.isPublished || !faculty?.isPublished) throw notFound('Կուրսը չի գտնվել')
    }
    const stored = this.plans.findByCohort(cohort.id)
    const plan = stored ?? this.getOrCreatePlan(cohort)
    const canSeeDraft = canSeeEverything(user)
    return {
      cohortId: cohort.id,
      published: plan.published,
      draft: canSeeDraft ? plan.draft : null,
      // Դեռ չսկսված պլանը հաստատելու կարիք չունի
      hasPendingChanges: stored !== null && !sameContent(plan.draft, plan.published),
      publishedAt: plan.publishedAt,
      updatedAt: plan.updatedAt,
      usage: this.buildUsage(cohort, plan.published?.subjects ?? []),
    }
  }

  /** Առարկայի օգտագործումը՝ ըստ հոսքերի, հաստատված ժամաքանակի համեմատ։ */
  private buildUsage(cohort: Cohort, subjects: PlanSubject[]): SubjectUsage[] {
    if (subjects.length === 0) return []
    const lessons = this.lessons.findByCohort(cohort.id)
    return subjects.map((item) => ({
      subject: item.subject,
      semester: item.semester,
      hours: item.hours,
      entries: entriesForHours(item.hours),
      usedByStream: Object.fromEntries(
        cohort.settings.streams.map((stream) => [
          stream.id,
          roundEntries(countSubjectEntries(lessons, stream.id, item.subject)),
        ]),
      ),
    }))
  }

  updateDraft(user: AuthUser, cohortId: string, input: unknown): CohortPlanView {
    assertCanEditPlan(user)
    const cohort = this.getCohort(cohortId)
    const plan = this.getOrCreatePlan(cohort)
    const body = asRecord(input)
    const draft: PlanContent = {
      subjects: body.subjects === undefined ? plan.draft.subjects : this.parseSubjects(body.subjects),
      days: body.days === undefined ? plan.draft.days : this.parseDays(body.days),
      daySlotStart: body.daySlotStart === undefined ? plan.draft.daySlotStart : this.parseDaySlotStart(body.daySlotStart),
      slotTimes: body.slotTimes === undefined ? plan.draft.slotTimes : this.parseSlotTimes(body.slotTimes),
    }
    this.plans.save({ ...plan, draft, updatedAt: nowIso() })
    return this.getView(cohortId, user)
  }

  /** Ավելացնում է մեկ առարկա սևագրին (կամ թարմացնում ժամաքանակը)։ */
  setSubject(user: AuthUser, cohortId: string, input: unknown): CohortPlanView {
    assertCanEditPlan(user)
    const cohort = this.getCohort(cohortId)
    const plan = this.getOrCreatePlan(cohort)
    const body = asRecord(input)
    const subject = requireString(body.subject, 'Առարկա', { max: 200 })
    const hours = this.parseHours(body.hours)
    const semester = this.parseSemester(body.semester)
    const key = subjectKey(semester, subject)
    // Ժամաքանակը խմբագրելիս ստուգման ձևը չպետք է կորչի. այն փոխվում է միայն
    // եթե հստակ ուղարկվել է
    const previous = plan.draft.subjects.find((item) => subjectKey(item.semester, item.subject) === key)
    const assessment =
      body.assessment === undefined ? previous?.assessment : this.parseAssessment(body.assessment)
    const subjects = dedupeSubjects([
      ...plan.draft.subjects.filter((item) => subjectKey(item.semester, item.subject) !== key),
      { subject, hours, semester, ...(assessment ? { assessment } : {}) },
    ])
    this.plans.save({ ...plan, draft: { ...plan.draft, subjects }, updatedAt: nowIso() })
    return this.getView(cohortId, user)
  }

  /**
   * Նոր առարկա՝ ավելացման ձևից։ Եթե նույն անունն արդեն կա ընտրովի խմբում (կամ
   * գրված է առանց կոդի, բայց խմբում այդպիսին կա), դա նույն առարկայի ևս մեկ
   * տարբերակ է. եղածը դառնում է «… (1-ին հոսք)», նորը՝ «… (2-րդ հոսք)» (հաջորդը՝
   * 3-րդ …)։ Մնացած դեպքերում նույնն է, ինչ `setSubject`-ը։
   */
  addSubject(user: AuthUser, cohortId: string, input: unknown): CohortPlanView {
    assertCanEditPlan(user)
    const cohort = this.getCohort(cohortId)
    const plan = this.getOrCreatePlan(cohort)
    const body = asRecord(input)
    const subject = requireString(body.subject, 'Առարկա', { max: 200 })
    const semester = this.parseSemester(body.semester)
    const base = normalizeName(electiveBaseName(subject))
    const typedGroup = planGroupCode(subject)

    // Նույն առարկայի եղած տարբերակները ընտրովի խմբում
    const sameSemester = plan.draft.subjects.filter((item) => item.semester === semester)
    const siblings = sameSemester.filter(
      (item) =>
        item.isElective &&
        item.group &&
        (typedGroup === null || item.group === typedGroup) &&
        normalizeName(electiveBaseName(item.subject)) === base,
    )
    const group = siblings[0]?.group
    if (!group || siblings.some((item) => item.group !== group)) return this.setSubject(user, cohortId, input)

    this.parseHours(body.hours)
    // Խմբի ժամաքանակը ընդհանուր է. նոր տարբերակը ստանում է խմբինը
    const hours = siblings[0]?.hours ?? this.parseHours(body.hours)
    const baseName = electiveBaseName(siblings[0]?.subject ?? subject)
    const renames: { from: string; to: string }[] = []
    let highest = 0
    for (const item of siblings) {
      const number = electiveSectionNumber(item.subject)
      if (number === null) {
        // Առաջին (համար չունեցող) տարբերակը դառնում է «1-ին հոսք»
        renames.push({ from: item.subject, to: electiveSectionName(baseName, 1, group) })
        highest = Math.max(highest, 1)
      } else {
        highest = Math.max(highest, number)
      }
    }
    const newName = electiveSectionName(baseName, highest + 1, group)

    return this.db.transaction(() => {
      for (const rename of renames) this.renameEverywhere(user, cohort, semester, rename.from, rename.to)
      const current = this.getOrCreatePlan(cohort)
      const subjects = dedupeSubjects([...current.draft.subjects, { subject: newName, hours, semester }])
      this.plans.save({ ...current, draft: { ...current.draft, subjects }, updatedAt: nowIso() })
      return this.getView(cohortId, user)
    })
  }

  /**
   * Ընտրովի առարկայի անվան փոփոխություն (կոդը՝ «/կ4», պահպանվում է)։ Նոր անունը
   * գրվում է սևագրում, հաստատված պլանում և արդեն դրված դասերում, որ ժամաքանակի
   * հաշվարկն ու դասացուցակը չկորցնեն կապը։
   */
  renameSubject(user: AuthUser, cohortId: string, input: unknown): CohortPlanView {
    assertCanEditPlan(user)
    const cohort = this.getCohort(cohortId)
    const plan = this.getOrCreatePlan(cohort)
    const body = asRecord(input)
    const from = requireString(body.subject, 'Առարկա', { max: 200 })
    const semester = this.parseSemester(body.semester)
    const typed = requireString(body.name, 'Նոր անուն', { max: 190 })
    const current = plan.draft.subjects.find((item) => subjectKey(item.semester, item.subject) === subjectKey(semester, from))
    if (!current) throw notFound('Առարկան պլանում չի գտնվել')
    const group = planGroupCode(current.subject)
    const cleanName = group ? typed.replace(/\s*\/\s*կ\s*\d+\s*$/i, '').trim() : typed.trim()
    if (!cleanName) throw badRequest('Լրացրեք անունը')
    const to = group ? `${cleanName} /${group}` : cleanName
    if (subjectKey(semester, to) === subjectKey(semester, from)) return this.getView(cohortId, user)
    if (plan.draft.subjects.some((item) => subjectKey(item.semester, item.subject) === subjectKey(semester, to))) {
      throw conflict(`«${cleanName}» անունով առարկա այս կիսամյակում արդեն կա`)
    }
    return this.db.transaction(() => {
      this.renameEverywhere(user, cohort, semester, current.subject, to)
      return this.getView(cohortId, user)
    })
  }

  /** Անվան փոփոխությունը սևագրում, հաստատված պլանում և կուրսի դասերում։ */
  private renameEverywhere(user: AuthUser, cohort: Cohort, semester: PlanSemester, from: string, to: string): void {
    const plan = this.getOrCreatePlan(cohort)
    const fromKey = subjectKey(semester, from)
    const renameIn = (subjects: PlanSubject[]): PlanSubject[] =>
      dedupeSubjects(
        subjects.map((item) => (subjectKey(item.semester, item.subject) === fromKey ? { ...item, subject: to } : item)),
      )
    this.plans.save({
      ...plan,
      draft: { ...plan.draft, subjects: renameIn(plan.draft.subjects) },
      published: plan.published ? { ...plan.published, subjects: renameIn(plan.published.subjects) } : null,
      updatedAt: nowIso(),
    })

    const fromName = normalizeName(from)
    for (const lesson of this.lessons.findByCohort(cohort.id)) {
      if (!lesson.parts.some((part) => normalizeName(part.subject) === fromName)) continue
      const parts = lesson.parts.map((part) => (normalizeName(part.subject) === fromName ? { ...part, subject: to } : part))
      this.lessons.upsert({ ...lesson, parts, updatedAt: nowIso(), updatedBy: user.id })
      this.changeLog.insert({
        userId: user.id,
        userName: user.displayName,
        facultyId: cohort.facultyId,
        cohortId: cohort.id,
        cohortName: cohort.name,
        action: 'lesson.save',
        day: lesson.day,
        slot: lesson.slot,
        streamId: lesson.streamId,
        before: lesson.parts,
        after: parts,
      })
    }
  }

  removeSubject(user: AuthUser, cohortId: string, subject: string, semester?: unknown): CohortPlanView {
    assertCanEditPlan(user)
    const cohort = this.getCohort(cohortId)
    const plan = this.getOrCreatePlan(cohort)
    // Կիսամյակը չնշելու դեպքում (հին հաճախորդ) ջնջվում են երկուսն էլ
    const target = semester === undefined ? null : subjectKey(this.parseSemester(semester), subject)
    const subjects = plan.draft.subjects.filter((item) =>
      target === null
        ? normalizeName(item.subject) !== normalizeName(subject)
        : subjectKey(item.semester, item.subject) !== target,
    )
    this.plans.save({ ...plan, draft: { ...plan.draft, subjects }, updatedAt: nowIso() })
    return this.getView(cohortId, user)
  }

  /**
   * Հաստատում է սևագիրը։ Միայն դրանից հետո պլանը երևում է ֆակուլտետների
   * ադմինների և ուսանողների մոտ, և կուրսի աղյուսակը ստանում է նոր օրերն ու ժամերը։
   */
  /**
   * Ներմուծում է դասընթացները Excel-ից քաղված տողերով։ Տողերը խմբավորվում են ըստ
   * կուրսի, և գրվում են **միայն սևագրում** — մինչև «Հաստատել» սեղմելը ոչ ֆակուլտետի
   * ադմինները, ոչ ուսանողները չեն տեսնում։
   *
   * Սխալ տողը ամբողջ ներմուծումը չի կանգնեցնում. այն վերադարձվում է `skipped`
   * ցուցակում՝ ֖այլի տողի համարով, որպեսզի օգտատերը կարողանա ուղղել։
   */
  importSubjects(user: AuthUser, input: unknown): PlanImportResult {
    assertCanEditPlan(user)
    const body = asRecord(input)
    const mode: PlanImportMode =
      body.mode === undefined ? 'merge' : requireOneOf(body.mode, PLAN_IMPORT_MODES, 'Ռեժիմ')
    const rawRows = requireArray(body.rows, 'Տողեր', { min: 1, max: MAX_IMPORT_ROWS })

    const faculties = this.faculties.findAll()
    const facultyByName = new Map<string, string>()
    for (const faculty of faculties) {
      facultyByName.set(normalizeName(faculty.name), faculty.id)
      // Կարճ անունով էլ է ընդունվում, որ օգտատերը ստիպված չլինի լրիվ անունը գրել
      if (faculty.shortName) facultyByName.set(normalizeName(faculty.shortName), faculty.id)
    }
    const facultyNameById = new Map(faculties.map((faculty) => [faculty.id, faculty.name]))
    const cohortByKey = new Map<string, Cohort>()
    for (const cohort of this.cohorts.findAll()) {
      cohortByKey.set(`${cohort.facultyId}::${normalizeName(cohort.name)}`, cohort)
    }

    interface Group {
      cohort: Cohort
      rows: PlanImportRow[]
    }
    const groups = new Map<string, Group>()
    const skipped: PlanImportSkippedRow[] = []

    rawRows.forEach((raw, index) => {
      // Վերնագրի տողը ֖այլում 1-ին է, ուստի տվյալների առաջին տողը՝ 2-րդ
      const line = index + 2
      let row: Record<string, unknown>
      try {
        row = asRecord(raw, 'Տողը')
      } catch {
        skipped.push({ row: line, reason: 'Տողը ընթեռնելի չէ' })
        return
      }

      const subject = optionalString(row.subject, 'Դասընթաց', 200) ?? ''
      if (!subject) {
        skipped.push({ row: line, reason: 'Դասընթացի անունը դատարկ է' })
        return
      }

      const hours = Number(typeof row.hours === 'string' ? row.hours.trim().replace(',', '.') : row.hours)
      if (!Number.isFinite(hours) || Math.round(hours) < MIN_SUBJECT_HOURS || Math.round(hours) > MAX_SUBJECT_HOURS) {
        skipped.push({
          row: line,
          reason: `«${subject}»՝ ժամաքանակը պետք է լինի ${MIN_SUBJECT_HOURS}–${MAX_SUBJECT_HOURS} միջակայքում`,
        })
        return
      }

      let semester: PlanSemester
      try {
        semester = this.parseSemester(row.semester)
      } catch {
        skipped.push({ row: line, reason: `«${subject}»՝ կիսամյակը պետք է լինի 1 կամ 2` })
        return
      }

      const cohortId = optionalString(row.cohortId, 'Կուրսի ID', 60)
      const facultyName = optionalString(row.facultyName, 'Ֆակուլտետ', 200) ?? ''
      const cohortName = optionalString(row.cohortName, 'Կուրս', 80) ?? ''

      let cohort: Cohort | undefined
      if (cohortId) {
        cohort = this.cohorts.findById(cohortId) ?? undefined
      } else {
        const facultyId = facultyByName.get(normalizeName(facultyName))
        if (facultyId === undefined) {
          skipped.push({ row: line, reason: `«${facultyName || '—'}» ֆակուլտետը չի գտնվել` })
          return
        }
        cohort = cohortByKey.get(`${facultyId}::${normalizeName(cohortName)}`)
        if (cohort === undefined) {
          skipped.push({
            row: line,
            reason: `«${facultyNameById.get(facultyId) ?? facultyName}»-ում «${cohortName || '—'}» կուրսը չի գտնվել`,
          })
          return
        }
      }
      if (cohort === undefined) {
        skipped.push({ row: line, reason: 'Կուրսը չի գտնվել' })
        return
      }

      const assessment = PLAN_ASSESSMENTS.find((item) => item === row.assessment)
      const group = groups.get(cohort.id) ?? { cohort, rows: [] }
      group.rows.push({
        facultyName: facultyNameById.get(cohort.facultyId) ?? facultyName,
        cohortName: cohort.name,
        subject,
        hours: Math.round(hours),
        semester,
        ...(assessment ? { assessment } : {}),
      })
      groups.set(cohort.id, group)
    })

    const cohorts = this.db.transaction(() => {
      const results: PlanImportCohortResult[] = []
      for (const group of groups.values()) {
        const plan = this.getOrCreatePlan(group.cohort)
        const existing = mode === 'replace' ? [] : plan.draft.subjects
        const previousByKey = new Map(
          plan.draft.subjects.map((item) => [subjectKey(item.semester, item.subject), item.hours]),
        )

        // Ֆայլում նույն դասընթացը նույն կիսամյակում մի քանի անգամ հանդիպելու դեպքում վերջինը հաղթում է
        // Հին ձևաչափի ֆայլը ստուգման ձև չունի. այդ դեպքում եղածը պահպանվում է
        const previousAssessment = new Map(
          plan.draft.subjects.map((item) => [subjectKey(item.semester, item.subject), item.assessment]),
        )
        const incoming = new Map<string, PlanSubject>()
        for (const item of group.rows) {
          const key = subjectKey(item.semester, item.subject)
          const assessment = item.assessment ?? previousAssessment.get(key)
          incoming.set(key, {
            subject: item.subject,
            hours: item.hours,
            semester: item.semester,
            ...(assessment ? { assessment } : {}),
          })
        }

        const subjects = dedupeSubjects([...existing, ...incoming.values()])
        if (subjects.length > MAX_PLAN_SUBJECTS) {
          throw badRequest(
            `«${group.cohort.name}»՝ դասընթացների քանակը չի կարող գերազանցել ${MAX_PLAN_SUBJECTS}-ը (ստացվեց ${subjects.length})`,
          )
        }

        let added = 0
        let updated = 0
        let unchanged = 0
        for (const [key, item] of incoming) {
          const before = previousByKey.get(key)
          if (before === undefined) added++
          else if (before !== item.hours) updated++
          else unchanged++
        }
        const removed =
          mode === 'replace'
            ? plan.draft.subjects.filter((item) => !incoming.has(subjectKey(item.semester, item.subject))).length
            : 0

        this.plans.save({ ...plan, draft: { ...plan.draft, subjects }, updatedAt: nowIso() })
        this.changeLog.insert({
          userId: user.id,
          userName: user.displayName,
          facultyId: group.cohort.facultyId,
          cohortId: group.cohort.id,
          cohortName: group.cohort.name,
          action: 'plan.import',
          day: '',
          slot: '',
          streamId: '',
          before: null,
          after: null,
        })
        results.push({
          cohortId: group.cohort.id,
          facultyName: group.rows[0].facultyName,
          cohortName: group.cohort.name,
          added,
          updated,
          unchanged,
          removed,
        })
      }
      return results
    })

    return {
      mode,
      cohorts,
      skipped,
      totalAdded: cohorts.reduce((sum, item) => sum + item.added, 0),
      totalUpdated: cohorts.reduce((sum, item) => sum + item.updated, 0),
    }
  }

  publish(
    user: AuthUser,
    cohortId: string,
    input?: unknown,
  ): CohortPlanView & { removedLessons: number; keptUnknownLessons: number; createdExams: number; removedExams: number } {
    assertCanConfirmPlan(user)
    const cohort = this.getCohort(cohortId)
    const plan = this.getOrCreatePlan(cohort)
    // Պլանից հանված առարկաների քննագրաֆիկի տողերը ջնջվում են միայն հաստատողի
    // բացահայտ որոշմամբ. լռելյայն պահպանվում են
    const removeExams = input !== null && typeof input === 'object' && (input as { removedExams?: unknown }).removedExams === 'delete'
    const previous = plan.published
    if (plan.draft.days.length === 0) throw badRequest('Ընտրեք շաբաթվա առնվազն մեկ օր')
    // Հաստատվող պլանը պետք է համաձայն լինի արդեն նշված դասերի հետ, այլապես
    // աղյուսակում կմնային ժամաքանակը գերազանցող դասեր
    this.assertPublishQuota(cohort, plan.draft)

    const removedLessons = this.db.transaction(() => {
      const published: PlanContent = JSON.parse(JSON.stringify(plan.draft)) as PlanContent
      this.plans.save({
        ...plan,
        published,
        updatedAt: nowIso(),
        publishedAt: nowIso(),
        publishedBy: user.id,
      })

      const updated: Cohort = {
        ...cohort,
        settings: {
          ...cohort.settings,
          days: published.days,
          daySlotStart: published.daySlotStart,
          slotTimes: published.slotTimes,
        },
      }
      this.cohorts.update(updated)
      const { removed, keptUnknown } = this.removeLessonsOutsideGrid(updated)
      // Հաստատված պլանի քննություններն ու ստուգարքները ավելանում են քննագրաֆիկում
      const exams = this.hooks.onPublished?.(user, updated, published, { previous, removeExams }) ?? { created: 0, removed: 0 }

      this.changeLog.insert({
        userId: user.id,
        userName: user.displayName,
        facultyId: cohort.facultyId,
        cohortId: cohort.id,
        cohortName: cohort.name,
        action: 'plan.publish',
        day: '',
        slot: '',
        streamId: '',
        before: null,
        after: null,
      })
      return { removed, keptUnknown, exams }
    })

    return {
      ...this.getView(cohortId, user),
      removedLessons: removedLessons.removed,
      keptUnknownLessons: removedLessons.keptUnknown,
      createdExams: removedLessons.exams.created,
      removedExams: removedLessons.exams.removed,
    }
  }

  /**
   * Հաստատումից առաջ՝ ի՞նչ է փոխվելու քննագրաֆիկում։ Եթե պլանից հանված
   * առարկաները քննագրաֆիկում տող ունեն, կայքը հարցնում է՝ ջնջել, թե պահպանել։
   */
  previewPublish(user: AuthUser, cohortId: string): PlanExamImpact {
    assertCanConfirmPlan(user)
    const cohort = this.getCohort(cohortId)
    const plan = this.getOrCreatePlan(cohort)
    return this.hooks.affectedExams?.(cohort, plan.published, plan.draft) ?? { rows: 0, subjects: [] }
  }

  /** Չեղարկում է չհաստատված փոփոխությունները՝ վերադառնալով հաստատված տարբերակին։ */
  discardDraft(user: AuthUser, cohortId: string): CohortPlanView {
    assertCanConfirmPlan(user)
    const cohort = this.getCohort(cohortId)
    const plan = this.getOrCreatePlan(cohort)
    if (!plan.published) throw badRequest('Հաստատված պլան դեռ չկա')
    this.plans.save({ ...plan, draft: JSON.parse(JSON.stringify(plan.published)) as PlanContent, updatedAt: nowIso() })
    return this.getView(cohortId, user)
  }

  /**
   * Ստուգում է ժամաքանակի սահմանաչափը։ Եթե առարկան ունի հաստատված ժամաքանակ,
   * հոսքում այն չի կարող գերազանցել ժամաքանակ/32 շաբաթական մուտքը։
   */
  assertWithinHours(cohort: Cohort, input: SaveLessonInput): void {
    const subjects = this.getPublishedSubjects(cohort.id)
    if (subjects.length === 0) return
    const limits = quotaLimits(subjects)
    const keyOfName = new Map<string, string>()
    for (const [key, limit] of limits) {
      for (const name of limit.names) keyOfName.set(name, key)
    }

    const others = this.lessons
      .findByCohort(cohort.id)
      .filter((lesson) => !(lesson.day === input.day && lesson.slot === input.slot && lesson.streamId === input.streamId))

    const weight = partWeight(input.parts.length)
    const added = new Map<string, number>()
    for (const part of input.parts) {
      if (!part.subject) continue
      const name = normalizeName(part.subject)
      const key = keyOfName.get(name) ?? name
      added.set(key, (added.get(key) ?? 0) + weight)
    }

    for (const [key, addedEntries] of added) {
      const limit = limits.get(key)
      if (!limit) continue
      const used = countNamesEntries(others, input.streamId, limit.names)
      const total = roundEntries(used + addedEntries)
      const max = entriesForHours(limit.hours)
      if (total > max + 0.001) {
        throw conflict(
          `«${limit.label}»՝ ${limit.hours} ժամ (${formatEntries(max)} մուտք)։ Այս հոսքում արդեն լրացված է ${formatEntries(
            roundEntries(used),
          )} մուտք, ավելին հնարավոր չէ նշել։`,
          { subject: limit.label, hours: limit.hours, maxEntries: max, usedEntries: roundEntries(used) },
        )
      }
    }
  }

  /**
   * Հաստատումից առաջ ստուգում է, որ արդեն նշված դասերը ոչ մի հոսքում չեն գերազանցում
   * նոր պլանի ժամաքանակը։ Սա նույն սահմանափակումն է, ինչ դաս պահպանելիս, միայն
   * ամբողջ կուրսի համար, և վերադարձնում է նույն 409 ձևը՝ մանրամասներով։
   */
  private assertPublishQuota(cohort: Cohort, draft: PlanContent): void {
    if (draft.subjects.length === 0) return
    const lessons = this.lessons.findByCohort(cohort.id)
    if (lessons.length === 0) return

    for (const subject of quotaLimits(draft.subjects).values()) {
      const max = entriesForHours(subject.hours)
      for (const stream of cohort.settings.streams) {
        const used = countNamesEntries(lessons, stream.id, subject.names)
        if (used > max + 0.001) {
          throw conflict(
            `«${subject.label}»՝ ${subject.hours} ժամ (${formatEntries(max)} մուտք)։ «${stream.name}» հոսքում արդեն լրացված է ${formatEntries(
              used,
            )} մուտք, ուստի պլանը հաստատել հնարավոր չէ։ Հեռացրեք ավելորդ դասերը կամ ավելացրեք ժամաքանակը։`,
            {
              subject: subject.label,
              hours: subject.hours,
              maxEntries: max,
              usedEntries: used,
              streamId: stream.id,
              streamName: stream.name,
            },
          )
        }
      }
    }
  }

  /** Ջնջում է ցանցից դուրս մնացած դասերը։ Չճանաչված օրով դասերը պահվում են՝ տե՛ս splitLessonsByGrid։ */
  private removeLessonsOutsideGrid(cohort: Cohort): { removed: number; keptUnknown: number } {
    const { outside, unknown } = splitLessonsByGrid(cohort, this.lessons.findByCohort(cohort.id))
    outside.forEach((lesson) => this.lessons.deleteById(lesson.id))
    return { removed: outside.length, keptUnknown: unknown.length }
  }

  /**
   * Ժամաքանակը կարելի է ընտրել ցուցակից կամ գրել ձեռքով։ 16-ի պատիկները
   * տալիս են ամբողջ կամ կես մուտք, մյուս արժեքները՝ կոտորակային սահմանաչափ։
   */
  private parseHours(value: unknown): number {
    const raw = typeof value === 'string' ? Number(value.trim()) : value
    if (typeof raw !== 'number' || !Number.isFinite(raw)) throw badRequest('«Ժամաքանակ» դաշտը պարտադիր է')
    const hours = Math.round(raw)
    if (hours < MIN_SUBJECT_HOURS || hours > MAX_SUBJECT_HOURS) {
      throw badRequest(`Ժամաքանակը պետք է լինի ${MIN_SUBJECT_HOURS}-ից ${MAX_SUBJECT_HOURS} միջակայքում`)
    }
    return hours
  }

  /** Կիսամյակը՝ 1 կամ 2։ Չնշվածը դառնում է 1-ին՝ հին հաճախորդների և տվյալների համար։ */
  private parseSemester(value: unknown): PlanSemester {
    if (value === undefined || value === null || value === '') return DEFAULT_SEMESTER
    const semester = Number(value)
    if (!PLAN_SEMESTERS.includes(semester as PlanSemester)) throw badRequest('Կիսամյակը պետք է լինի 1 կամ 2')
    return semester as PlanSemester
  }

  private parseAssessment(value: unknown): PlanAssessment | undefined {
    if (value === undefined || value === null || value === '') return undefined
    return requireOneOf(value, PLAN_ASSESSMENTS, 'Ստուգման ձև')
  }

  private parseSubjects(value: unknown): PlanSubject[] {
    const rows = requireArray(value, 'Առարկաներ', { max: MAX_PLAN_SUBJECTS })
    return dedupeSubjects(
      rows.map((raw) => {
        const row = asRecord(raw, 'Առարկան')
        const assessment = this.parseAssessment(row.assessment)
        return {
          subject: requireString(row.subject, 'Առարկա', { max: 200 }),
          hours: this.parseHours(row.hours),
          semester: this.parseSemester(row.semester),
          ...(assessment ? { assessment } : {}),
        }
      }),
    )
  }

  private parseDays(value: unknown): DayKey[] {
    const daySet = new Set(requireArray(value, 'Օրեր', { min: 1, max: 7 }).map((day) => requireOneOf(day, DAY_KEYS, 'Օր')))
    return DAY_KEYS.filter((day) => daySet.has(day))
  }

  private parseDaySlotStart(value: unknown): Partial<Record<DayKey, SlotKey>> {
    const result: Partial<Record<DayKey, SlotKey>> = {}
    for (const [day, start] of Object.entries(asRecord(value, 'Դասաժամերը'))) {
      const dayKey = requireOneOf(day, DAY_KEYS, 'Օր')
      const slot = requireOneOf(start, ALLOWED_DAY_STARTS, 'Առաջին դասաժամ')
      if (slot !== '1-2') result[dayKey] = slot
    }
    return result
  }

  private parseSlotTimes(value: unknown): Partial<Record<SlotKey, SlotTime>> {
    const result: Partial<Record<SlotKey, SlotTime>> = {}
    for (const [slot, raw] of Object.entries(asRecord(value, 'Ժամերը'))) {
      const slotKey = requireOneOf(slot, SLOT_KEYS, 'Դասաժամ')
      const time = asRecord(raw, 'Ժամը')
      const start = requireString(time.start, 'Սկիզբ', { max: 5 })
      const end = requireString(time.end, 'Ավարտ', { max: 5 })
      if (!TIME_PATTERN.test(start) || !TIME_PATTERN.test(end)) throw badRequest('Ժամը պետք է լինի ԺԺ:ՐՐ ձևաչափով')
      result[slotKey] = { start, end }
    }
    return result
  }
}

/** Քանի՞ շաբաթական մուտք է զբաղեցնում առարկան տվյալ հոսքում։ */
export const countSubjectEntries = (lessons: Lesson[], streamId: string, subject: string): number => {
  const key = normalizeName(subject)
  let total = 0
  for (const lesson of lessons) {
    if (lesson.streamId !== streamId) continue
    const weight = partWeight(lesson.parts.length)
    lesson.parts.forEach((part: LessonPart) => {
      if (part.subject && normalizeName(part.subject) === key) total += weight
    })
  }
  return roundEntries(total)
}

/** 0,5 → «0,5», 2 → «2» (հայերեն ստորակետով)։ */
export const formatEntries = (entries: number): string =>
  Number.isInteger(entries) ? String(entries) : entries.toFixed(1).replace('.', ',')
