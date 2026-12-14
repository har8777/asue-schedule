import type { Database } from '../../core/database/database.ts'
import { badRequest, forbidden, notFound } from '../../core/http/http-error.ts'
import { asRecord, optionalString, requireOneOf } from '../../core/validation/validators.ts'
import { hasFullScope } from '../auth/auth.guards.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { CohortsRepository } from '../cohorts/cohorts.repository.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { Faculty } from '../faculties/faculties.types.ts'
import {
  APPROVAL_HISTORY_LIMIT,
  EXAM_APPROVAL_ACTIONS,
  EXAM_FORWARD_STEPS,
  EXAM_STATUSES,
  MAX_APPROVAL_NOTE,
  type ExamApprovalAction,
  type ExamStatus,
} from './exam-approvals.constants.ts'
import { canEditExams, canPerform, isFacultyEditor } from './exam-approvals.policy.ts'
import type { ExamApprovalsRepository, ExamApprovalState } from './exam-approvals.repository.ts'
import type { CohortExamApproval, FacultyExamApproval, FacultyExamApprovalSummary } from './exam-approvals.types.ts'

type ForwardAction = keyof typeof EXAM_FORWARD_STEPS

const isForward = (action: ExamApprovalAction): action is ForwardAction => action in EXAM_FORWARD_STEPS

const stageOf = (status: ExamStatus): number => EXAM_STATUSES.indexOf(status)

interface CohortRow {
  cohort: Cohort
  state: ExamApprovalState
  exams: number
  incomplete: number
}

/**
 * Քննագրաֆիկի հաստատման շղթան՝ փոխդեկան → բաժնի պետ → պրոռեկտոր → հրապարակում։
 *
 * Կարգավիճակը պահվում է ամեն կուրսի համար։ Ֆակուլտետի `examApprovalMode`-ը
 * որոշում է միայն **գործողության չափը**. `faculty`՝ գործողությունը կիրառվում է
 * ֆակուլտետի բոլոր կուրսերին միասին, `cohort`՝ մեկ ընտրված կուրսին։ Ռեժիմը
 * փոխելիս տվյալ տեղափոխել պետք չէ։
 */
export class ExamApprovalsService {
  private readonly db: Database
  private readonly approvals: ExamApprovalsRepository
  private readonly faculties: FacultiesRepository
  private readonly cohorts: CohortsRepository

  constructor(db: Database, approvals: ExamApprovalsRepository, faculties: FacultiesRepository, cohorts: CohortsRepository) {
    this.db = db
    this.approvals = approvals
    this.faculties = faculties
    this.cohorts = cohorts
  }

  /** Շղթան տեսնում են ֆակուլտետի աշխատողը և համալսարանական մակարդակի հաշիվները։ */
  private assertCanSee(user: AuthUser, facultyId: string): void {
    if (hasFullScope(user) || isFacultyEditor(user, facultyId)) return
    throw forbidden('Այս ֆակուլտետի քննագրաֆիկի հաստատումը Ձեզ հասանելի չէ')
  }

  private rowsOf(faculty: Faculty): CohortRow[] {
    const states = this.approvals.statesOfFaculty(faculty.id)
    const counts = this.approvals.countsOfFaculty(faculty.id)
    return this.cohorts.findByFaculty(faculty.id).map((cohort) => ({
      cohort,
      state: states.get(cohort.id) ?? { status: 'draft', unlockRequest: null },
      exams: counts.get(cohort.id)?.exams ?? 0,
      incomplete: counts.get(cohort.id)?.incomplete ?? 0,
    }))
  }

  /**
   * Ֆակուլտետի ընդհանուր քայլը՝ քննագրաֆիկ ունեցող կուրսերից **ամենահետ
   * մնացածը**. հենց նա է որոշում, թե ում հերթն է։ Դատարկ ֆակուլտետը սևագիր է։
   */
  private static overallStatus(rows: CohortRow[]): ExamStatus {
    const filled = rows.filter((row) => row.exams > 0)
    if (filled.length === 0) return 'draft'
    return filled.reduce<ExamStatus>((lowest, row) => (stageOf(row.state.status) < stageOf(lowest) ? row.state.status : lowest), 'published')
  }

