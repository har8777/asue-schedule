import type { Database } from '../../core/database/database.ts'
import { createId, nowIso } from '../../core/utils/id.ts'
import { EXAM_STATUSES, type ExamApprovalAction, type ExamStatus } from './exam-approvals.constants.ts'
import type { ExamApprovalEvent, ExamUnlockRequest } from './exam-approvals.types.ts'

interface ApprovalRow {
  cohort_id: string
  status: string
  unlock_note: string
  unlock_by: string
  unlock_at: string
}

export interface ExamApprovalState {
  status: ExamStatus
  unlockRequest: ExamUnlockRequest | null
}

const DRAFT: ExamApprovalState = { status: 'draft', unlockRequest: null }

const toStatus = (value: string): ExamStatus =>
  (EXAM_STATUSES as readonly string[]).includes(value) ? (value as ExamStatus) : 'draft'

const toState = (row: ApprovalRow): ExamApprovalState => ({
  status: toStatus(row.status),
  unlockRequest: row.unlock_at ? { note: row.unlock_note, userName: row.unlock_by, at: row.unlock_at } : null,
})

/**
 * Քննագրաֆիկի կարգավիճակները։ Տող չունեցող կուրսը **սևագիր** է, ուստի նոր
 * կուրսի համար առանձին գրառում ստեղծել պետք չէ։
 */
export class ExamApprovalsRepository {
  private readonly db: Database

  constructor(db: Database) {
    this.db = db
  }

  stateOf(cohortId: string): ExamApprovalState {
    const row = this.db.get<ApprovalRow>('SELECT * FROM cohort_exam_approvals WHERE cohort_id = ?', cohortId)
    return row ? toState(row) : DRAFT
  }

  statusOf(cohortId: string): ExamStatus {
    return this.stateOf(cohortId).status
  }

  /** Ֆակուլտետի կուրսերի կարգավիճակները՝ ըստ կուրսի id-ի։ Բացակայողը սևագիր է։ */
  statesOfFaculty(facultyId: string): Map<string, ExamApprovalState> {
    const rows = this.db.all<ApprovalRow>(
      `SELECT a.* FROM cohort_exam_approvals a JOIN cohorts c ON c.id = a.cohort_id WHERE c.faculty_id = ?`,
      facultyId,
    )
    return new Map(rows.map((row) => [row.cohort_id, toState(row)]))
  }

  allStates(): Map<string, ExamApprovalState> {
    const rows = this.db.all<ApprovalRow>('SELECT * FROM cohort_exam_approvals')
    return new Map(rows.map((row) => [row.cohort_id, toState(row)]))
  }

  /** Կարգավիճակի փոփոխությունը փակում է նաև խմբագրման խնդրանքը՝ այն արդեն լուծված է։ */
  setStatus(cohortId: string, status: ExamStatus): void {
    this.db.run(
      `INSERT INTO cohort_exam_approvals (cohort_id, status, unlock_note, unlock_by, unlock_at, updated_at)
       VALUES (?, ?, '', '', '', ?)
       ON CONFLICT(cohort_id) DO UPDATE SET status = excluded.status, unlock_note = '', unlock_by = '', unlock_at = '',
                                            updated_at = excluded.updated_at`,
      cohortId,
      status,
      nowIso(),
    )
  }

  setUnlockRequest(cohortId: string, note: string, userName: string): void {
    const now = nowIso()
    this.db.run('UPDATE cohort_exam_approvals SET unlock_note = ?, unlock_by = ?, unlock_at = ?, updated_at = ? WHERE cohort_id = ?', note, userName, now, now, cohortId)
  }

  /** Քննագրաֆիկի տողերի քանակը և չլրացվածները (առանց դասախոսի, օրվա կամ ժամի)՝ ըստ կուրսի։ */
  countsOfFaculty(facultyId: string): Map<string, { exams: number; incomplete: number }> {
    const rows = this.db.all<{ cohort_id: string; exams: number; incomplete: number }>(
      `SELECT e.cohort_id, COUNT(*) AS exams,
              SUM(CASE WHEN e.lecturer = '' OR e.exam_date = '' OR e.start_time = '' THEN 1 ELSE 0 END) AS incomplete
       FROM cohort_exams e JOIN cohorts c ON c.id = e.cohort_id
       WHERE c.faculty_id = ?
       GROUP BY e.cohort_id`,
      facultyId,
    )
    return new Map(rows.map((row) => [row.cohort_id, { exams: row.exams, incomplete: row.incomplete ?? 0 }]))
  }

  addEvent(event: {
    facultyId: string
    cohortId: string | null
    action: ExamApprovalAction
    toStatus: ExamStatus
    userId: string
    userName: string
    note: string
  }): void {
    this.db.run(
      `INSERT INTO exam_approval_events (id, faculty_id, cohort_id, action, to_status, user_id, user_name, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      createId(),
      event.facultyId,
      event.cohortId,
      event.action,
      event.toStatus,
      event.userId,
      event.userName,
      event.note,
      nowIso(),
    )
  }

  history(facultyId: string, limit: number): ExamApprovalEvent[] {
    return this.db
      .all<{
        id: string
        cohort_id: string | null
        cohort_name: string | null
        action: string
        to_status: string
        user_name: string
        note: string
        created_at: string
      }>(
        `SELECT e.id, e.cohort_id, c.name AS cohort_name, e.action, e.to_status, e.user_name, e.note, e.created_at
         FROM exam_approval_events e LEFT JOIN cohorts c ON c.id = e.cohort_id
         WHERE e.faculty_id = ?
         ORDER BY e.created_at DESC, e.rowid DESC
         LIMIT ?`,
        facultyId,
        limit,
      )
      .map((row) => ({
        id: row.id,
        cohortId: row.cohort_id,
        cohortName: row.cohort_name,
        action: row.action as ExamApprovalAction,
        toStatus: toStatus(row.to_status),
        userName: row.user_name,
        note: row.note,
        createdAt: row.created_at,
      }))
  }
}
