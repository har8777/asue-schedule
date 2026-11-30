import type { Database } from '../../core/database/database.ts'
import { badRequest, notFound } from '../../core/http/http-error.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import { assertFacultyAccess } from '../auth/auth.guards.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { LessonPart } from '../lessons/lessons.types.ts'
import type { CatalogRepository } from './catalog.repository.ts'
import type {
  CatalogImportOutcome,
  CatalogImportRow,
  CatalogItem,
  CatalogItemImportRow,
  CatalogType,
  FacultyCatalog,
} from './catalog.types.ts'

/** Լսարանի համարից գուշակում է հարկը (օր.՝ «305» → «3-րդ հարկ»)։ */
export const guessFloor = (room: string): string => {
  const match = room.trim().match(/^(\d)\d{2}/)
  if (!match) return 'Այլ'
  const floor = Number(match[1])
  return `${floor === 1 ? '1-ին' : `${floor}-րդ`} հարկ`
}

/**
 * Անունների համեմատման բանալին. ֆայլում և բազայում եղած կրկնությունները
 * հայտնաբերվում են առանց մեծատառ/փոքրատառի և ավելորդ բացատների տարբերության։
 */
export const catalogNameKey = (name: string): string =>
  name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hy')

export class CatalogService {
  private readonly db: Database
  private readonly catalog: CatalogRepository
  private readonly faculties: FacultiesRepository

  constructor(db: Database, catalog: CatalogRepository, faculties: FacultiesRepository) {
    this.db = db
    this.catalog = catalog
    this.faculties = faculties
  }

  /**
   * Տեղեկատուն տեսնում է միայն այն ադմինը, ում ֆակուլտետինն է (գլխավոր ադմինը՝ բոլորը)։
   * Հանրային դասացուցակին պետք չէ ամբողջ տեղեկատուն, ուստի այն փակ է։
   */
  getVisible(user: AuthUser, facultyId: string): FacultyCatalog {
    assertFacultyAccess(user, facultyId)
    return this.getForFaculty(facultyId)
  }

