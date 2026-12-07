import { HttpResult } from '../../core/http/request-context.ts'
import { Router } from '../../core/http/router.ts'
import { PERMISSIONS } from '../auth/auth.constants.ts'
import type { AuthGuards } from '../auth/auth.guards.ts'
import type { DivisionsService } from './divisions.service.ts'

export const createDivisionsController = (divisions: DivisionsService, guards: AuthGuards): Router => {
  const canPublish = [guards.authenticate, guards.requirePermission(PERMISSIONS.PUBLISH)]
  const canManage = [guards.authenticate, guards.requirePermission(PERMISSIONS.MANAGE_FACULTIES)]

  return new Router()
    .post('/faculties/:facultyId/divisions', ...canManage, (ctx) =>
      HttpResult.created(divisions.create(ctx.params.facultyId, ctx.body)),
    )
    .patch('/divisions/:id', ...canManage, (ctx) => divisions.update(ctx.params.id, ctx.body))
    .post('/divisions/:id/publish', ...canPublish, (ctx) => divisions.setPublished(ctx.params.id, true))
    .post('/divisions/:id/unpublish', ...canPublish, (ctx) => divisions.setPublished(ctx.params.id, false))
    .delete('/divisions/:id', ...canManage, (ctx) => {
      divisions.delete(ctx.params.id)
    })
}
