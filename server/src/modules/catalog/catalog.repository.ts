import type { Database } from '../../core/database/database.ts'
import { createId, nowIso } from '../../core/utils/id.ts'
import type { CatalogItem, CatalogType } from './catalog.types.ts'

interface CatalogRow {
  id: string
  faculty_id: string
  type: CatalogType
  name: string
  floor: string
  created_at: string
  is_active: number
}

const toItem = (row: CatalogRow): CatalogItem => ({
  id: row.id,
  facultyId: row.faculty_id,
  type: row.type,
  name: row.name,
  floor: row.floor,
  createdAt: row.created_at,
  isActive: row.is_active !== 0,
})

/**
 * Դասավորություն՝ **թվերը թվերի պես**։ Լսարանների անունները թվեր են («1», «3»,
 * «105»), իսկ սովորական տառային համեմատությամբ «105»-ը գալիս է «3»-ից առաջ։
 */
const byTypeThenName = (a: CatalogItem, b: CatalogItem): number =>
  a.type.localeCompare(b.type) ||
  a.floor.localeCompare(b.floor, 'hy') ||
  a.name.localeCompare(b.name, 'hy', { numeric: true })

export class CatalogRepository {
  private readonly db: Database

  constructor(db: Database) {
    this.db = db
  }

  findByFaculty(facultyId: string): CatalogItem[] {
    return this.db
      .all<CatalogRow>('SELECT * FROM catalog_items WHERE faculty_id = ? ORDER BY type, floor, name', facultyId)
      .map(toItem)
      .sort(byTypeThenName)
  }

  findAll(): CatalogItem[] {
    return this.db.all<CatalogRow>('SELECT * FROM catalog_items ORDER BY faculty_id, type, name').map(toItem)
  }

  findAllByType(type: CatalogType): CatalogItem[] {
    return this.db.all<CatalogRow>('SELECT * FROM catalog_items WHERE type = ? ORDER BY name', type).map(toItem)
  }

  /** Ջնջում է ֆակուլտետի տվյալ տեսակի բոլոր տարրերը (ներմուծման «փոխարինել» ռեժիմ)։ */
  deleteByType(facultyId: string, type: CatalogType): void {
    this.db.run('DELETE FROM catalog_items WHERE faculty_id = ? AND type = ?', facultyId, type)
  }

  findById(id: string): CatalogItem | null {
    const row = this.db.get<CatalogRow>('SELECT * FROM catalog_items WHERE id = ?', id)
    return row ? toItem(row) : null
  }

  /** Ավելացնում է, եթե նույն անունով տարր չկա։ Վերադարձնում է true, եթե ավելացվեց։ */
  insertIfMissing(facultyId: string, type: CatalogType, name: string, floor = ''): boolean {
    return (
      this.db.run(
        `INSERT INTO catalog_items (id, faculty_id, type, name, floor, created_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (faculty_id, type, name) DO NOTHING`,
        createId(),
        facultyId,
        type,
        name,
        floor,
        nowIso(),
      ) > 0
    )
  }

  insertRaw(item: CatalogItem): void {
    this.db.run(
      'INSERT OR IGNORE INTO catalog_items (id, faculty_id, type, name, floor, created_at, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)',
      item.id,
      item.facultyId,
      item.type,
      item.name,
      item.floor,
      item.createdAt,
      item.isActive ? 1 : 0,
    )
  }

  setActive(id: string, isActive: boolean): void {
    this.db.run('UPDATE catalog_items SET is_active = ? WHERE id = ?', isActive ? 1 : 0, id)
  }

  delete(id: string): void {
    this.db.run('DELETE FROM catalog_items WHERE id = ?', id)
  }

  deleteAll(): void {
    this.db.run('DELETE FROM catalog_items')
  }
}

/** Տրամադրված լսարան՝ տիրոջ ֆակուլտետից ստացողին։ */
export interface RoomGrantRow {
  id: string
  roomItemId: string
  toFacultyId: string
  /** Տիրոջ ֆակուլտետը և լսարանի իրական անունը (միացված հարցումից)։ */
  ownerFacultyId: string
  ownerFacultyShortName: string
  ownerBuilding: string
  roomName: string
  floor: string
  isActive: boolean
}

const toGrant = (row: {
  id: string
  room_item_id: string
  to_faculty_id: string
  owner_faculty_id: string
  owner_short_name: string
  owner_building: string
  room_name: string
  floor: string
  is_active: number
}): RoomGrantRow => ({
  id: row.id,
  roomItemId: row.room_item_id,
  toFacultyId: row.to_faculty_id,
  ownerFacultyId: row.owner_faculty_id,
  ownerFacultyShortName: row.owner_short_name,
  ownerBuilding: row.owner_building,
  roomName: row.room_name,
  floor: row.floor,
  isActive: row.is_active !== 0,
})

const GRANT_SELECT = `
  SELECT g.id, g.room_item_id, g.to_faculty_id,
         c.faculty_id AS owner_faculty_id, c.name AS room_name, c.floor, c.is_active,
         f.short_name AS owner_short_name, f.building AS owner_building
  FROM room_grants g
  JOIN catalog_items c ON c.id = g.room_item_id AND c.type = 'room'
  JOIN faculties f ON f.id = c.faculty_id
`

export class RoomGrantsRepository {
  private readonly db: Database

  constructor(db: Database) {
    this.db = db
  }

  findAll(): RoomGrantRow[] {
    return this.db.all<Parameters<typeof toGrant>[0]>(`${GRANT_SELECT} ORDER BY f.short_name, c.name`).map(toGrant)
  }

  findForFaculty(toFacultyId: string): RoomGrantRow[] {
    return this.db
      .all<Parameters<typeof toGrant>[0]>(`${GRANT_SELECT} WHERE g.to_faculty_id = ? ORDER BY f.short_name, c.name`, toFacultyId)
      .map(toGrant)
  }

  add(roomItemId: string, toFacultyId: string): void {
    this.db.run(
      'INSERT OR IGNORE INTO room_grants (id, room_item_id, to_faculty_id, created_at) VALUES (?, ?, ?, ?)',
      createId(),
      roomItemId,
      toFacultyId,
      nowIso(),
    )
  }

  remove(roomItemId: string, toFacultyId: string): void {
    this.db.run('DELETE FROM room_grants WHERE room_item_id = ? AND to_faculty_id = ?', roomItemId, toFacultyId)
  }

  /** Աղյուսակի տողերը ինչպես կան՝ պահուստի համար (առանց լսարանի և ֆակուլտետի տվյալների միացման)։ */
  findAllRaw(): RoomGrantRecord[] {
    return this.db
      .all<{ id: string; room_item_id: string; to_faculty_id: string; created_at: string }>(
        'SELECT id, room_item_id, to_faculty_id, created_at FROM room_grants ORDER BY created_at, id',
      )
      .map((row) => ({ id: row.id, roomItemId: row.room_item_id, toFacultyId: row.to_faculty_id, createdAt: row.created_at }))
  }

  /** Պահուստից վերականգնում՝ նույն id-ով և ամսաթվով։ */
  insertRaw(grant: RoomGrantRecord): void {
    this.db.run(
      'INSERT INTO room_grants (id, room_item_id, to_faculty_id, created_at) VALUES (?, ?, ?, ?)',
      grant.id,
      grant.roomItemId,
      grant.toFacultyId,
      grant.createdAt,
    )
  }
}

/** Լսարանի տրամադրման գրառումը՝ ինչպես պահվում է բազայում և պահուստային ֆայլում։ */
export interface RoomGrantRecord {
  id: string
  roomItemId: string
  toFacultyId: string
  createdAt: string
}
