import type { Database } from '../../core/database/database.ts'
import { badRequest, conflict, notFound } from '../../core/http/http-error.ts'
import { createId, normalizeName, nowIso } from '../../core/utils/id.ts'
import { hasFullScope } from '../auth/auth.guards.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { ChangeLogAction } from '../change-log/change-log.types.ts'
import type { ChangeLogRepository } from '../change-log/change-log.repository.ts'
import type { CohortsRepository } from '../cohorts/cohorts.repository.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import { isLanguageSubject, planGroupCode } from '../curriculum/curriculum.constants.ts'
import type { CurriculumRepository } from '../curriculum/curriculum.repository.ts'
import type { DivisionsRepository } from '../divisions/divisions.repository.ts'
import { assertCanEditExams, canEditExams, canViewExams } from '../exam-approvals/exam-approvals.policy.ts'
import type { ExamApprovalsRepository } from '../exam-approvals/exam-approvals.repository.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { Faculty } from '../faculties/faculties.types.ts'
import type { LessonsRepository } from '../lessons/lessons.repository.ts'
import type { Lesson } from '../lessons/lessons.types.ts'
import { DAY_KEYS, SLOT_KEYS } from '../schedule-config/schedule-config.constants.ts'
import { MAX_EXAMS_PER_COHORT } from './exams.constants.ts'
import {
  parseExamImportInput,
  resolveUnits,
  toExamRecord,
  type ExamImportCohortResult,
  type ExamImportResult,
  type ExamImportRow,
} from './exams.import.ts'
import { examSubjectKey, examSubjectName, looseSubjectKey } from './exams.plan.ts'
import type { ExamsRepository } from './exams.repository.ts'
import {
  CREDIT_GAP_MINUTES,
  EXAM_REST_DAYS,
  electiveGroupOf,
  electiveStaff,
  groupStaff,
  inSameStream,
  isFullTimeBachelor,
  isSameAssessment,
  minutesOf,
  sharesStudents,
} from './exams.rules.ts'
import type { CohortExams, Exam, ExamConflict, ExamLocation, ExamWithContext } from './exams.types.ts'
import { parseExamInput, timesOverlap } from './exams.validation.ts'

const streamNameOf = (cohort: Cohort, streamId: string | null): string | null =>
  streamId ? (cohort.settings.streams.find((stream) => stream.id === streamId)?.name ?? streamId) : null

/** Խմբի անվանումը՝ ընթացիկ կուրսի կարգավորումներից։ */
const groupNameOf = (cohort: Cohort, streamId: string | null, groupId: string | null): string | null =>
  groupId
    ? (cohort.settings.streams.find((stream) => stream.id === streamId)?.groups?.find((group) => group.id === groupId)?.name ??
      groupId)
    : null

const toLocation = (exam: ExamWithContext): ExamLocation => ({
  examId: exam.id,
  facultyId: exam.facultyId,
  facultyName: exam.facultyName,
  cohortId: exam.cohortId,
  cohortName: exam.cohortName,
  streamId: exam.streamId,
  streamName: exam.streamName,
  subject: exam.subject,
  lecturer: exam.lecturer,
  room: exam.room,
  date: exam.date,
  startTime: exam.startTime,
  endTime: exam.endTime,
})

/**
 * Դասերը՝ դասացուցակի կարգով (օր, հետո դասաժամ)։ «Առաջին դասախոսը» որոշվում է
 * հենց այս կարգով, ուստի այն չպետք է կախված լինի բազայի տողերի հերթականությունից։
 */
const inTimetableOrder = (lessons: Lesson[]): Lesson[] => {
  const position = (keys: readonly string[], key: string): number => {
    const index = keys.indexOf(key)
    return index === -1 ? keys.length : index
  }
  return [...lessons].sort(
    (a, b) =>
      position(DAY_KEYS, a.day) - position(DAY_KEYS, b.day) ||
      a.day.localeCompare(b.day) ||
      position(SLOT_KEYS, a.slot) - position(SLOT_KEYS, b.slot),
  )
}

/** YYYY-MM-DD → օրերի հերթական համար, որ երկու ամսաթվի տարբերությունը հաշվվի օրերով։ */
const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / 86_400_000

/** YYYY-MM-DD → DD.MM.YYYY՝ հաղորդագրությունների համար։ */
const displayDate = (date: string): string => date.split('-').reverse().join('.')

/** Ում է վերաբերում տողը՝ հաղորդագրությունների համար («2-րդ խումբ», հոսքի անունը կամ ամբողջ կուրսը)։ */
const unitLabel = (cohort: Cohort, exam: Pick<Exam, 'streamId' | 'groupId'>): string => {
  const group = groupNameOf(cohort, exam.streamId, exam.groupId)
  if (group) return `${group} խումբ`
  return streamNameOf(cohort, exam.streamId) ?? 'ամբողջ կուրսը'
}

/** Դասացուցակից լրացվող սյունակները։ */
type ExamStaff = Pick<Exam, 'lecturer' | 'assistant' | 'assistant2'>

/** Դատարկված կմախքի տողը. մնացել են միայն հոսքը և խումբը (տե՛ս `clearContent`)։ */
const isSkeleton = (exam: Exam): boolean => !exam.subject && !exam.lecturer && !exam.assistant && !exam.date

/** Զբաղված քննությունների առարկաներն ու կուրսերը՝ հաղորդագրության համար։ */
const describeConflicts = (conflicts: ExamConflict[]): string => {
  const seen = new Set<string>()
  const parts: string[] = []
  for (const conflict of conflicts) {
    for (const location of conflict.locations) {
      const text = `«${location.subject}» (${location.cohortName})`
      if (seen.has(text)) continue
      seen.add(text)
      parts.push(text)
    }
  }
  return parts.join(', ')
}

