import type { Database } from '../../core/database/database.ts'
import type { Faculty } from './faculties.types.ts'

interface FacultyRow {
  id: string
  name: string
  short_name: string
  building: string
  dean: string
  dean_signature: string
  sort_order: number
  is_published: number
  exam_approval_mode: string
  created_at: string
}

const toFaculty = (row: FacultyRow): Faculty => ({
  id: row.id,
  name: row.name,
  shortName: row.short_name,
  building: row.building,
  dean: row.dean,
  deanSignature: row.dean_signature ?? '',
  sortOrder: row.sort_order,
  isPublished: row.is_published === 1,
  examApprovalMode: row.exam_approval_mode === 'cohort' ? 'cohort' : 'faculty',
  createdAt: row.created_at,
})

export class FacultiesRepository {
  private readonly db: Database

  constructor(db: Database) {
    this.db = db
  }

  findAll(): Faculty[] {
    return this.db.all<FacultyRow>('SELECT * FROM faculties ORDER BY sort_order, name').map(toFaculty)
  }

  findById(id: string): Faculty | null {
    const row = this.db.get<FacultyRow>('SELECT * FROM faculties WHERE id = ?', id)
    return row ? toFaculty(row) : null
  }

  findByName(name: string): Faculty | null {
    const row = this.db.get<FacultyRow>('SELECT * FROM faculties WHERE name = ?', name)
    return row ? toFaculty(row) : null
  }

  nextSortOrder(): number {
    return (this.db.get<{ value: number | null }>('SELECT MAX(sort_order) AS value FROM faculties')?.value ?? 0) + 1
  }

  insert(faculty: Faculty): void {
    this.db.run(
      'INSERT INTO faculties (id, name, short_name, building, dean, dean_signature, sort_order, is_published, exam_approval_mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      faculty.id,
      faculty.name,
      faculty.shortName,
      faculty.building,
      faculty.dean,
      faculty.deanSignature,
      faculty.sortOrder,
      faculty.isPublished ? 1 : 0,
      faculty.examApprovalMode,
      faculty.createdAt,
    )
  }

  update(faculty: Faculty): void {
    this.db.run(
      'UPDATE faculties SET name = ?, short_name = ?, building = ?, dean = ?, dean_signature = ?, sort_order = ?, is_published = ?, exam_approval_mode = ? WHERE id = ?',
      faculty.name,
      faculty.shortName,
      faculty.building,
      faculty.dean,
      faculty.deanSignature,
      faculty.sortOrder,
      faculty.isPublished ? 1 : 0,
      faculty.examApprovalMode,
      faculty.id,
    )
  }

  delete(id: string): void {
    this.db.run('DELETE FROM faculties WHERE id = ?', id)
  }

  deleteAll(): void {
    this.db.run('DELETE FROM faculties')
  }
}
