import type { Database, SqlParam } from '../../core/database/database.ts'
import type { CohortSettings } from '../cohorts/cohorts.types.ts'
import type { ExamKind } from './exams.constants.ts'
import type { Exam, ExamWithContext } from './exams.types.ts'

interface ExamRow {
  id: string
  cohort_id: string
  stream_id: string | null
  subject: string
  lecturer: string
  room: string
  exam_date: string
  start_time: string
  end_time: string
  kind: ExamKind
  note: string
  updated_at: string
  updated_by: string | null
}

interface ExamContextRow extends ExamRow {
  faculty_id: string
  faculty_name: string
  cohort_name: string
  cohort_settings: string
}

const toExam = (row: ExamRow): Exam => ({
  id: row.id,
  cohortId: row.cohort_id,
  streamId: row.stream_id,
  subject: row.subject,
  lecturer: row.lecturer,
  room: row.room,
  date: row.exam_date,
  startTime: row.start_time,
  endTime: row.end_time,
  kind: row.kind,
  note: row.note,
  updatedAt: row.updated_at,
  updatedBy: row.updated_by,
})

const findStreamName = (rawSettings: string, streamId: string | null): string | null => {
  if (!streamId) return null
  try {
    const settings = JSON.parse(rawSettings) as CohortSettings
    return settings.streams?.find((stream) => stream.id === streamId)?.name ?? streamId
  } catch {
    return streamId
  }
}

const CONTEXT_SELECT = `
  SELECT e.*, c.faculty_id, c.name AS cohort_name, c.settings AS cohort_settings, f.name AS faculty_name
  FROM cohort_exams e
  JOIN cohorts c ON c.id = e.cohort_id
  JOIN faculties f ON f.id = c.faculty_id`

type ConflictFilter = { facultyId?: string; date?: string }

export class ExamsRepository {
  private readonly db: Database

  constructor(db: Database) {
    this.db = db
  }

  findByCohort(cohortId: string): Exam[] {
    return this.db
      .all<ExamRow>(
        'SELECT * FROM cohort_exams WHERE cohort_id = ? ORDER BY exam_date, start_time, subject COLLATE NOCASE',
        cohortId,
      )
      .map(toExam)
  }

  findAll(): Exam[] {
    return this.db
      .all<ExamRow>('SELECT * FROM cohort_exams ORDER BY cohort_id, exam_date, start_time')
      .map(toExam)
  }

  findById(id: string): Exam | null {
    const row = this.db.get<ExamRow>('SELECT * FROM cohort_exams WHERE id = ?', id)
    return row ? toExam(row) : null
  }

  countByCohort(cohortId: string): number {
    return this.db.get<{ value: number }>('SELECT COUNT(*) AS value FROM cohort_exams WHERE cohort_id = ?', cohortId)?.value ?? 0
  }

  /**
   * Քննությունների քանակը՝ ըստ կուրսի։ Օգտագործվում է «Քննագրաֆիկ» բաժնի ցանկում,
   * որ երևա, թե որ կուրսերն արդեն ունեն գրաֆիկ։
   */
  countsByCohort(filter: { facultyId?: string; publishedOnly?: boolean } = {}): { cohortId: string; count: number }[] {
    const conditions: string[] = []
    const params: SqlParam[] = []
    if (filter.publishedOnly) {
      conditions.push('c.is_published = 1', 'f.is_published = 1')
    }
    if (filter.facultyId) {
      conditions.push('c.faculty_id = ?')
      params.push(filter.facultyId)
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
    return this.db.all<{ cohortId: string; count: number }>(
      `SELECT e.cohort_id AS cohortId, COUNT(*) AS count
       FROM cohort_exams e
       JOIN cohorts c ON c.id = e.cohort_id
       JOIN faculties f ON f.id = c.faculty_id${where}
       GROUP BY e.cohort_id`,
      ...params,
    )
  }

  /** Գրառումները՝ ֆակուլտետի/կուրսի համատեքստով։ Բախումները ստուգվում են մեկ ֆակուլտետի և մեկ օրվա շրջանակում։ */
  findWithContext(filter: ConflictFilter = {}): ExamWithContext[] {
    const conditions: string[] = []
    const params: SqlParam[] = []
    if (filter.facultyId) {
      conditions.push('c.faculty_id = ?')
      params.push(filter.facultyId)
    }
    if (filter.date) {
      conditions.push('e.exam_date = ?')
      params.push(filter.date)
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
    return this.db.all<ExamContextRow>(`${CONTEXT_SELECT}${where}`, ...params).map((row) => ({
      ...toExam(row),
      facultyId: row.faculty_id,
      facultyName: row.faculty_name,
      cohortName: row.cohort_name,
      streamName: findStreamName(row.cohort_settings, row.stream_id),
    }))
  }

  insert(exam: Exam): void {
    this.db.run(
      `INSERT INTO cohort_exams (id, cohort_id, stream_id, subject, lecturer, room, exam_date, start_time, end_time, kind, note, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      exam.id,
      exam.cohortId,
      exam.streamId,
      exam.subject,
      exam.lecturer,
      exam.room,
      exam.date,
      exam.startTime,
      exam.endTime,
      exam.kind,
      exam.note,
      exam.updatedAt,
      exam.updatedBy,
    )
  }

  update(exam: Exam): void {
    this.db.run(
      `UPDATE cohort_exams
       SET stream_id = ?, subject = ?, lecturer = ?, room = ?, exam_date = ?, start_time = ?, end_time = ?, kind = ?, note = ?, updated_at = ?, updated_by = ?
       WHERE id = ?`,
      exam.streamId,
      exam.subject,
      exam.lecturer,
      exam.room,
      exam.date,
      exam.startTime,
      exam.endTime,
      exam.kind,
      exam.note,
      exam.updatedAt,
      exam.updatedBy,
      exam.id,
    )
  }

  deleteById(id: string): number {
    return this.db.run('DELETE FROM cohort_exams WHERE id = ?', id)
  }

  deleteByCohort(cohortId: string): number {
    return this.db.run('DELETE FROM cohort_exams WHERE cohort_id = ?', cohortId)
  }
}