export class ExamsService {
  private readonly db: Database
  private readonly exams: ExamsRepository
  private readonly cohorts: CohortsRepository
  private readonly faculties: FacultiesRepository
  private readonly changeLog: ChangeLogRepository
  private readonly lessons: LessonsRepository
  private readonly approvals: ExamApprovalsRepository
  private readonly divisions: DivisionsRepository
  private readonly plans: CurriculumRepository
  private readonly activeSemester: () => number

  constructor(
    db: Database,
    exams: ExamsRepository,
    cohorts: CohortsRepository,
    faculties: FacultiesRepository,
    changeLog: ChangeLogRepository,
    lessons: LessonsRepository,
    approvals: ExamApprovalsRepository,
    divisions: DivisionsRepository,
    plans: CurriculumRepository,
    activeSemester: () => number,
  ) {
    this.activeSemester = activeSemester
    this.lessons = lessons
    this.approvals = approvals
    this.divisions = divisions
    this.plans = plans
    this.db = db
    this.exams = exams
    this.cohorts = cohorts
    this.faculties = faculties
    this.changeLog = changeLog
  }

  private getContext(cohortId: string): { cohort: Cohort; faculty: Faculty } {
    const cohort = this.cohorts.findById(cohortId)
    if (!cohort) throw notFound('Կուրսը չի գտնվել')
    const faculty = this.faculties.findById(cohort.facultyId)
    if (!faculty) throw notFound('Ֆակուլտետը չի գտնվել')
    return { cohort, faculty }
  }

  /** Առկա բակալավրիատի կուրս է՞. քննագրաֆիկի կանոնները (`exams.rules.ts`) միայն նրան են վերաբերում։ */
  private isBachelor(cohort: Cohort): boolean {
    const division = cohort.divisionId ? this.divisions.findById(cohort.divisionId) : null
    return isFullTimeBachelor(cohort, division?.name ?? '')
  }

  /**
   * Կուրսի **ընտրովի** առարկաները՝ առարկայի բանալի → ընտրովի խմբի կոդ («կ5»)։
   * Կոդը գալիս է հաստատված ուսումնական պլանից և դասացուցակից («Առարկա /կ5»).
   * քննագրաֆիկում առարկան գրվում է առանց կոդի, ուստի կապը վերականգնվում է այստեղ։
   * Օտար լեզուները ընտրովի չեն՝ քննագրաֆիկում մեկ առարկա են։
   */
  private electiveGroups(cohortId: string): Map<string, string> {
    const result = new Map<string, string>()
    const add = (subject: string): void => {
      const group = planGroupCode(subject)
      if (!group || isLanguageSubject(subject)) return
      const key = examSubjectKey(subject)
      if (key && !result.has(key)) result.set(key, group)
    }
    for (const item of this.plans.findByCohort(cohortId)?.published?.subjects ?? []) add(item.subject)
    for (const lesson of this.lessons.findByCohort(cohortId)) {
      for (const part of lesson.parts) add(part.subject)
    }
    return result
  }

  /**
   * Խմբագրման իրավունքը՝ ըստ հաստատման շղթայի քայլի։ Լրացման ընթացքում խմբագրում
   * է փոխդեկանը, նրա հաստատումից հետո՝ միայն այն ստուգողը, ում մոտ է քննագրաֆիկը։
   */
  private assertCanEdit(user: AuthUser, cohort: Cohort): void {
    assertCanEditExams(user, cohort.facultyId, this.approvals.statusOf(cohort.id))
  }

  /**
   * Մինչև գլխավոր ադմինի հրապարակումը քննագրաֆիկը փակ է դրսի դիտողների համար.
   * տեսնում են միայն ֆակուլտետի աշխատողը և համալսարանական մակարդակի հաշիվները։
   * Հրապարակվելուց հետո այն բաց է բոլորին՝ առանց մուտքի, ինչպես դասացուցակը
   * (եթե կուրսն ու ֆակուլտետը հրապարակված են)։
   */
  getSchedule(cohortId: string, user: AuthUser | null): CohortExams {
    const { cohort, faculty } = this.getContext(cohortId)
    const status = this.approvals.statusOf(cohortId)
    const isOwner = user?.facultyId === faculty.id
    const isInsider = hasFullScope(user) || isOwner
    if (!canViewExams(user, faculty.id, status) || (!isInsider && (!cohort.isPublished || !faculty.isPublished))) {
      throw notFound('Քննագրաֆիկը դեռ հրապարակված չէ')
    }
    return {
      faculty,
      cohort,
      exams: this.exams.findByCohort(cohortId),
      subjectLecturers: this.subjectLecturers(cohortId),
      rules: { restDays: this.isBachelor(cohort), electiveGroups: Object.fromEntries(this.electiveGroups(cohortId)) },
      status,
      canEdit: canEditExams(user, faculty.id, status),
    }
  }

  /**
   * Ո՞ր դասախոսներն են դասավանդում յուրաքանչյուր առարկան այս կուրսի
   * դասացուցակում։ Քննության ձևում «Դասախոս» և «Սեմինարավար» դաշտերը
   * առաջարկում են հենց նրանց։
   */
  private subjectLecturers(cohortId: string): { subject: string; lecturers: string[] }[] {
    const bySubject = new Map<string, { subject: string; lecturers: Set<string> }>()
    for (const lesson of this.lessons.findByCohort(cohortId)) {
      for (const part of lesson.parts) {
        // Նույն բանալին, ինչ քննագրաֆիկում. լեզվի տարբերակները մեկ առարկա են
        const key = examSubjectKey(part.subject)
        if (!key) continue
        const entry = bySubject.get(key) ?? { subject: examSubjectName(part.subject), lecturers: new Set<string>() }
        for (const lecturer of part.lecturers) {
          if (lecturer.trim()) entry.lecturers.add(lecturer.trim())
        }
        bySubject.set(key, entry)
      }
    }
    return [...bySubject.values()]
      .filter((entry) => entry.lecturers.size > 0)
      .map((entry) => ({ subject: entry.subject, lecturers: [...entry.lecturers].sort((a, b) => a.localeCompare(b, 'hy')) }))
  }

