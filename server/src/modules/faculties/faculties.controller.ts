import { HttpResult } from '../../core/http/request-context.ts'
import { Router } from '../../core/http/router.ts'
import { PERMISSIONS } from '../auth/auth.constants.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { FacultiesService } from './faculties.service.ts'

export const createFacultiesController = (facultiesService: FacultiesService, guards: AuthGuards): Router => {
  const canPublish = [guards.authenticate, guards.requirePermission(PERMISSIONS.PUBLISH)]
  const canManage = [guards.authenticate, guards.requirePermission(PERMISSIONS.MANAGE_FACULTIES)]
  const canClearLessons = [guards.authenticate, guards.requirePermission(PERMISSIONS.CLEAR_LESSONS)]

  return new Router()
    .get('/faculties', guards.identify, (ctx) => facultiesService.list(ctx.user))
    .get('/faculties/:id', guards.identify, (ctx) => facultiesService.getById(ctx.params.id, ctx.user))
    .get('/faculties/drafts/count', ...canPublish, () => facultiesService.countDrafts())
    .post('/faculties/:id/publish', ...canPublish, (ctx) => facultiesService.setPublished(ctx.params.id, true))
    .post('/faculties/:id/unpublish', ...canPublish, (ctx) => facultiesService.setPublished(ctx.params.id, false))
    .post('/faculties', ...canManage, (ctx) => HttpResult.created(facultiesService.create(ctx.body)))
    .patch('/faculties/:id', ...canManage, (ctx) => facultiesService.update(ctx.params.id, ctx.body))
    .delete('/faculties/:id', ...canManage, (ctx) => {
      facultiesService.delete(ctx.params.id)
    })
    .delete('/faculties/:id/lessons', ...canClearLessons, (ctx) =>
      facultiesService.clearLessons(requireUser(ctx), ctx.params.id),
    )
    .delete('/lessons', ...canClearLessons, (ctx) => facultiesService.clearAllLessons(requireUser(ctx)))
}
