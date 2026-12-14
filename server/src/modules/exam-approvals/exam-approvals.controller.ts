import { Router } from '../../core/http/router.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { ExamApprovalsService } from './exam-approvals.service.ts'

/** Քննագրաֆիկի հաստատման շղթան։ Բոլոր երթուղիները պահանջում են մուտք. իրավունքները ստուգում է service-ը։ */
export const createExamApprovalsController = (service: ExamApprovalsService, guards: AuthGuards): Router =>
  new Router()
    .get('/exam-approvals', guards.authenticate, (ctx) => service.list(requireUser(ctx)))
    .get('/faculties/:facultyId/exam-approval', guards.authenticate, (ctx) =>
      service.getFaculty(requireUser(ctx), ctx.params.facultyId),
    )
    .post('/faculties/:facultyId/exam-approval/:action', guards.authenticate, (ctx) =>
      service.perform(requireUser(ctx), ctx.params.facultyId, ctx.params.action, ctx.body),
    )