  /**
   * Դասացուցակից՝ ո՞վ է դասավանդում առարկան **տվյալ հոսքում**։
   * Բանալին՝ `հոսք::առարկա`, արժեքը՝ դասախոսները՝ դասացուցակում հանդիպելու կարգով։
   */
  private lecturersByStream(cohortId: string): Map<string, string[]> {
    const result = new Map<string, string[]>()
    for (const lesson of inTimetableOrder(this.lessons.findByCohort(cohortId))) {
      for (const part of lesson.parts) {
        const subject = examSubjectKey(part.subject)
        if (!subject) continue
        const key = `${lesson.streamId}::${subject}`
        const names = result.get(key) ?? []
        for (const lecturer of part.lecturers) {
          const name = lecturer.trim()
          if (name && !names.includes(name)) names.push(name)
        }
        result.set(key, names)
      }
    }
    return result
  }

  /**
   * «Դասախոս» և «Սեմինարավար» սյունակները՝ դասացուցակից։ Սա միայն նախնական
   * լրացում է՝ վանդակը հետո փոխվում է ընտրությամբ։
   *
   * **Առկա բակալավրիատ.** դասախոսը միշտ հոսքում առաջինը նշվածն է (Ա), իսկ
   * սեմինարավարները բաշխվում են ըստ հոսքի խմբերի (տե՛ս `groupStaff`)։ Ընտրովի
   * առարկայի դասավանդողները գրվում են դասացուցակի հերթականությամբ՝ երեք
   * սյունակում, բոլոր խմբերում նույն ձևով (տե՛ս `electiveStaff`)։
   *
   * **Մյուս կուրսերը** (հեռակա, մագիստրատուրա). առաջինը «Դասախոս», երկրորդը
   * «Սեմինարավար». մեկ դասավանդողի դեպքում երկու սյունակում էլ նա է։
   */
  private staffFromSchedule(
    cohort: Cohort,
    schedule: { isBachelor: boolean; lecturers: Map<string, string[]>; electives: Map<string, string> },
    exam: Pick<Exam, 'streamId' | 'groupId' | 'subject'>,
  ): ExamStaff {
    const names = exam.streamId ? (schedule.lecturers.get(`${exam.streamId}::${looseSubjectKey(exam.subject)}`) ?? []) : []
    if (!schedule.isBachelor) {
      const lecturer = names[0] ?? ''
      return { lecturer, assistant: names[1] ?? lecturer, assistant2: '' }
    }
    if (electiveGroupOf(schedule.electives, exam.subject) !== null) return electiveStaff(names)
    const groups = cohort.settings.streams.find((stream) => stream.id === exam.streamId)?.groups ?? []
    const index = groups.findIndex((group) => group.id === exam.groupId)
    // Առանց խմբի տողը հոսքի ընդհանուր տողն է՝ լրացվում է մեկ խմբի պես
    return { ...groupStaff(names, index, index === -1 ? 0 : groups.length), assistant2: '' }
  }

  /** Դասացուցակի տվյալները՝ մեկ անգամ կարդացված կուրսի բոլոր տողերի համար։ */
  private scheduleOf(cohort: Cohort): { isBachelor: boolean; lecturers: Map<string, string[]>; electives: Map<string, string> } {
    return {
      isBachelor: this.isBachelor(cohort),
      lecturers: this.lecturersByStream(cohort.id),
      electives: this.electiveGroups(cohort.id),
    }
  }

  /**
   * Լրացնում է **դատարկ** «Դասախոս» և «Սեմինարավար» դաշտերը դասացուցակից։
   * Կանչվում է պլանը հաստատելիս և դասացուցակում դաս պահպանելիս, որովհետև
   * դասացուցակը սովորաբար կազմվում է պլանից հետո։ Արդեն լրացված տողը
   * (դասախոս կամ սեմինարավար ունեցող) երբեք չի փոխվում։
   */
  fillLecturersFromSchedule(cohortId: string): number {
    // Հաստատման ուղարկված քննագրաֆիկը ինքնաշխատ չի փոխվում
    if (this.approvals.statusOf(cohortId) !== 'draft') return 0
    const empty = this.exams.findByCohort(cohortId).filter((exam) => !exam.lecturer && !exam.assistant)
    if (empty.length === 0) return 0
    const cohort = this.cohorts.findById(cohortId)
    if (!cohort) return 0
    const schedule = this.scheduleOf(cohort)
    let filled = 0
    for (const exam of empty) {
      const staff = this.staffFromSchedule(cohort, schedule, exam)
      if (!staff.lecturer) continue
      // Ձեռքով գրված երկրորդ սեմինարավարը չի փոխվում
      this.exams.update({ ...exam, ...staff, assistant2: exam.assistant2 || staff.assistant2 })
      filled += 1
    }
    return filled
  }

