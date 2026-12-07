import { badRequest } from '../../core/http/http-error.ts'
import { HttpResult } from '../../core/http/request-context.ts'
import { Router } from '../../core/http/router.ts'
import {
  asRecord,
  optionalBoolean,
  optionalString,
  requireArray,
  requireOneOf,
  requireString,
} from '../../core/validation/validators.ts'
import { PERMISSIONS, PERMISSION_VALUES, USER_ROLE_VALUES, type Permission } from '../auth/auth.constants.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { UsersService } from './users.service.ts'

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,40}$/

const readUsername = (value: unknown): string => {
  const username = requireString(value, 'Մուտքանուն', { min: 3, max: 40 })
  if (!USERNAME_PATTERN.test(username)) {
    throw badRequest('Մուտքանունը կարող է պարունակել միայն լատինատառեր, թվեր և . _ - նշաններ')
  }
  return username
}

/** Թույլտվությունների ցուցակը. անճանաչելի արժեքները մերժվում են։ */
const readPermissions = (value: unknown): Permission[] | undefined => {
  if (value === undefined) return undefined
  const items = requireArray(value, 'Թույլտվությունները', { max: PERMISSION_VALUES.length })
  return items.map((item) => requireOneOf(item, PERMISSION_VALUES, 'Թույլտվություն'))
}

const readFacultyId = (value: unknown): string | null | undefined => {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  return requireString(value, 'Ֆակուլտետ', { max: 100 })
}

/** Օգտատերերի կառավարում՝ միայն գլխավոր ադմինիստրատորի համար։ */
export const createUsersController = (usersService: UsersService, guards: AuthGuards): Router => {
  // Օգտատերերի բաժինը բացվում է նաև այն հաշվի համար, որին գլխավոր ադմինը
  // տվել է «Օգտատերեր և գաղտնաբառեր» թույլտվությունը։
  const canManageUsers = [guards.authenticate, guards.requirePermission(PERMISSIONS.MANAGE_USERS)]

  return new Router('/users')
    .get('/', ...canManageUsers, () => usersService.list())
    .post('/', ...canManageUsers, async (ctx) => {
      const body = asRecord(ctx.body)
      const user = await usersService.create({
        username: readUsername(body.username),
        displayName: requireString(body.displayName, 'Անուն, ազգանուն', { max: 100 }),
        position: optionalString(body.position, 'Պաշտոն', 100) ?? '',
        password: requireString(body.password, 'Գաղտնաբառ', { max: 200 }),
        role: requireOneOf(body.role, USER_ROLE_VALUES, 'Դեր'),
        facultyId: readFacultyId(body.facultyId) ?? null,
        permissions: readPermissions(body.permissions) ?? [],
      }, requireUser(ctx))
      return HttpResult.created(user)
    })
    .patch('/:id', ...canManageUsers, (ctx) => {
      const body = asRecord(ctx.body)
      return usersService.update(
        ctx.params.id,
        {
          displayName: optionalString(body.displayName, 'Անուն, ազգանուն', 100),
          position: optionalString(body.position, 'Պաշտոն', 100),
          password: optionalString(body.password, 'Գաղտնաբառ') || undefined,
          role: body.role === undefined ? undefined : requireOneOf(body.role, USER_ROLE_VALUES, 'Դեր'),
          permissions: readPermissions(body.permissions),
          facultyId: readFacultyId(body.facultyId),
          isActive: optionalBoolean(body.isActive, 'Ակտիվ'),
        },
        requireUser(ctx),
      )
    })
    .delete('/:id', ...canManageUsers, (ctx) => {
      usersService.remove(ctx.params.id, requireUser(ctx))
    })
}
