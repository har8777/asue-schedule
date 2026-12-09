import type { Database } from '../../core/database/database.ts'
import { badRequest, conflict, notFound } from '../../core/http/http-error.ts'
import { createId, normalizeName, nowIso } from '../../core/utils/id.ts'
import { assertFacultyAccess, hasFullScope } from '../auth/auth.guards.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { ChangeLogAction } from '../change-log/change-log.types.ts'
import type { ChangeLogRepository } from '../change-log/change-log.repository.ts'
import type { CohortsRepository } from '../cohorts/cohorts.repository.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { Faculty } from '../faculties/faculties.types.ts'
import { MAX_EXAMS_PER_COHORT } from './exams.constants.ts'
import {
  parseExamImportInput,
  resolveUnits,
  toExamRecord,
  type ExamImportCohortResult,
  type ExamImportResult,
  type ExamImportRow,
} from './exams.import.ts'
import type { ExamsRepository } from './exams.repository.ts'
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

  constructor(
    db: Database,
    exams: ExamsRepository,
    cohorts: CohortsRepository,
    faculties: FacultiesRepository,
    changeLog: ChangeLogRepository,
  ) {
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

  /**
   * Քննագրաֆիկը տեսնում են միայն մուտք գործած օգտատերերը։ Սևագիր կուրսը (կամ
   * սևագիր ֆակուլտետը) տեսնում է գլխավոր ադմինը և տվյալ ֆակուլտետի ադմինը,
   * մնացած մուտք գործած օգտատերերը՝ միայն հրապարակվածը։
   */
  getSchedule(cohortId: string, user: AuthUser): CohortExams {
    const { cohort, faculty } = this.getContext(cohortId)
    const isOwner = user.facultyId === faculty.id
    if (!hasFullScope(user) && !isOwner && (!cohort.isPublished || !faculty.isPublished)) {
      throw notFound('Կուրսը չի գտնվել')
    }
    return { faculty, cohort, exams: this.exams.findByCohort(cohortId) }
  }

  /**
   * Կուրսերի քննությունների քանակները՝ «Քննագրաֆիկ» բաժնի ցանկի համար։
   * Գլխավոր ադմինը տեսնում է ամբողջ համալսարանը, ֆակուլտետի ադմինը՝ իր
   * ֆակուլտետը (ներառյալ սևագրերը), մյուս օգտատերերը՝ միայն հրապարակվածը։
   */
  summary(user: AuthUser): { cohortId: string; count: number }[] {
    if (hasFullScope(user)) return this.exams.countsByCohort()
    if (user.facultyId) return this.exams.countsByCohort({ facultyId: user.facultyId })
    return this.exams.countsByCohort({ publishedOnly: true })
  }

  create(user: AuthUser, cohortId: string, input: unknown): Exam {
    const { cohort, faculty } = this.getContext(cohortId)
    assertFacultyAccess(user, faculty.id)
    const parsed = parseExamInput(cohort, input)
    if (this.exams.countByCohort(cohortId) >= MAX_EXAMS_PER_COHORT) {
      throw badRequest(`Մեկ կուրսի համար կարելի է ավելացնել առավելագույնը ${MAX_EXAMS_PER_COHORT} քննություն`)
    }

    const exam: Exam = { id: createId(), cohortId, ...parsed, updatedAt: nowIso(), updatedBy: user.id }
    this.assertNoConflicts({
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
    assertFacultyAccess(user, faculty.id)
    const existing = this.exams.findById(examId)
    if (!existing || existing.cohortId !== cohortId) throw notFound('Քննությունը չի գտնվել')

    const exam: Exam = { ...existing, ...parseExamInput(cohort, input), updatedAt: nowIso(), updatedBy: user.id }
    this.assertNoConflicts({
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
    assertFacultyAccess(user, facultyId)

    const { mode, sheets } = parseExamImportInput(input)

    // Մի քանի թերթ կարող է ուղղված լինել նույն էջին (օր.՝ մագիստրատուրայի
    // 1,5-տարյա և 2-տարյա ծրագրերը)։ Տողերը միավորվում են, որպեսզի
    // «փոխարինել» ռեժիմում երկրորդ թերթը չջնջի առաջինի ներմուծածը։
    const merged = new Map<string, { cohort: Cohort; rows: ExamImportRow[] }>()
    for (const sheet of sheets) {
      const cohort = this.cohorts.findById(sheet.cohortId)
      if (!cohort) throw badRequest(`Կուրսը չի գտնվել՝ ${sheet.cohortId}`)
      if (cohort.facultyId !== facultyId) throw badRequest(`«${cohort.name}»-ը այս ֆակուլտետի կուրսը չէ`)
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

        this.changeLog.insert({
          userId: user.id,
          userName: user.displayName,
          facultyId: faculty.id,
          cohortId: cohort.id,
          cohortName: cohort.name,
          action: 'exam.import',
          day: '',
          slot: `${sheet.rows.length} քննություն${removed > 0 ? `, ջնջվեց ${removed}` : ''}`,
          streamId: '',
          before: null,
          after: null,
        })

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
    assertFacultyAccess(user, faculty.id)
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
   * Նույն ֆակուլտետում նույն դասախոսը կամ նույն լսարանը չի կարող լինել երկու
   * համընկնող քննության։ Բախումը մերժվում է 409-ով՝ ցուցակով, որը UI-ն կարող է ցույց տալ։
   */
  private assertNoConflicts(candidate: ExamWithContext): void {
    const overlapping = this.exams
      .findWithContext({ facultyId: candidate.facultyId, date: candidate.date })
      .filter((exam) => exam.id !== candidate.id && timesOverlap(candidate, exam))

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

    collect(
      'lecturer',
      candidate.lecturer,
      overlapping.filter((exam) => normalizeName(exam.lecturer) === lecturerKey && !isSameSession(exam)),
    )
    // Լսարանը պաշտոնական ձևում չկա. դատարկի դեպքում ստուգելու բան չկա
    if (roomKey) {
      collect(
        'room',
        candidate.room,
        overlapping.filter((exam) => normalizeName(exam.room) === roomKey && !isSameSession(exam)),
      )
    }
    if (conflicts.length === 0) return

    throw conflict(
      `Դասախոսը կամ լսարանը ${candidate.date}-ին ${candidate.startTime}–${candidate.endTime} արդեն զբաղված է՝ ${describeConflicts(conflicts)}։ Ընտրեք այլ ժամ կամ լսարան։`,
      { conflicts },
    )
  }
}
