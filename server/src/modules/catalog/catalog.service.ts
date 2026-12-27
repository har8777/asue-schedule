import type { Database } from '../../core/database/database.ts'
import { badRequest, forbidden, notFound } from '../../core/http/http-error.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import { assertFacultyAccess, hasPermission } from '../auth/auth.guards.ts'
import { PERMISSIONS, USER_ROLES } from '../auth/auth.constants.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { RoomGrantRow, RoomGrantsRepository } from './catalog.repository.ts'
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

/**
 * Լսարանների տրամադրումը կառավարում է գլխավոր ադմինը կամ այն հաշիվը, որին
 * բացվել է «Լսարանների տրամադրում» թույլտվությունը։
 */
const assertCanGrantRooms = (user: AuthUser): void => {
  if (!hasPermission(user, PERMISSIONS.GRANT_ROOMS)) {
    throw badRequest('Լսարանների տրամադրումը բաց չէ Ձեր հաշվի համար')
  }
}

/**
 * Ֆակուլտետի ադմինը տեղեկատուն (լսարան, առարկա, դասախոս) միայն դիտում է.
 * ավելացնել, ջնջել, ներմուծել չի կարող։ Մնացած դերերի կանոնները նույնն են
 * (assertFacultyAccess)։ Դաս պահպանելիս նոր առարկայի և դասախոսի ինքնաշխատ
 * ավելացումը (learnFromParts) այս սահմանափակմանը չի վերաբերում։
 */
const assertCanEditCatalog = (user: AuthUser, facultyId: string): void => {
  if (user.role === USER_ROLES.ADMIN) {
    throw forbidden('Տեղեկատուն փոխելը բաց չէ ֆակուլտետի ադմինի համար։ Դիմեք գլխավոր ադմինիստրատորին։')
  }
  assertFacultyAccess(user, facultyId)
}

/**
 * «Լսարանի ավելացում» թույլտվությունը. դասը լրացնելիս նոր լսարան ավելացնելու
 * համար։ Ֆակուլտետի ադմինը՝ միայն իր ֆակուլտետում։ Ջնջելու իրավունք չի տալիս։
 */
const canAddRoom = (user: AuthUser, facultyId: string): boolean =>
  hasPermission(user, PERMISSIONS.ADD_ROOMS) && (user.role !== USER_ROLES.ADMIN || user.facultyId === facultyId)

/** Բոլոր ֆակուլտետներում ներմուծելը՝ համալսարանական գործողություն է։ */
const assertCanImportEverywhere = (user: AuthUser): void => {
  if (!hasPermission(user, PERMISSIONS.MANAGE_CATALOG)) {
    throw badRequest('Բոլոր ֆակուլտետներում ներմուծելը բաց չէ Ձեր հաշվի համար')
  }
}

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


/**
 * Տրամադրված լսարանի ցուցադրվող անունը՝ **տիրոջ ֆակուլտետի առաջին տառը + թիվը**
 * (օր.՝ Կառավարման 205-ը Հաշվապահականի մոտ երևում է «Կ205»)։
 *
 * Եթե երկու ֆակուլտետի կարճ անունները սկսվում են նույն տառով («Տնտեսագիտություն»
 * և «ՏՏ և տվյալագիտություն»), տառերի քանակը ավտոմատ մեծանում է մինչև անունները
 * տարբերվեն՝ «Տն205» և «ՏՏ205»։
 */
export const grantedRoomNames = (grants: RoomGrantRow[]): Map<string, string> => {
  const owners = [...new Set(grants.map((grant) => grant.ownerFacultyShortName))]
  const prefixOf = new Map<string, string>()
  for (const owner of owners) {
    let length = 1
    while (
      length < owner.length &&
      owners.some((other) => other !== owner && other.slice(0, length) === owner.slice(0, length))
    ) {
      length += 1
    }
    prefixOf.set(owner, owner.slice(0, length))
  }
  return new Map(
    grants.map((grant) => [grant.id, `${prefixOf.get(grant.ownerFacultyShortName) ?? ''}${grant.roomName}`]),
  )
}

export class CatalogService {
  private readonly db: Database
  private readonly catalog: CatalogRepository
  private readonly faculties: FacultiesRepository
  private readonly grants: RoomGrantsRepository

  constructor(
    db: Database,
    catalog: CatalogRepository,
    faculties: FacultiesRepository,
    grants: RoomGrantsRepository,
  ) {
    this.db = db
    this.catalog = catalog
    this.faculties = faculties
    this.grants = grants
  }

