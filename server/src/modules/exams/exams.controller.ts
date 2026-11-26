import { HttpResult } from '../../core/http/request-context.ts'
import { Router } from '../../core/http/router.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { ExamsService } from './exams.service.ts'

export const createExamsController = (examsService: ExamsService, guards: AuthGuards): Router =>
  new Router('/cohorts/:cohortId')
    .get('/exams', guards.identify, (ctx) => examsService.getSchedule(ctx.params.cohortId, ctx.user))
    .post('/exams', guards.authenticate, (ctx) =>
      HttpResult.created(examsService.create(requireUser(ctx), ctx.params.cohortId, ctx.body)),
    )
    .patch('/exams/:examId', guards.authenticate, (ctx) =>
      examsService.update(requireUser(ctx), ctx.params.cohortId, ctx.params.examId, ctx.body),
    )
    .delete('/exams/:examId', guards.authenticate, (ctx) => {
      examsService.remove(requireUser(ctx), ctx.params.cohortId, ctx.params.examId)
    })
