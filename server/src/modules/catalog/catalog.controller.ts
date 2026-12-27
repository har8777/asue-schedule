import { badRequest } from '../../core/http/http-error.ts'
import { Router } from '../../core/http/router.ts'
import {
  asRecord,
  optionalBoolean,
  optionalString,
  requireArray,
  requireOneOf,
  requireString,
} from '../../core/validation/validators.ts'
import { PERMISSIONS } from '../auth/auth.constants.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { LessonsRepository } from '../lessons/lessons.repository.ts'
import type { CatalogService } from './catalog.service.ts'
import { CATALOG_TYPES, type CatalogImportRow, type CatalogItemImportRow } from './catalog.types.ts'

const MAX_IMPORT_ROWS = 5000
/** Մեկ խմբային ջնջման առավելագույն տարրերը։ */
const MAX_BULK_DELETE = 2000
/** Ֆակուլտետի տեղեկատուի մեկ ներմուծման առավելագույն տողերը։ */
const MAX_FACULTY_IMPORT_ROWS = 2000

export const createCatalogController = (
  catalogService: CatalogService,
  lessons: LessonsRepository,
  guards: AuthGuards,
): Router =>
  new Router()
    // Տեղեկատուն (առարկաներ, դասախոսներ, լսարաններ) փակ է. բաց լինելով՝ այն
    // ցանկացած անանուն այցելուի տալիս էր ամբողջ ֆակուլտետի ցանկը
    .get('/faculties/:facultyId/catalog', guards.authenticate, (ctx) =>
      catalogService.getVisible(requireUser(ctx), ctx.params.facultyId),
    )
    // Դասախոսների անունները՝ «Դասախոսի դասացուցակ» էջի համար։ Էջը փակ է,
    // ուստի ցանկն էլ ենք տալիս միայն մուտք գործած օգտատիրոջը։
    .get('/catalog/lecturers', guards.authenticate, () => {
      const fromLessons = lessons.findAll().flatMap((lesson) => lesson.parts.flatMap((part) => part.lecturers))
      return catalogService.allLecturerNames(fromLessons)
    })
    // Լսարանի տրամադրումը ուրիշ ֆակուլտետին՝ միայն գլխավոր ադմինը
    .get('/catalog/room-grants', guards.authenticate, (ctx) => catalogService.listGrants(requireUser(ctx)))
    .post('/catalog/room-grants', guards.authenticate, (ctx) => {
      const body = asRecord(ctx.body)
      return catalogService.grantRoom(
        requireUser(ctx),
        requireString(body.roomItemId, 'Լսարան', { max: 60 }),
        requireString(body.toFacultyId, 'Ֆակուլտետ', { max: 60 }),
      )
    })
    .post('/catalog/room-grants/delete', guards.authenticate, (ctx) => {
      const body = asRecord(ctx.body)
      return catalogService.revokeRoom(
        requireUser(ctx),
        requireString(body.roomItemId, 'Լսարան', { max: 60 }),
        requireString(body.toFacultyId, 'Ֆակուլտետ', { max: 60 }),
      )
    })
    .post('/faculties/:facultyId/catalog', guards.authenticate, (ctx) => {
      const body = asRecord(ctx.body)
      return catalogService.add(
        requireUser(ctx),
        ctx.params.facultyId,
        requireOneOf(body.type, CATALOG_TYPES, 'Տեսակ'),
        requireString(body.name, 'Անվանում', { max: 200 }),
        optionalString(body.floor, 'Հարկ', 60) ?? '',
      )
    })
    // Ֆակուլտետի սեփական տեղեկատուի ներմուծումը՝ ֆակուլտետի ադմինը միայն իր
    // ֆակուլտետի համար (ստուգվում է assertFacultyAccess-ով), գլխավոր ադմինը՝ ցանկացածի։
    .post('/faculties/:facultyId/catalog/import', guards.authenticate, (ctx) => {
      const body = asRecord(ctx.body)
      const rows = requireArray(body.rows, 'Տողեր', { min: 1, max: MAX_FACULTY_IMPORT_ROWS }).map(
        (raw): CatalogItemImportRow => {
          const row = asRecord(raw, 'Տողը')
          return {
            // Դատարկ անունը մերժելու փոխարեն բաց կթողնվի service-ում
            name: optionalString(row.name, 'Անվանում', 200) ?? '',
            floor: optionalString(row.floor, 'Հարկ', 60),
          }
        },
      )
      return catalogService.importForFaculty(
        requireUser(ctx),
        ctx.params.facultyId,
        requireOneOf(body.type, CATALOG_TYPES, 'Տեսակ'),
        rows,
        {
          mode: body.mode === 'replace' ? 'replace' : 'merge',
          scope: body.scope === 'all' ? 'all' : 'faculty',
        },
      )
    })
    // Լսարանի նշանը՝ օգտագործվո՞ւմ է դասերի համար
    .patch('/catalog/:itemId', guards.authenticate, (ctx) => {
      const isActive = optionalBoolean(asRecord(ctx.body).isActive, 'Նշան')
      if (isActive === undefined) throw badRequest('Լրացրեք «Նշան» դաշտը')
      return catalogService.setRoomActive(requireUser(ctx), ctx.params.itemId, isActive)
    })
    .post('/catalog/rooms/active', guards.authenticate, (ctx) => {
      const body = asRecord(ctx.body)
      const itemIds = requireArray(body.itemIds, 'Լսարաններ', { min: 1, max: MAX_BULK_DELETE }).map((id) =>
        requireString(id, 'Լսարանի ID', { max: 60 }),
      )
      const isActive = optionalBoolean(body.isActive, 'Նշան')
      if (isActive === undefined) throw badRequest('Լրացրեք «Նշան» դաշտը')
      const facultyId = requireString(body.facultyId, 'Ֆակուլտետ', { max: 60 })
      return catalogService.setRoomsActive(requireUser(ctx), itemIds, isActive, facultyId)
    })
    .delete('/catalog/:itemId', guards.authenticate, (ctx) => {
      catalogService.remove(requireUser(ctx), ctx.params.itemId)
    })
    // Խմբային ջնջում՝ միայն բացահայտ նշված id-ները (տե՛ս CatalogService.removeMany)
    .post('/catalog/delete', guards.authenticate, (ctx) => {
      const body = asRecord(ctx.body)
      const itemIds = requireArray(body.itemIds, 'Տարրեր', { min: 1, max: MAX_BULK_DELETE }).map((id) =>
        requireString(id, 'Տարրի ID', { max: 60 }),
      )
      // Դիտվող ֆակուլտետը՝ պատասխանում ճիշտ տեղեկատուն վերադարձնելու համար
      return catalogService.removeMany(requireUser(ctx), itemIds, optionalString(body.facultyId, 'Ֆակուլտետ', 60))
    })
    .post('/catalog/import', guards.authenticate, guards.requirePermission(PERMISSIONS.MANAGE_CATALOG), (ctx) => {
      const rows = requireArray(asRecord(ctx.body).rows, 'Տողեր', { min: 1, max: MAX_IMPORT_ROWS }).map(
        (raw): CatalogImportRow => {
          const row = asRecord(raw, 'Տողը')
          return {
            facultyName: requireString(row.facultyName, 'Ֆակուլտետ'),
            type: requireOneOf(row.type, CATALOG_TYPES, 'Տեսակ'),
            name: requireString(row.name, 'Անվանում'),
            floor: optionalString(row.floor, 'Հարկ', 60),
          }
        },
      )
      return catalogService.importRows(rows)
    })