  /**
   * Հաստատված ուսումնական պլանի քննություններն ու ստուգարքները ավելացնում է
   * քննագրաֆիկում՝ **կուրս → հոսք → խումբ** կարգով։
   *
   * - Յուրաքանչյուր առարկա ստանում է մեկ տող ամեն խմբի համար (ինչպես
   *   պաշտոնական ձևում)։ Եթե կուրսը խմբերի բաժանված չէ՝ մեկ տող ամեն հոսքի համար։
   * - Առարկայի անունը գրվում է քննագրաֆիկի ձևով (տե՛ս `examSubjectName`).
   *   օտար լեզվի տարբերակները մեկ առարկա են։
   * - «Դասախոս»-ը և «Սեմինարավար»-ը լրացվում են դասացուցակից (տե՛ս
   *   `staffFromSchedule`). օրը, ժամը և լուծարքները մնում են դատարկ՝ լրացվում են հետո։
   * - Առարկան, որն **արդեն կա այս կուրսի քննագրաֆիկում** (թեկուզ մեկ տողով),
   *   չի դիպչվում. նոր տողեր չեն ավելանում և եղածը չի փոխվում։ Պաշտոնական
   *   քննագրաֆիկում դասախոսական առարկան գրվում է մեկ անգամ, ոչ թե ամեն խմբի
   *   համար, ուստի ձեռքով կամ ֆայլից լրացվածը համարվում է վերջնական։
   */
  syncFromPlan(user: AuthUser, cohort: Cohort, subjects: { subject: string; assessment: 'exam' | 'credit' }[]): number {
    const faculty = this.faculties.findById(cohort.facultyId)
    if (!faculty) return 0
    // Հաստատման ուղարկված քննագրաֆիկը ինքնաշխատ չի փոխվում. պլանի նոր առարկաները
    // կավելանան, երբ քննագրաֆիկը վերադարձվի լրացման
    if (this.approvals.statusOf(cohort.id) !== 'draft') return 0

    const hasGroups = cohort.settings.streams.some((stream) => (stream.groups?.length ?? 0) > 0)
    const units: { streamId: string; groupId: string | null }[] = []
    for (const stream of cohort.settings.streams) {
      const groups = stream.groups ?? []
      if (groups.length > 0) {
        for (const group of groups) units.push({ streamId: stream.id, groupId: group.id })
      } else if (!hasGroups) {
        units.push({ streamId: stream.id, groupId: null })
      }
      // Խմբեր ունեցող կուրսում առանց խմբի հոսքը չօգտագործվող հոսք է՝ բաց է թողնվում
    }

    const existing = this.exams.findByCohort(cohort.id)
    const takenSubjects = new Set(existing.map((exam) => looseSubjectKey(exam.subject)))
    // Քննության ձևը՝ ինչպես այս առարկան արդեն գրված է կուրսում, այլապես բանավոր
    const formOf = new Map<string, Exam['form']>()
    for (const exam of existing) {
      const key = looseSubjectKey(exam.subject)
      if (!formOf.has(key)) formOf.set(key, exam.form)
    }
    const schedule = this.scheduleOf(cohort)

    let count = existing.length
    let created = 0
    for (const item of subjects) {
      const subject = examSubjectName(item.subject)
      const key = looseSubjectKey(subject)
      if (!key || takenSubjects.has(key)) continue
      takenSubjects.add(key)
      for (const unit of units) {
        if (count >= MAX_EXAMS_PER_COHORT) break
        this.exams.insert({
          id: createId(),
          cohortId: cohort.id,
          streamId: unit.streamId,
          groupId: unit.groupId,
          subject,
          ...this.staffFromSchedule(cohort, schedule, { ...unit, subject }),
          room: '',
          date: '',
          startTime: '',
          endTime: '',
          kind: item.assessment,
          form: formOf.get(key) ?? 'oral',
          retake1Date: '',
          retake1Time: '',
          retake2Date: '',
          retake2Time: '',
          note: '',
          updatedAt: nowIso(),
          updatedBy: user.id,
        })
        count += 1
        created += 1
      }
    }
    // Նախկինում դատարկ մնացած տողերը նույնպես լրացվում են, եթե դասացուցակն արդեն կա
    this.fillLecturersFromSchedule(cohort.id)

    if (created > 0) this.logBulk(user, cohort, 'exam.import', `պլանից՝ ${created} տող`)
    return created
  }

  /** Քննագրաֆիկի տողերը, որոնց առարկան հանվել է ուսումնական պլանից։ */
  private rowsOfSubjects(cohortId: string, subjects: string[]): Exam[] {
    const keys = new Set(subjects.map(looseSubjectKey))
    if (keys.size === 0) return []
    return this.exams.findByCohort(cohortId).filter((exam) => keys.has(looseSubjectKey(exam.subject)))
  }

  /** Քանի՞ տող կա քննագրաֆիկում պլանից հանվող առարկաների համար (հարցման համար)։ */
  countRowsOfSubjects(cohortId: string, subjects: string[]): number {
    return this.rowsOfSubjects(cohortId, subjects).length
  }

  /**
   * Ջնջում է պլանից հանված առարկաների տողերը։ Կանչվում է միայն այն դեպքում,
   * երբ պլանը հաստատողը հարցմանը պատասխանել է «ջնջել»։
   */
  removeRowsOfSubjects(user: AuthUser, cohort: Cohort, subjects: string[]): number {
    if (this.approvals.statusOf(cohort.id) !== 'draft') return 0
    const rows = this.rowsOfSubjects(cohort.id, subjects)
    for (const exam of rows) this.exams.deleteById(exam.id)
    if (rows.length > 0) this.logBulk(user, cohort, 'exam.clear', `պլանից հանված առարկաներ՝ ${rows.length} տող`)
    return rows.length
  }

  /**
   * Մաքրում է **մեկ կուրսի** քննագրաֆիկը։ Ջնջվում են միայն տողերը (առարկա,
   * դասախոս, օր, ժամ…). էջը, հոսքերը և խմբերը մնում են։
   */
  clearCohort(user: AuthUser, cohortId: string): { removed: number } {
    const { cohort } = this.getContext(cohortId)
    this.assertCanEdit(user, cohort)
    return this.db.transaction(() => {
      const removed = this.exams.deleteByCohort(cohort.id)
      if (removed > 0) this.logBulk(user, cohort, 'exam.clear', `${removed} տող`)
      return { removed }
    })
  }