  /** Ո՞ր կուրսերին է վերաբերում գործողությունը և ո՞ր կուրսերում է այն թույլատրված այս օգտատիրոջը։ */
  private static targetsOf(user: AuthUser, facultyId: string, rows: CohortRow[], action: ExamApprovalAction): CohortRow[] {
    // Առաջ են գնում միայն քննագրաֆիկ ունեցող կուրսերը. դատարկը հաստատելու բան չունի
    const scope = isForward(action) ? rows.filter((row) => row.exams > 0) : rows
    return scope.filter((row) => canPerform(user, facultyId, row.state.status, action))
  }

  private static availableActions(user: AuthUser, facultyId: string, rows: CohortRow[]): ExamApprovalAction[] {
    return EXAM_APPROVAL_ACTIONS.filter((action) => ExamApprovalsService.targetsOf(user, facultyId, rows, action).length > 0)
  }

  getFaculty(user: AuthUser, facultyId: string): FacultyExamApproval {
    const faculty = this.faculties.findById(facultyId)
    if (!faculty) throw notFound('Ֆակուլտետը չի գտնվել')
    this.assertCanSee(user, facultyId)

    const rows = this.rowsOf(faculty)
    const isPerCohort = faculty.examApprovalMode === 'cohort'
    const cohorts = rows.map(
      (row): CohortExamApproval => ({
        cohortId: row.cohort.id,
        cohortName: row.cohort.name,
        status: row.state.status,
        exams: row.exams,
        incomplete: row.incomplete,
        canEdit: canEditExams(user, facultyId, row.state.status),
        actions: isPerCohort ? ExamApprovalsService.availableActions(user, facultyId, [row]) : [],
        unlockRequest: row.state.unlockRequest,
      }),
    )
    return {
      facultyId,
      mode: faculty.examApprovalMode,
      status: ExamApprovalsService.overallStatus(rows),
      exams: rows.reduce((sum, row) => sum + row.exams, 0),
      incomplete: rows.reduce((sum, row) => sum + row.incomplete, 0),
      actions: isPerCohort ? [] : ExamApprovalsService.availableActions(user, facultyId, rows),
      unlockRequest: rows.find((row) => row.state.unlockRequest)?.state.unlockRequest ?? null,
      cohorts,
      history: this.approvals.history(facultyId, APPROVAL_HISTORY_LIMIT),
    }
  }

  /** Բոլոր հասանելի ֆակուլտետների քայլերը՝ «Քննագրաֆիկ» ցանկի նշանների համար։ */
  list(user: AuthUser): FacultyExamApprovalSummary[] {
    return this.faculties
      .findAll()
      .filter((faculty) => hasFullScope(user) || isFacultyEditor(user, faculty.id))
      .map((faculty) => {
        const rows = this.rowsOf(faculty)
        const forward = (Object.keys(EXAM_FORWARD_STEPS) as ForwardAction[]).some(
          (action) => ExamApprovalsService.targetsOf(user, faculty.id, rows, action).length > 0,
        )
        return {
          facultyId: faculty.id,
          mode: faculty.examApprovalMode,
          status: ExamApprovalsService.overallStatus(rows),
          exams: rows.reduce((sum, row) => sum + row.exams, 0),
          isAwaitingUser: forward,
          hasUnlockRequest: rows.some((row) => row.state.unlockRequest !== null),
          cohorts: rows.map((row) => ({ cohortId: row.cohort.id, status: row.state.status, exams: row.exams })),
        }
      })
  }

