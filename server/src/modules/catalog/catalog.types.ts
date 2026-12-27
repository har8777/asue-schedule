export const CATALOG_TYPES = ['subject', 'lecturer', 'room'] as const
export type CatalogType = (typeof CATALOG_TYPES)[number]

/** Ֆակուլտետի տեղեկատու՝ առարկաներ, դասախոսներ և լսարաններ։ */
export interface CatalogItem {
  id: string
  facultyId: string
  type: CatalogType
  name: string
  /** Միայն լսարանների համար՝ հարկը (օր.՝ «1-ին հարկ»)։ */
  floor: string
  createdAt: string
  /**
   * Օգտագործվու՞մ է դասերի համար (միայն լսարաններ)։ Չնշված լսարանը մնում է
   * տեղեկատուում, բայց դաս լրացնելիս և «Ազատ լսարաններ»-ում չի երևում։
   */
  isActive: boolean
  /**
   * Լրացված է միայն **տրամադրված** լսարանների մոտ՝ տիրոջ ֆակուլտետի կարճ անունը։
   * Այդ դեպքում `name`-ը արդեն տառով է («Կ205»), իսկ տերը այլ ֆակուլտետ է։
   */
  grantedFrom?: string
}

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

/** Ֆակուլտետի տեղեկատուի խմբային ներմուծման մեկ տող (առանց ֆակուլտետի՝ այն վերցվում է URL-ից)։ */
export interface CatalogItemImportRow {
  name: string
  floor?: string
}

/** Խմբային ներմուծման արձագանքը՝ քանի տող ավելացավ, քանիսը բաց թողնվեց և թարմ տեղեկատուն։ */
export interface CatalogImportOutcome {
  added: number
  skipped: number
  catalog: FacultyCatalog
}