  /**
   * Դատարկում է քննագրաֆիկի **պարունակությունը**. մնում է կմախքը՝ տողերն իրենց
   * հոսքով և խմբով, իսկ առարկան, տեսակը, դասավանդողները, օրերը և ժամերը ջնջվում են։
   */
  clearContent(user: AuthUser, cohortId: string): { cleared: number } {
    const { cohort } = this.getContext(cohortId)
    this.assertCanEdit(user, cohort)
    return this.db.transaction(() => {
      const rows = this.exams.findByCohort(cohort.id)
      for (const { id, streamId, groupId } of rows) {
        this.exams.update({
          id,
          cohortId: cohort.id,
          streamId,
          groupId,
          subject: '',
          lecturer: '',
          assistant: '',
          assistant2: '',
          room: '',
          date: '',
          startTime: '',
          endTime: '',
          // Բազայի պարտադիր դաշտերը. առանց առարկայի տողում չեն ցուցադրվում
          kind: 'exam',
          form: 'oral',
          retake1Date: '',
          retake1Time: '',
          retake2Date: '',
          retake2Time: '',
          note: '',
          updatedAt: nowIso(),
          updatedBy: user.id,
        })
      }
      if (rows.length > 0) this.logBulk(user, cohort, 'exam.clear', `պարունակությունը՝ ${rows.length} տող`)
      return { cleared: rows.length }
    })
  }

  /** Պլանի ընթացիկ կիսամյակի առարկաները՝ «Քննություն/Ստուգարք» նշումով և առանց դրա։ */
  private planSubjects(cohortId: string): {
    marked: { subject: string; assessment: 'exam' | 'credit' }[]
    unmarked: string[]
  } {
    const semester = this.activeSemester()
    const subjects = (this.plans.findByCohort(cohortId)?.published?.subjects ?? []).filter((item) => item.semester === semester)
    return {
      marked: subjects.flatMap((item) => (item.assessment ? [{ subject: item.subject, assessment: item.assessment }] : [])),
      unmarked: [...new Set(subjects.filter((item) => !item.assessment).map((item) => examSubjectName(item.subject)))],
    }
  }

  /** Կազմում է տողերը պլանից և դասացուցակից. դատարկ կմախքը փոխարինվում է դրանցով։ */
  private buildFromSchedule(user: AuthUser, cohort: Cohort, marked: { subject: string; assessment: 'exam' | 'credit' }[]): number {
    for (const exam of this.exams.findByCohort(cohort.id)) if (isSkeleton(exam)) this.exams.deleteById(exam.id)
    return this.syncFromPlan(user, cohort, marked)
  }

  /**
   * «Ներմուծել դասացուցակից» կոճակը։ Առարկաները և «Քննություն/Ստուգարք» տեսակը
   * գալիս են հաստատված պլանից, դասախոսները՝ դասացուցակից (նույն կանոններով, ինչ
   * պլանը հաստատելիս)։ Արդեն լրացված տողերը չեն փոխվում, ավելանում են պակասողները։
   */
  importFromSchedule(user: AuthUser, cohortId: string): { created: number; unmarked: string[] } {
    const { cohort } = this.getContext(cohortId)
    this.assertCanEdit(user, cohort)
    if (this.approvals.statusOf(cohort.id) !== 'draft') {
      throw badRequest('Քննագրաֆիկը ուղարկված է հաստատման։ Ներմուծելու համար այն պետք է վերադարձվի լրացման')
    }
    const { marked, unmarked } = this.planSubjects(cohort.id)
    if (marked.length === 0) {
      throw badRequest(
        'Այս կուրսի հաստատված ուսումնական պլանում «Քննություն» / «Ստուգարք» նշում չկա։ ' +
          'Պլանի Excel ֆայլը նորից ներմուծեք «Ուսումնական պլան» էջում, հաստատեք, հետո կրկնեք',
      )
    }
    const created = this.db.transaction(() => this.buildFromSchedule(user, cohort, marked))
    return { created, unmarked }
  }

  /**
   * Դասացուցակում դաս պահպանելուց հետո. եթե քննագրաֆիկը դատարկ է (կամ մնացել է
   * միայն կմախքը), կազմվում է նորից, այլապես լրացվում են միայն դատարկ դասախոսները։
   */
  syncFromSchedule(user: AuthUser, cohortId: string): void {
    if (this.approvals.statusOf(cohortId) !== 'draft') return
    if (this.exams.findByCohort(cohortId).every(isSkeleton)) {
      const cohort = this.cohorts.findById(cohortId)
      const { marked } = this.planSubjects(cohortId)
      if (cohort && marked.length > 0) this.buildFromSchedule(user, cohort, marked)
      return
    }
    this.fillLecturersFromSchedule(cohortId)
  }

  /** Մաքրում է **ֆակուլտետի բոլոր կուրսերի** քննագրաֆիկները։ Էջերը մնում են։ */
  clearFaculty(user: AuthUser, facultyId: string): { removed: number; cohorts: number } {
    const faculty = this.faculties.findById(facultyId)
    if (!faculty) throw notFound('Ֆակուլտետը չի գտնվել')
    const all = this.cohorts.findByFaculty(facultyId)
    // Ստուգվում է ամեն կուրս. հաստատման ուղարկվածը չի մաքրվում ուրիշի ձեռքով
    for (const cohort of all) {
      if (this.exams.countByCohort(cohort.id) > 0) this.assertCanEdit(user, cohort)
    }
    assertCanEditExams(user, facultyId, 'draft')
    return this.db.transaction(() => {
      let removed = 0
      let cohorts = 0
      for (const cohort of all) {
        const count = this.exams.deleteByCohort(cohort.id)
        if (count === 0) continue
        this.logBulk(user, cohort, 'exam.clear', `${count} տող`)
        removed += count
        cohorts += 1
      }
      return { removed, cohorts }
    })
  }

