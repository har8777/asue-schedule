import { HttpResult } from '../../core/http/request-context.ts'
import { Router } from '../../core/http/router.ts'
import { PERMISSIONS } from '../auth/auth.constants.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { CohortsService } from './cohorts.service.ts'

export const createCohortsController = (cohortsService: CohortsService, guards: AuthGuards): Router =>
  new Router()
    .get('/cohorts/:id', guards.identify, (ctx) => cohortsService.getVisible(ctx.params.id, ctx.user))
    .post('/cohorts/:id/publish', guards.authenticate, guards.requirePermission(PERMISSIONS.PUBLISH), (ctx) =>
      cohortsService.setPublished(ctx.params.id, true),
    )
    .post('/cohorts/:id/unpublish', guards.authenticate, guards.requirePermission(PERMISSIONS.PUBLISH), (ctx) =>
      cohortsService.setPublished(ctx.params.id, false),
    )
    // Կուրս ստեղծելը, կառուցվածքը փոխելը և ջնջելը ֆակուլտետի կառավարում է.
    // դասացուցակ խմբագրելու իրավունքը բավարար չէ։ Թույլտվությունը տալիս է
    // գլխավոր ադմինը՝ կետ առ կետ։
    .post(
      '/faculties/:facultyId/cohorts',
      guards.authenticate,
      guards.requirePermission(PERMISSIONS.MANAGE_FACULTIES),
      (ctx) => HttpResult.created(cohortsService.create(requireUser(ctx), ctx.params.facultyId, ctx.body)),
    )
    .patch(
      '/faculties/:facultyId/cohorts/order',
      guards.authenticate,
      guards.requirePermission(PERMISSIONS.MANAGE_FACULTIES),
      (ctx) => cohortsService.reorder(requireUser(ctx), ctx.params.facultyId, ctx.body),
    )
    // «Ժամ» վանդակի գրվածքը. իրավունքը ստուգվում է ծառայության մեջ (առանձին
    // թույլտվություն, ֆակուլտետի ադմինի համար՝ միայն իր ֆակուլտետում)
    .put('/cohorts/:id/slot-labels', guards.authenticate, (ctx) =>
      cohortsService.setSlotLabels(requireUser(ctx), ctx.params.id, ctx.body),
    )
    .patch('/cohorts/:id', guards.authenticate, guards.requirePermission(PERMISSIONS.MANAGE_FACULTIES), (ctx) =>
      cohortsService.update(requireUser(ctx), ctx.params.id, ctx.body),
    )
    .delete('/cohorts/:id', guards.authenticate, guards.requirePermission(PERMISSIONS.MANAGE_FACULTIES), (ctx) => {
      cohortsService.delete(requireUser(ctx), ctx.params.id)
    })