  /** Ֆակուլտետին տրամադրված լսարանները՝ արդեն ցուցադրվող անուններով։ */
  private grantedRooms(facultyId: string): CatalogItem[] {
    const grants = this.grants.findForFaculty(facultyId)
    if (grants.length === 0) return []
    const names = grantedRoomNames(grants)
    return grants.map((grant) => ({
      id: grant.roomItemId,
      facultyId: grant.ownerFacultyId,
      type: 'room' as const,
      name: names.get(grant.id) ?? grant.roomName,
      floor: grant.floor,
      createdAt: '',
      isActive: grant.isActive,
      grantedFrom: grant.ownerFacultyShortName,
    }))
  }

  /**
   * Տրամադրված լսարանի ցուցադրվող անունից վերադառնում է **ֆիզիկական** լսարանին՝
   * տիրոջ մասնաշենքը և իրական համարը։ Բախումների ստուգումը դրանով է հասկանում,
   * որ Հաշվապահականի «Կ205»-ը և Կառավարման «205»-ը նույն սենյակն են։
   */
  roomResolver(): (facultyId: string, roomName: string) => { building: string; name: string } | null {
    const all = this.grants.findAll()
    const byFaculty = new Map<string, RoomGrantRow[]>()
    for (const grant of all) {
      byFaculty.set(grant.toFacultyId, [...(byFaculty.get(grant.toFacultyId) ?? []), grant])
    }
    const index = new Map<string, { building: string; name: string }>()
    for (const [facultyId, grants] of byFaculty) {
      const names = grantedRoomNames(grants)
      for (const grant of grants) {
        const shown = names.get(grant.id)
        if (shown) index.set(`${facultyId}|${catalogNameKey(shown)}`, { building: grant.ownerBuilding, name: grant.roomName })
      }
    }
    return (facultyId, roomName) => index.get(`${facultyId}|${catalogNameKey(roomName)}`) ?? null
  }

  /** Տրամադրում է լսարանը ուրիշ ֆակուլտետին (միայն գլխավոր ադմինը)։ */
  grantRoom(user: AuthUser, roomItemId: string, toFacultyId: string): FacultyCatalog {
    assertCanGrantRooms(user)
    const room = this.catalog.findById(roomItemId)
    if (!room || room.type !== 'room') throw notFound('Լսարանը չի գտնվել')
    if (!this.faculties.findById(toFacultyId)) throw notFound('Ֆակուլտետը չի գտնվել')
    if (room.facultyId === toFacultyId) throw badRequest('Լսարանը արդեն այդ ֆակուլտետինն է')
    this.grants.add(roomItemId, toFacultyId)
    return this.getForFaculty(toFacultyId)
  }

  /** Հետ է վերցնում տրամադրումը։ */
  revokeRoom(user: AuthUser, roomItemId: string, toFacultyId: string): FacultyCatalog {
    assertCanGrantRooms(user)
    this.grants.remove(roomItemId, toFacultyId)
    return this.getForFaculty(toFacultyId)
  }