  /** Խմբային գործողության գրառումը պատմության մեջ (ներմուծում, մաքրում)։ */
  private logBulk(user: AuthUser, cohort: Cohort, action: ChangeLogAction, summary: string): void {
    this.changeLog.insert({
      userId: user.id,
      userName: user.displayName,
      facultyId: cohort.facultyId,
      cohortId: cohort.id,
      cohortName: cohort.name,
      action,
      day: '',
      slot: summary,
      streamId: '',
      before: null,
      after: null,
    })
  }

  /**
   * Կուրսերի քննությունների քանակները՝ «Քննագրաֆիկ» բաժնի ցանկի համար։
   * Գլխավոր ադմինը տեսնում է ամբողջ համալսարանը, ֆակուլտետի ադմինը՝ իր
   * ֆակուլտետը (ներառյալ սևագրերը), մյուս օգտատերերը՝ միայն հրապարակվածը։
   */
  summary(user: AuthUser | null): { cohortId: string; count: number }[] {
    if (hasFullScope(user)) return this.exams.countsByCohort()
    // Դրսի դիտողը տեսնում է միայն հրապարակված քննագրաֆիկները, ֆակուլտետի
    // աշխատողը՝ նաև իր ֆակուլտետի դեռ չհրապարակվածները
    const visible = this.exams.countsByCohort({ publishedOnly: true })
    const published = new Set([...this.approvals.allStates()].filter(([, state]) => state.status === 'published').map(([id]) => id))
    const open = visible.filter((entry) => published.has(entry.cohortId))
    if (!user?.facultyId) return open
    const own = this.exams.countsByCohort({ facultyId: user.facultyId })
    const ownIds = new Set(own.map((entry) => entry.cohortId))
    return [...own, ...open.filter((entry) => !ownIds.has(entry.cohortId))]
  }

  create(user: AuthUser, cohortId: string, input: unknown): Exam {
    const { cohort, faculty } = this.getContext(cohortId)
    this.assertCanEdit(user, cohort)
    const parsed = parseExamInput(cohort, input)
    if (this.exams.countByCohort(cohortId) >= MAX_EXAMS_PER_COHORT) {
      throw badRequest(`Մեկ կուրսի համար կարելի է ավելացնել առավելագույնը ${MAX_EXAMS_PER_COHORT} քննություն`)
    }

    const exam: Exam = { id: createId(), cohortId, ...parsed, updatedAt: nowIso(), updatedBy: user.id }
    this.assertStudentRules(cohort, exam, null)
    this.assertNoConflicts(cohort, null, {
      ...exam,
      facultyId: faculty.id,
      facultyName: faculty.name,
      cohortName: cohort.name,
      streamName: streamNameOf(cohort, exam.streamId),
      groupName: groupNameOf(cohort, exam.streamId, exam.groupId),
      programName: cohort.settings.programName ?? '',
    })
    return this.db.transaction(() => {
      this.exams.insert(exam)
      this.log(user, cohort, faculty, 'exam.create', exam)
      return exam
    })
  }

  update(user: AuthUser, cohortId: string, examId: string, input: unknown): Exam {
    const { cohort, faculty } = this.getContext(cohortId)
    this.assertCanEdit(user, cohort)
    const existing = this.exams.findById(examId)
    if (!existing || existing.cohortId !== cohortId) throw notFound('Քննությունը չի գտնվել')

    const exam: Exam = { ...existing, ...parseExamInput(cohort, input), updatedAt: nowIso(), updatedBy: user.id }
    this.assertStudentRules(cohort, exam, existing)
    this.assertNoConflicts(cohort, existing, {
      ...exam,
      facultyId: faculty.id,
      facultyName: faculty.name,
      cohortName: cohort.name,
      streamName: streamNameOf(cohort, exam.streamId),
      groupName: groupNameOf(cohort, exam.streamId, exam.groupId),
      programName: cohort.settings.programName ?? '',
    })
    return this.db.transaction(() => {
      this.exams.update(exam)
      this.log(user, cohort, faculty, 'exam.update', exam)
      return exam
    })
  }

  /**
   * Պաշտոնական Excel ֆայլի ներմուծումը՝ մեկ ֆակուլտետի բոլոր կուրսերով։
   *
   * Ֆայլը համարվում է **հաստատված փաստաթուղթ**, ուստի բախումների ստուգում
   * չի արվում։ Ֆայլում հանդիպող, բայց կայքում չգոյություն ունեցող հոսքերն ու
   * խմբերը ստեղծվում են — քանիսը, երևում է արդյունքում։
   */
  importExams(user: AuthUser, facultyId: string, input: unknown): ExamImportResult {
    const faculty = this.faculties.findById(facultyId)
    if (!faculty) throw notFound('Ֆակուլտետը չի գտնվել')
    // Ներմուծում է ֆակուլտետի քննագրաֆիկը լրացնողը. ամեն կուրսի քայլը ստուգվում է ստորև
    assertCanEditExams(user, facultyId, 'draft')

    const { mode, sheets } = parseExamImportInput(input)

    // Մի քանի թերթ կարող է ուղղված լինել նույն էջին (օր.՝ մագիստրատուրայի
    // 1,5-տարյա և 2-տարյա ծրագրերը)։ Տողերը միավորվում են, որպեսզի
    // «փոխարինել» ռեժիմում երկրորդ թերթը չջնջի առաջինի ներմուծածը։
    const merged = new Map<string, { cohort: Cohort; rows: ExamImportRow[] }>()
    for (const sheet of sheets) {
      const cohort = this.cohorts.findById(sheet.cohortId)
      if (!cohort) throw badRequest(`Կուրսը չի գտնվել՝ ${sheet.cohortId}`)
      if (cohort.facultyId !== facultyId) throw badRequest(`«${cohort.name}»-ը այս ֆակուլտետի կուրսը չէ`)
      // Հաստատման ուղարկված կուրսի քննագրաֆիկը ներմուծմամբ չի փոխվում
      this.assertCanEdit(user, cohort)
      const entry = merged.get(cohort.id) ?? { cohort, rows: [] }
      entry.rows.push(...sheet.rows)
      merged.set(cohort.id, entry)
    }

    const prepared = [...merged.values()].map(({ cohort, rows }) => {
      if (rows.length > MAX_EXAMS_PER_COHORT) {
        throw badRequest(`«${cohort.name}»՝ մեկ կուրսի համար առավելագույնը ${MAX_EXAMS_PER_COHORT} քննություն է`)
      }
      return { cohort, sheet: { cohortId: cohort.id, rows } }
    })

    return this.db.transaction(() => {
      const results: ExamImportCohortResult[] = []
      for (const { cohort, sheet } of prepared) {
        const { streams, streamsCreated, groupsCreated, idOf } = resolveUnits(cohort, sheet.rows)
        if (streamsCreated.length > 0 || groupsCreated.length > 0) {
          this.cohorts.update({ ...cohort, settings: { ...cohort.settings, streams } })
        }

        const removed = mode === 'replace' ? this.exams.deleteByCohort(cohort.id) : 0
        for (const row of sheet.rows) {
          this.exams.insert(toExamRecord(cohort.id, row, idOf(row), user))
        }

        this.logBulk(user, cohort, 'exam.import', `${sheet.rows.length} քննություն${removed > 0 ? `, ջնջվեց ${removed}` : ''}`)

        results.push({
          cohortId: cohort.id,
          cohortName: cohort.name,
          created: sheet.rows.length,
          removed,
          streamsCreated,
          groupsCreated,
        })
      }

      return {
        cohorts: results,
        totalCreated: results.reduce((sum, item) => sum + item.created, 0),
        totalRemoved: results.reduce((sum, item) => sum + item.removed, 0),
      }
    })
  }