  /**
   * **Դասախոսները համալսարանական են**, ոչ թե ֆակուլտետի։ Նույն դասախոսը կարդում է
   * մի քանի ֆակուլտետում, իսկ ակադեմիական կազմի ցուցակը ներմուծվում է մեկ անգամ,
   * ուստի ցանկը ցուցադրվում է բոլոր ֆակուլտետներում՝ անունով միավորված։
   * Տարրը պահվում է այն ֆակուլտետում, որտեղից ավելացվել է (ջնջելու իրավունքի համար)։
   */
  private sharedLecturers(): CatalogItem[] {
    const byKey = new Map<string, CatalogItem>()
    for (const item of this.catalog.findAllByType('lecturer')) {
      const key = catalogNameKey(item.name)
      if (!byKey.has(key)) byKey.set(key, item)
    }
    return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'hy'))
  }

  /** Բոլոր ֆակուլտետների դասախոսների անունների բանալիները՝ կրկնություն թույլ չտալու համար։ */
  private lecturerKeys(): Set<string> {
    return new Set(this.catalog.findAllByType('lecturer').map((item) => catalogNameKey(item.name)))
  }

  getForFaculty(facultyId: string): FacultyCatalog {
    if (!this.faculties.findById(facultyId)) throw notFound('Ֆակուլտետը չի գտնվել')
    const items = this.catalog.findByFaculty(facultyId)
    return {
      subjects: items.filter((item) => item.type === 'subject'),
      // Առարկաներն ու լսարանները ֆակուլտետինն են, դասախոսները՝ ընդհանուր
      lecturers: this.sharedLecturers(),
      rooms: items.filter((item) => item.type === 'room'),
    }
  }

  allLecturerNames(extraNames: string[]): string[] {
    const names = new Set([...this.catalog.findAllByType('lecturer').map((item) => item.name), ...extraNames])
    return [...names].sort((a, b) => a.localeCompare(b, 'hy'))
  }

  add(user: AuthUser, facultyId: string, type: CatalogType, name: string, floor: string): FacultyCatalog {
    assertFacultyAccess(user, facultyId)
    if (!this.faculties.findById(facultyId)) throw notFound('Ֆակուլտետը չի գտնվել')
    // Արդեն ուրիշ ֆակուլտետում եղած դասախոսը կրկնօրինակ չի ստեղծում՝ ցանկն ընդհանուր է
    const isKnownLecturer = type === 'lecturer' && this.lecturerKeys().has(catalogNameKey(name))
    if (!isKnownLecturer) {
      this.catalog.insertIfMissing(facultyId, type, name, type === 'room' ? floor || guessFloor(name) : '')
    }
    return this.getForFaculty(facultyId)
  }

  /**
   * Ֆակուլտետի տեղեկատուի խմբային ներմուծում Excel-ից։ Ֆակուլտետի ադմինը կարող է
   * լրացնել միայն իր ֆակուլտետը, գլխավոր ադմինը՝ ցանկացածը։
   *
   * Անունները մաքրվում են, դատարկ տողերը բաց են թողնվում, իսկ կրկնությունները
   * (և՛ մուտքային ցուցակում, և՛ արդեն բազայում) չեն ավելացվում։ Բոլոր ներդրումները
   * կատարվում են մեկ գործարքով, որպեսզի կիսատ ներմուծում չմնա։
   */
  importForFaculty(
    user: AuthUser,
    facultyId: string,
    type: CatalogType,
    rows: CatalogItemImportRow[],
  ): CatalogImportOutcome {
    assertFacultyAccess(user, facultyId)
    if (!this.faculties.findById(facultyId)) throw notFound('Ֆակուլտետը չի գտնվել')

    const result = this.db.transaction(() => {
      // Դասախոսների ցանկն ընդհանուր է, ուստի կրկնությունը ստուգվում է բոլոր ֆակուլտետներում
      const existing =
        type === 'lecturer'
          ? this.lecturerKeys()
          : new Set(
              this.catalog
                .findByFaculty(facultyId)
                .filter((item) => item.type === type)
                .map((item) => catalogNameKey(item.name)),
            )
      const seen = new Set<string>()
      let added = 0
      let skipped = 0

      for (const row of rows) {
        const name = row.name.trim().replace(/\s+/g, ' ')
        if (!name) {
          skipped++
          continue
        }
        if (name.length > 200) throw badRequest('«Անվանում» դաշտը չի կարող գերազանցել 200 նիշը')

        const key = catalogNameKey(name)
        if (seen.has(key) || existing.has(key)) {
          skipped++
          continue
        }

        // insertIfMissing-ը նաև պաշտպանում է նույն գործարքի ընթացքում եղած բախումներից
        const isAdded = this.catalog.insertIfMissing(
          facultyId,
          type,
          name,
          type === 'room' ? row.floor?.trim() || guessFloor(name) : '',
        )
        if (isAdded) added++
        else skipped++
        seen.add(key)
      }

      return { added, skipped }
    })

    return { ...result, catalog: this.getForFaculty(facultyId) }
  }

  remove(user: AuthUser, itemId: string): void {
    const item = this.catalog.findById(itemId)
    if (!item) throw notFound('Տարրը չի գտնվել')
    assertFacultyAccess(user, item.facultyId)
    this.catalog.delete(itemId)
  }

  /**
   * Խմբային ջնջում։ Ջնջվում են **միայն** բացահայտ նշված id-ները, ոչ թե «ֆակուլտետի
   * բոլոր տարրերը» — այսպես սերվերը երբեք չի ջնջում ավելին, քան օգտատերը տեսել է ցուցակում։
   *
   * Բոլոր տարրերը պետք է նույն ֆակուլտետից լինեն. խառը ցուցակը մերժվում է, որպեսզի
   * մեկ ֆակուլտետի իրավունքով մյուսինը չջնջվի։ Արդեն բացակայող id-ները լուռ անտեսվում են։
   */
  removeMany(user: AuthUser, itemIds: string[], viewFacultyId?: string): { removed: number; catalog: FacultyCatalog } {
    const items = itemIds.map((id) => this.catalog.findById(id)).filter((item): item is CatalogItem => item !== null)
    if (items.length === 0) throw notFound('Ջնջելու տարրեր չգտնվեցին')

    // Իրավունքը ստուգվում է **ամեն տարրի** ֆակուլտետով. դասախոսների ընդհանուր
    // ցանկում տարրերը կարող են տարբեր ֆակուլտետներից լինել
    for (const facultyId of new Set(items.map((item) => item.facultyId))) {
      assertFacultyAccess(user, facultyId)
    }

    const facultyId = viewFacultyId ?? items[0].facultyId
    assertFacultyAccess(user, facultyId)

    return this.db.transaction(() => {
      items.forEach((item) => this.catalog.delete(item.id))
      return { removed: items.length, catalog: this.getForFaculty(facultyId) }
    })
  }

  /**
   * Դաս պահպանելիս նոր առարկաներն ու դասախոսները ավտոմատ ավելանում են տեղեկատուին։
   * Լսարանները՝ ոչ. ձեռքով նշված լսարանը ժամանակավոր է և պահվում է միայն տվյալ դասում։
   * Լսարանների ցուցակը կառավարվում է միայն «Տեղեկատու» էջից։
   */
  learnFromParts(facultyId: string, parts: LessonPart[]): void {
    const known = this.lecturerKeys()
    for (const part of parts) {
      if (part.subject) this.catalog.insertIfMissing(facultyId, 'subject', part.subject)
      part.lecturers.forEach((name) => {
        // Ուրիշ ֆակուլտետում արդեն եղած դասախոսը կրկին չի ավելացվում
        const key = catalogNameKey(name)
        if (known.has(key)) return
        this.catalog.insertIfMissing(facultyId, 'lecturer', name)
        known.add(key)
      })
    }
  }

  importRows(rows: CatalogImportRow[]): { added: number; skipped: number } {
    const facultyByName = new Map(this.faculties.findAll().map((faculty) => [faculty.name, faculty.id]))
    let added = 0
    let skipped = 0
    for (const row of rows) {
      const facultyId = facultyByName.get(row.facultyName)
      const isAdded =
        facultyId !== undefined &&
        this.catalog.insertIfMissing(facultyId, row.type, row.name, row.type === 'room' ? row.floor || guessFloor(row.name) : '')
      if (isAdded) added++
      else skipped++
    }
    return { added, skipped }
  }

  exportAll(): CatalogItem[] {
    return this.catalog.findAll()
  }
}