  /** Բոլոր տրամադրումները՝ կառավարման էջի համար։ */
  listGrants(user: AuthUser): { room: string; ownerFacultyId: string; ownerShortName: string; toFacultyId: string; shownAs: string; roomItemId: string }[] {
    assertCanGrantRooms(user)
    const all = this.grants.findAll()
    const byFaculty = new Map<string, RoomGrantRow[]>()
    for (const grant of all) byFaculty.set(grant.toFacultyId, [...(byFaculty.get(grant.toFacultyId) ?? []), grant])
    return all.map((grant) => ({
      roomItemId: grant.roomItemId,
      room: grant.roomName,
      ownerFacultyId: grant.ownerFacultyId,
      ownerShortName: grant.ownerFacultyShortName,
      toFacultyId: grant.toFacultyId,
      shownAs: grantedRoomNames(byFaculty.get(grant.toFacultyId) ?? []).get(grant.id) ?? grant.roomName,
    }))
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
      // Սեփական լսարանները + ուրիշ ֆակուլտետներից տրամադրվածները («Կ205»)
      rooms: [...items.filter((item) => item.type === 'room'), ...this.grantedRooms(facultyId)],
    }
  }

  allLecturerNames(extraNames: string[]): string[] {
    const names = new Set([...this.catalog.findAllByType('lecturer').map((item) => item.name), ...extraNames])
    return [...names].sort((a, b) => a.localeCompare(b, 'hy'))
  }

  add(user: AuthUser, facultyId: string, type: CatalogType, name: string, floor: string): FacultyCatalog {
    if (type !== 'room' || !canAddRoom(user, facultyId)) assertCanEditCatalog(user, facultyId)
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
  /**
   * Տեղեկատուի ներմուծում։
   *
   * `mode: 'replace'`՝ նախ ջնջվում է այդ տեսակի եղած ցուցակը, հետո գրվում նորը։
   * Առանց դրա (`merge`, նախնականը) եղածը մնում է, իսկ կրկնությունները բաց են
   * թողնվում։ `scope: 'all'`՝ նույնը կիրառվում է **բոլոր ֆակուլտետներում**
   * (միայն գլխավոր ադմինը). դասախոսների ցանկը համալսարանական է, ուստի նրանց
   * համար ընդգրկույթը միշտ ընդհանուր է։
   */
  importForFaculty(
    user: AuthUser,
    facultyId: string,
    type: CatalogType,
    rows: CatalogItemImportRow[],
    options: { mode?: 'merge' | 'replace'; scope?: 'faculty' | 'all' } = {},
  ): CatalogImportOutcome {
    assertCanEditCatalog(user, facultyId)
    if (!this.faculties.findById(facultyId)) throw notFound('Ֆակուլտետը չի գտնվել')

    const mode = options.mode ?? 'merge'
    const scope = options.scope ?? 'faculty'
    if (scope === 'all') assertCanImportEverywhere(user)

    // Դասախոսները համալսարանական են՝ գրվում են մեկ անգամ, ընտրված ֆակուլտետում
    const targets =
      scope === 'all' && type !== 'lecturer' ? this.faculties.findAll().map((item) => item.id) : [facultyId]

    const result = this.db.transaction(() => {
      if (mode === 'replace') {
        // Լրիվ փոխարինում. հինը ջնջվում է, որ բազայում կրկնություն չկուտակվի
        const cleared = type === 'lecturer' && scope === 'all' ? this.faculties.findAll().map((f) => f.id) : targets
        // Լսարանի «չի օգտագործվում» նշանը փոխարինումից հետո պահպանվում է
        const hidden = new Set(
          cleared.flatMap((target) =>
            this.catalog
              .findByFaculty(target)
              .filter((item) => item.type === type && !item.isActive)
              .map((item) => `${target}|${catalogNameKey(item.name)}`),
          ),
        )
        for (const target of cleared) this.catalog.deleteByType(target, type)
        const inserted = this.insertRows(targets, type, rows)
        for (const target of hidden.size > 0 ? targets : []) {
          for (const item of this.catalog.findByFaculty(target)) {
            if (item.type === type && hidden.has(`${target}|${catalogNameKey(item.name)}`)) this.catalog.setActive(item.id, false)
          }
        }
        return inserted
      }
      return this.insertRows(targets, type, rows)
    })

    return { ...result, catalog: this.getForFaculty(facultyId) }
  }

  /** Գրում է տողերը նշված ֆակուլտետներում և հաշվում ավելացածն ու բաց թողնվածը։ */
  private insertRows(
    targets: string[],
    type: CatalogType,
    rows: CatalogItemImportRow[],
  ): { added: number; skipped: number } {
    let added = 0
    let skipped = 0
    for (const facultyId of targets) {
      const result = this.insertRowsInto(facultyId, type, rows)
      added += result.added
      skipped += result.skipped
    }
    return { added, skipped }
  }

  private insertRowsInto(
    facultyId: string,
    type: CatalogType,
    rows: CatalogItemImportRow[],
  ): { added: number; skipped: number } {
    const result = (() => {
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
    })()
    return result
  }

  /** Լսարանի նշանը. չնշվածը դաս լրացնելիս և «Ազատ լսարաններ»-ում չի երևում, բայց չի ջնջվում։ */
  setRoomActive(user: AuthUser, itemId: string, isActive: boolean): FacultyCatalog {
    const item = this.catalog.findById(itemId)
    if (!item || item.type !== 'room') throw notFound('Լսարանը չի գտնվել')
    assertCanEditCatalog(user, item.facultyId)
    this.catalog.setActive(itemId, isActive)
    return this.getForFaculty(item.facultyId)
  }

  /** «Նշել բոլորը». փոխվում են միայն բացահայտ ուղարկված լսարանները՝ մեկ գործողությամբ։ */
  setRoomsActive(user: AuthUser, itemIds: string[], isActive: boolean, viewFacultyId: string): FacultyCatalog {
    const items = itemIds.map((id) => this.catalog.findById(id)).filter((item): item is CatalogItem => item !== null)
    if (items.length === 0) throw notFound('Լսարաններ չգտնվեցին')
    if (items.some((item) => item.type !== 'room')) throw badRequest('Նշան կարելի է դնել միայն լսարաններին')
    for (const facultyId of new Set([viewFacultyId, ...items.map((item) => item.facultyId)])) {
      assertCanEditCatalog(user, facultyId)
    }
    return this.db.transaction(() => {
      items.forEach((item) => this.catalog.setActive(item.id, isActive))
      return this.getForFaculty(viewFacultyId)
    })
  }

  remove(user: AuthUser, itemId: string): void {
    const item = this.catalog.findById(itemId)
    if (!item) throw notFound('Տարրը չի գտնվել')
    assertCanEditCatalog(user, item.facultyId)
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
      assertCanEditCatalog(user, facultyId)
    }

    const facultyId = viewFacultyId ?? items[0].facultyId
    assertCanEditCatalog(user, facultyId)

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