  remove(user: AuthUser, cohortId: string, examId: string): void {
    const { cohort, faculty } = this.getContext(cohortId)
    this.assertCanEdit(user, cohort)
    const existing = this.exams.findById(examId)
    if (!existing || existing.cohortId !== cohortId) throw notFound('Քննությունը չի գտնվել')
    this.db.transaction(() => {
      this.exams.deleteById(examId)
      this.log(user, cohort, faculty, 'exam.delete', existing)
    })
  }

  /** Քննագրաֆիկի փոփոխությունը գրանցվում է նույն պատմության մեջ, ինչ դասացուցակինը։ */
  private log(user: AuthUser, cohort: Cohort, faculty: Faculty, action: ChangeLogAction, exam: Exam): void {
    this.changeLog.insert({
      userId: user.id,
      userName: user.displayName,
      facultyId: faculty.id,
      cohortId: cohort.id,
      cohortName: cohort.name,
      action,
      day: exam.date,
      slot: `${exam.startTime}–${exam.endTime}`,
      streamId: exam.streamId ?? '',
      before: null,
      after: null,
    })
  }

  /**
   * Ուսանողների կանոնները՝ **առկա բակալավրիատի** համար։
   *
   * **Մեկ օր հանգիստ.** նույն ուսանողների բոլոր քննությունների միջև պետք է
   * լինի առնվազն մեկ օր. եթե ամսի 15-ին քննություն կա, ապա 14-ին, 15-ին և 16-ին
   * ուրիշ քննություն չի նշանակվում։ Վերաբերում է միայն «Քննություն» տեսակի
   * տողերի քննության օրվան. ստուգարքների և լուծարքների համար կանոն չկա։
   *
   * **30 րոպե.** նույն օրը նույն խմբի ստուգարքների սկզբի ժամերի միջև պետք է
   * լինի առնվազն 30 րոպե։
   *
   * Երկու կանոնն էլ համեմատում են **տարբեր** ստուգումները. նույն առարկան
   * (հոսքի մյուս խմբերի տողերը) և նույն ընտրովի խմբի առարկաները, որոնք
   * նշանակվում են նույն օրը նույն ժամին, իրար հետ չեն համեմատվում։
   *
   * Ստուգվում է միայն **հենց հիմա փոխվող** օրը/ժամը, որպեսզի ներմուծված
   * պաշտոնական տողում, օրինակ, դասախոսը փոխելը չարգելվի հին ամսաթվի պատճառով։
   */
  private assertStudentRules(cohort: Cohort, exam: Exam, previous: Exam | null): void {
    if (!exam.date || (exam.kind !== 'exam' && exam.kind !== 'credit')) return
    if (exam.kind === 'credit' && !exam.startTime) return
    const subjectKey = looseSubjectKey(exam.subject)
    const isUnchanged =
      previous !== null &&
      previous.kind === exam.kind &&
      previous.date === exam.date &&
      (exam.kind === 'exam' || previous.startTime === exam.startTime) &&
      previous.streamId === exam.streamId &&
      previous.groupId === exam.groupId &&
      looseSubjectKey(previous.subject) === subjectKey
    if (isUnchanged || !this.isBachelor(cohort)) return

    const electives = this.electiveGroups(cohort.id)
    // Նույն ուսանողների մյուս ստուգումները՝ նույն տեսակի (քննություն կամ ստուգարք)
    const others = this.exams
      .findByCohort(cohort.id)
      .filter(
        (item) =>
          item.id !== exam.id &&
          item.kind === exam.kind &&
          Boolean(item.date) &&
          sharesStudents(item, exam) &&
          !isSameAssessment(electives, item.subject, exam.subject),
      )

    if (exam.kind === 'exam') {
      const day = dayNumber(exam.date)
      const busy = others.find((item) => Math.abs(dayNumber(item.date) - day) <= EXAM_REST_DAYS)
      if (!busy) return
      throw badRequest(
        `«${exam.subject}». այս ուսանողները ${displayDate(busy.date)}-ին ունեն «${busy.subject}» քննությունը (${unitLabel(cohort, busy)}), ` +
          `ուստի ${displayDate(exam.date)}-ը չի թույլատրվում. քննությունների միջև պետք է լինի առնվազն մեկ օր հանգիստ։ Ընտրեք այլ օր։`,
      )
    }

    const start = minutesOf(exam.startTime)
    const close = others.find(
      (item) =>
        item.date === exam.date && Boolean(item.startTime) && Math.abs(minutesOf(item.startTime) - start) < CREDIT_GAP_MINUTES,
    )
    if (!close) return
    throw badRequest(
      `«${exam.subject}». այս ուսանողները ${displayDate(exam.date)}-ին ժամը ${close.startTime}-ին ունեն «${close.subject}» ստուգարքը (${unitLabel(cohort, close)}). ` +
        `նույն օրվա ստուգարքների միջև պետք է լինի առնվազն ${CREDIT_GAP_MINUTES} րոպե։ Ընտրեք այլ ժամ։`,
    )
  }

