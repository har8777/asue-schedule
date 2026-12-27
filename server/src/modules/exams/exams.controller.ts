import { HttpResult } from '../../core/http/request-context.ts'
import { Router } from '../../core/http/router.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { ExamsService } from './exams.service.ts'

/**
 * Հրապարակված քննագրաֆիկը բաց է բոլորին՝ առանց մուտքի, ինչպես դասացուցակը։
 * Դեռ չհրապարակվածը տեսնում են միայն ներսի հաշիվները (ստուգում է service-ը)։
 */
export const createExamsController = (examsService: ExamsService, guards: AuthGuards): Router =>
  new Router('/cohorts/:cohortId')
    .get('/exams', guards.identify, (ctx) => examsService.getSchedule(ctx.params.cohortId, ctx.user ?? null))
    .post('/exams', guards.authenticate, (ctx) =>
      HttpResult.created(examsService.create(requireUser(ctx), ctx.params.cohortId, ctx.body)),
    )
    .patch('/exams/:examId', guards.authenticate, (ctx) =>
      examsService.update(requireUser(ctx), ctx.params.cohortId, ctx.params.examId, ctx.body),
    )
    // Ներմուծում դասացուցակից. առարկաները և տեսակը՝ պլանից, դասախոսները՝ դասացուցակից
    .post('/exams/from-schedule', guards.authenticate, (ctx) =>
      examsService.importFromSchedule(requireUser(ctx), ctx.params.cohortId),
    )
    // Միայն պարունակության դատարկում. տողերը մնում են հոսքով և խմբով
    .post('/exams/clear-content', guards.authenticate, (ctx) =>
      examsService.clearContent(requireUser(ctx), ctx.params.cohortId),
    )
    // Ամբողջ կուրսի քննագրաֆիկի մաքրում. ջնջվում են տողերը, էջը մնում է
    .delete('/exams', guards.authenticate, (ctx) => examsService.clearCohort(requireUser(ctx), ctx.params.cohortId))
    .delete('/exams/:examId', guards.authenticate, (ctx) => {
      examsService.remove(requireUser(ctx), ctx.params.cohortId, ctx.params.examId)
    })

/** «Քննագրաֆիկ» բաժնի ցանկը. քանի քննություն կա յուրաքանչյուր կուրսում։ */
export const createExamsSummaryController = (examsService: ExamsService, guards: AuthGuards): Router =>
  new Router('/exams').get('/summary', guards.identify, (ctx) => examsService.summary(ctx.user ?? null))

/** Պաշտոնական Excel ֆայլի ներմուծումը՝ մեկ ֆակուլտետի բոլոր կուրսերով։ */
export const createExamsImportController = (examsService: ExamsService, guards: AuthGuards): Router =>
  new Router('/faculties/:facultyId')
    .post('/exams/import', guards.authenticate, (ctx) =>
      examsService.importExams(requireUser(ctx), ctx.params.facultyId, ctx.body),
    )
    // Ֆակուլտետի բոլոր կուրսերի քննագրաֆիկների մաքրում
    .delete('/exams', guards.authenticate, (ctx) => examsService.clearFaculty(requireUser(ctx), ctx.params.facultyId))
