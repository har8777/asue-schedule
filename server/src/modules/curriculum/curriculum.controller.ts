import { Router } from '../../core/http/router.ts'
import { asRecord, requireString } from '../../core/validation/validators.ts'
import { PERMISSIONS } from '../auth/auth.constants.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { CurriculumService } from './curriculum.service.ts'

export const createCurriculumController = (curriculum: CurriculumService, guards: AuthGuards): Router => {
  // Պլանը խմբագրելը և **հաստատելը** առանձին թույլտվություններ են. կարելի է
  // թույլ տալ խմբագրել, բայց վերջնական հաստատումը թողնել գլխավոր ադմինին։
  const canEditPlan = [guards.authenticate, guards.requirePermission(PERMISSIONS.EDIT_PLAN)]
  const canConfirmPlan = [guards.authenticate, guards.requirePermission(PERMISSIONS.CONFIRM_PLAN)]

  const perCohort =
    new Router('/cohorts/:cohortId')
      // Սևագիրը վերադարձվում է միայն super admin-ին. մնացածը տեսնում են հաստատվածը
      .get('/plan', guards.identify, (ctx) => curriculum.getView(ctx.params.cohortId, ctx.user))
      .patch('/plan', ...canEditPlan, (ctx) => curriculum.updateDraft(requireUser(ctx), ctx.params.cohortId, ctx.body))
      .post('/plan/subjects', ...canEditPlan, (ctx) =>
        curriculum.setSubject(requireUser(ctx), ctx.params.cohortId, ctx.body),
      )
      // Ավելացման ձևից. ընտրովի խմբում կրկնվող անունը ստանում է «(N-րդ հոսք)» համար
      .post('/plan/subjects/add', ...canEditPlan, (ctx) =>
        curriculum.addSubject(requireUser(ctx), ctx.params.cohortId, ctx.body),
      )
      .post('/plan/subjects/rename', ...canEditPlan, (ctx) =>
        curriculum.renameSubject(requireUser(ctx), ctx.params.cohortId, ctx.body),
      )
      .post('/plan/subjects/delete', ...canEditPlan, (ctx) =>
        curriculum.removeSubject(
          requireUser(ctx),
          ctx.params.cohortId,
          requireString(asRecord(ctx.body).subject, 'Առարկա', { max: 200 }),
          asRecord(ctx.body).semester,
        ),
      )
      // Հաստատումից առաջ. պլանից հանված առարկաների հետքը քննագրաֆիկում
      .get('/plan/publish-preview', ...canConfirmPlan, (ctx) =>
        curriculum.previewPublish(requireUser(ctx), ctx.params.cohortId),
      )
      .post('/plan/publish', ...canConfirmPlan, (ctx) =>
        curriculum.publish(requireUser(ctx), ctx.params.cohortId, ctx.body),
      )
      .post('/plan/discard', ...canConfirmPlan, (ctx) => curriculum.discardDraft(requireUser(ctx), ctx.params.cohortId))

  return (
    new Router()
      .use(perCohort)
      // Բոլոր կուրսերի պլանների վիճակը՝ հաստատված / չհաստատված
      .get('/curriculum/status', guards.authenticate, (ctx) => curriculum.getStatusOverview(requireUser(ctx)))
      // Excel-ից դասընթացների ներմուծում՝ մեկ կամ մի քանի կուրսի համար միանգամից
      .post('/curriculum/import', ...canEditPlan, (ctx) => curriculum.importSubjects(requireUser(ctx), ctx.body))
  )
}
