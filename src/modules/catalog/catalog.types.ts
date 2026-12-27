export type CatalogType = 'subject' | 'lecturer' | 'room'

export const CATALOG_TYPE_LABELS: Record<CatalogType, string> = {
  subject: 'Առարկաներ',
  lecturer: 'Դասախոսներ',
  room: 'Լսարաններ',
}

export const CATALOG_TYPE_SINGULAR: Record<CatalogType, string> = {
  subject: 'Առարկա',
  lecturer: 'Դասախոս',
  room: 'Լսարան',
}

export interface CatalogItem {
  id: string
  facultyId: string
  type: CatalogType
  name: string
  floor: string
  createdAt: string
  /** Օգտագործվու՞մ է դասերի համար (միայն լսարաններ)։ Չնշվածը դաս լրացնելիս չի առաջարկվում։ */
  isActive?: boolean
  /** Տրամադրված լսարանի տիրոջ ֆակուլտետի կարճ անունը (անունն արդեն տառով է՝ «Կ205»)։ */
  grantedFrom?: string
}

/** Եթե սերվերը դեռ հին է և նշանը չի ուղարկում, լսարանը համարվում է նշված։ */
export const isRoomActive = (item: CatalogItem): boolean => item.isActive !== false

export interface FacultyCatalog {
  subjects: CatalogItem[]
  lecturers: CatalogItem[]
  rooms: CatalogItem[]
}

export interface CatalogImportRow {
  facultyName: string
  type: CatalogType
  name: string
  floor?: string
}

/** Ֆակուլտետի տեղեկատուի խմբային ներմուծման մեկ տող։ */
export interface CatalogImportItemRow {
  name: string
  floor?: string
}

/** Խմբային ներմուծման արդյունքը՝ քանի տող ավելացավ, քանիսը բաց թողնվեց։ */
export interface CatalogImportOutcome {
  added: number
  skipped: number
  catalog: FacultyCatalog
}

export const EMPTY_CATALOG: FacultyCatalog = { subjects: [], lecturers: [], rooms: [] }