  /**
   * Կատարում է շղթայի գործողությունը։ `faculty` ռեժիմում՝ ֆակուլտետի բոլոր
   * համապատասխան կուրսերի համար միասին, `cohort` ռեժիմում՝ `cohortId`-ով
   * նշված կուրսի համար։ Քննագրաֆիկի տողերը ոչ մի գործողությունից չեն փոխվում։
   */
  perform(user: AuthUser, facultyId: string, actionInput: unknown, input: unknown): FacultyExamApproval {
    const faculty = this.faculties.findById(facultyId)
    if (!faculty) throw notFound('Ֆակուլտետը չի գտնվել')
    this.assertCanSee(user, facultyId)
    const action = requireOneOf(actionInput, EXAM_APPROVAL_ACTIONS, 'Գործողություն')
    const body = asRecord(input ?? {})
    const note = optionalString(body.note, 'Նշում', MAX_APPROVAL_NOTE) ?? ''
    const cohortId = typeof body.cohortId === 'string' && body.cohortId ? body.cohortId : null

    const rows = this.rowsOf(faculty)
    let scope = rows
    if (faculty.examApprovalMode === 'cohort') {
      if (!cohortId) throw badRequest('Այս ֆակուլտետում քննագրաֆիկը հաստատվում է ամեն կուրսի համար առանձին. ընտրեք կուրսը')
      scope = rows.filter((row) => row.cohort.id === cohortId)
      if (scope.length === 0) throw notFound('Կուրսը չի գտնվել')
    } else if (cohortId) {
      throw badRequest('Այս ֆակուլտետի քննագրաֆիկը հաստատվում է ամբողջությամբ, ոչ թե ըստ կուրսերի')
    }

    const targets = ExamApprovalsService.targetsOf(user, facultyId, scope, action)
    if (targets.length === 0) throw forbidden(ExamApprovalsService.refusal(action, scope))

    if (action === 'submit') {
      const unfinished = targets.filter((row) => row.incomplete > 0)
      if (unfinished.length > 0) {
        const total = unfinished.reduce((sum, row) => sum + row.incomplete, 0)
        const where = unfinished.map((row) => `«${row.cohort.name}»՝ ${row.incomplete}`).join(', ')
        throw badRequest(
          `Հաստատելուց առաջ լրացրեք բաց մնացած տողերը. ${total} տողում չկա դասախոս, քննության օր կամ ժամ (${where})։`,
        )
      }
    }

    this.db.transaction(() => {
      const toStatus: ExamStatus | null = isForward(action) ? EXAM_FORWARD_STEPS[action].to : action === 'return' ? 'draft' : null
      for (const row of targets) {
        if (toStatus) this.approvals.setStatus(row.cohort.id, toStatus)
        else this.approvals.setUnlockRequest(row.cohort.id, note, user.displayName)
      }
      this.approvals.addEvent({
        facultyId,
        // Ամբողջ ֆակուլտետի գործողությունը գրանցվում է մեկ տողով՝ առանց կուրսի
        cohortId: faculty.examApprovalMode === 'cohort' ? cohortId : null,
        action,
        toStatus: toStatus ?? ExamApprovalsService.overallStatus(scope),
        userId: user.id,
        userName: user.displayName,
        note,
      })
    })
    return this.getFaculty(user, facultyId)
  }

  /** Ինչո՞ւ գործողությունը հնարավոր չէ՝ հասկանալի բառերով։ */
  private static refusal(action: ExamApprovalAction, scope: CohortRow[]): string {
    if (isForward(action) && !scope.some((row) => row.exams > 0)) return 'Քննագրաֆիկը դատարկ է՝ հաստատելու բան չկա'
    switch (action) {
      case 'submit':
        return 'Քննագրաֆիկը արդեն ուղարկված է ստուգման կամ Ձեզ հասանելի չէ'
      case 'review':
        return 'Այս քայլը ակադեմիական կազմի սպասարկման բաժնի պետինն է և բացվում է փոխդեկանի հաստատումից հետո'
      case 'approve':
        return 'Այս քայլը պրոռեկտորինն է և բացվում է բաժնի պետի հաստատումից հետո'
      case 'publish':
        return 'Հրապարակում է գլխավոր ադմինիստրատորը՝ պրոռեկտորի հաստատումից հետո'
      case 'return':
        return 'Այս քայլում քննագրաֆիկը վերադարձնել չեք կարող'
      case 'request':
        return 'Խմբագրման թույլտվություն խնդրելու կարիք չկա'
    }
  }
}
