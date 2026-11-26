import { Router } from '../../core/http/router.ts'
import {
  asRecord,
  optionalString,
  requireArray,
  requireOneOf,
  requireString,
} from '../../core/validation/validators.ts'
import { USER_ROLES } from '../auth/auth.constants.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { LessonsRepository } from '../lessons/lessons.repository.ts'
import type { CatalogService } from './catalog.service.ts'
import { CATALOG_TYPES, type CatalogImportRow } from './catalog.types.ts'

const MAX_IMPORT_ROWS = 5000
/** Մեկ խմբային ջնջման առավելագույն տարրերը։ */
const MAX_BULK_DELETE = 2000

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
    // Միայն դասախոսների անունները՝ հանրային «Դասախոսի դասացուցակ» էջի համար
    // (այդ անուններն արդեն երևում են հրապարակված դասացուցակում)
    .get('/catalog/lecturers', () => {
      const fromLessons = lessons.findAll().flatMap((lesson) => lesson.parts.flatMap((part) => part.lecturers))
      return catalogService.allLecturerNames(fromLessons)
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
    .delete('/catalog/:itemId', guards.authenticate, (ctx) => {
      catalogService.remove(requireUser(ctx), ctx.params.itemId)
    })
    // Խմբային ջնջում՝ միայն բացահայտ նշված id-ները (տե՛ս CatalogService.removeMany)
    .post('/catalog/delete', guards.authenticate, (ctx) => {
      const itemIds = requireArray(asRecord(ctx.body).itemIds, 'Տարրեր', { min: 1, max: MAX_BULK_DELETE }).map((id) =>
        requireString(id, 'Տարրի ID', { max: 60 }),
      )
      return catalogService.removeMany(requireUser(ctx), itemIds)
    })
    .post('/catalog/import', guards.authenticate, guards.requireRoles(USER_ROLES.SUPER_ADMIN), (ctx) => {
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