  /**
   * Նույն ֆակուլտետում նույն դասախոսը կամ նույն լսարանը չի կարող լինել երկու
   * համընկնող քննության։ Բախումը մերժվում է 409-ով՝ ցուցակով, որը UI-ն կարող է ցույց տալ։
   *
   * **Առկա բակալավրիատում** դասախոսը նույն ժամին կարող է լինել միայն **նույն
   * հոսքում** (նրա բոլոր խմբերում). ուրիշ հոսքում կամ ուրիշ կուրսում նույն ժամին
   * նա չի կարող լինել, նույնիսկ նույն առարկայով։ Բացառությունը ընտրովի առարկան
   * է, որը նույն օրը նույն ժամին ընդհանուր է կուրսի բոլոր խմբերի համար։ Այս
   * կանոնը ստուգվում է միայն օրը, ժամը, հոսքը կամ դասախոսը փոխելիս, որպեսզի
   * ներմուծված պաշտոնական տողի մյուս վանդակները մնան խմբագրելի։
   */
  private assertNoConflicts(cohort: Cohort, previous: Exam | null, candidate: ExamWithContext): void {
    // Օր կամ ժամ չունեցող տողը (պլանից եկած, դեռ չլրացված) ոչ մեկի հետ չի բախվում
    if (!candidate.date || !candidate.startTime) return
    const overlapping = this.exams
      .findWithContext({ facultyId: candidate.facultyId, date: candidate.date })
      .filter((exam) => exam.id !== candidate.id && Boolean(exam.startTime) && timesOverlap(candidate, exam))

    const conflicts: ExamConflict[] = []
    const collect = (kind: ExamConflict['kind'], name: string, matches: ExamWithContext[]): void => {
      if (matches.length === 0) return
      conflicts.push({
        kind,
        name,
        date: candidate.date,
        startTime: candidate.startTime,
        endTime: candidate.endTime,
        isInternal: false,
        locations: matches.map(toLocation),
      })
    }

    const lecturerKey = normalizeName(candidate.lecturer)
    const roomKey = normalizeName(candidate.room)
    const subjectKey = normalizeName(candidate.subject)
    /**
     * **Մեկ նիստ՝ մի քանի խմբի համար։** Պաշտոնական քննագրաֆիկում նույն առարկան
     * նույն օրն ու ժամին գրվում է ամեն խմբի համար առանձին տողով — դասախոսը մեկն
     * է, քննությունը՝ նույնը։ Դա բախում չէ, այլ աղյուսակի գրելաձև։
     *
     * Բախում է միայն այն, երբ նույն դասախոսը նույն ժամին **ուրիշ առարկայի**
     * քննություն ունի։
     */
    const isSameSession = (exam: ExamWithContext): boolean =>
      normalizeName(exam.subject) === subjectKey && exam.date === candidate.date && exam.startTime === candidate.startTime

    const isBachelor = this.isBachelor(cohort)
    if (lecturerKey && isBachelor) {
      const isUnchanged =
        previous !== null &&
        previous.date === candidate.date &&
        previous.startTime === candidate.startTime &&
        previous.endTime === candidate.endTime &&
        previous.streamId === candidate.streamId &&
        normalizeName(previous.lecturer) === lecturerKey
      if (!isUnchanged) {
        const isElective = electiveGroupOf(this.electiveGroups(cohort.id), candidate.subject) !== null
        // Ընտրովի առարկայի նույն նիստը ընդհանուր է կուրսի հոսքերի համար
        const isSharedElective = (exam: ExamWithContext): boolean =>
          isElective && exam.cohortId === candidate.cohortId && isSameSession(exam)
        collect(
          'lecturer',
          candidate.lecturer,
          overlapping.filter(
            (exam) => normalizeName(exam.lecturer) === lecturerKey && !inSameStream(exam, candidate) && !isSharedElective(exam),
          ),
        )
      }
    } else if (lecturerKey) {
      collect(
        'lecturer',
        candidate.lecturer,
        overlapping.filter((exam) => normalizeName(exam.lecturer) === lecturerKey && !isSameSession(exam)),
      )
    }
    // Լսարանը պաշտոնական ձևում չկա. դատարկի դեպքում ստուգելու բան չկա
    if (roomKey) {
      collect(
        'room',
        candidate.room,
        overlapping.filter((exam) => normalizeName(exam.room) === roomKey && !isSameSession(exam)),
      )
    }
    if (conflicts.length === 0) return

    const streamNote =
      isBachelor && conflicts.some((item) => item.kind === 'lecturer')
        ? ' Նույն ժամին դասախոսը կարող է քննության լինել միայն նույն հոսքի խմբերում։'
        : ''
    throw conflict(
      `Դասախոսը կամ լսարանը ${candidate.date}-ին ${candidate.startTime}–${candidate.endTime} արդեն զբաղված է՝ ${describeConflicts(conflicts)}։ Ընտրեք այլ ժամ կամ լսարան։${streamNote}`,
      { conflicts },
    )
  }
}
