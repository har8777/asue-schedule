import { Router } from '../../core/http/router.ts'
import { USER_ROLES } from '../auth/auth.constants.ts'
import { isSuperAdmin, requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { ChangeLogRepository } from './change-log.repository.ts'

const DEFAULT_LIMIT = 100
const MAX_LIMIT = 500

/** Ադմինը տեսնում է միայն իր ֆակուլտետի փոփոխությունները, գլխավոր ադմինը՝ բոլորը։ */
export const createChangeLogController = (changeLog: ChangeLogRepository, guards: AuthGuards): Router =>
  new Router('/change-log')
    .get('/', guards.authenticate, (ctx) => {
      const user = requireUser(ctx)
      // Բացասական կամ կոտորակային արժեքը SQLite-ում «սահման չկա» է նշանակում,
      // ուստի limit-ը սեղմում ենք 1..MAX_LIMIT միջակայքում
      const requested = Math.trunc(Number(ctx.query.get('limit'))) || DEFAULT_LIMIT
      const limit = Math.max(1, Math.min(requested, MAX_LIMIT))
      if (!isSuperAdmin(user)) {
        return user.facultyId ? changeLog.findRecent(limit, user.facultyId) : []
      }
      return changeLog.findRecent(limit, ctx.query.get('facultyId') || undefined)
    })
    .delete('/', guards.authenticate, guards.requireRoles(USER_ROLES.SUPER_ADMIN), () => {
      changeLog.deleteAll()
    })
