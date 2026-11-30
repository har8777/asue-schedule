import { badRequest, forbidden } from '../../core/http/http-error.ts'
import { Router } from '../../core/http/router.ts'
import { requireOneOf } from '../../core/validation/validators.ts'
import { assertFacultyAccess, isSuperAdmin, requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import { DAY_KEYS, SLOT_KEYS } from '../schedule-config/schedule-config.constants.ts'
import type { ReportsService } from './reports.service.ts'

export const createReportsController = (reportsService: ReportsService, guards: AuthGuards): Router =>
  new Router('/reports')
    // Դասախոսի դասացուցակը փակ է. տեսնում են միայն մուտք գործած օգտատերերը
    .get('/lecturer-schedule', guards.authenticate, (ctx) => {
      const name = ctx.query.get('name')?.trim()
      if (!name) throw badRequest('Նշեք դասախոսի անունը')
      return reportsService.lecturerSchedule(name, isSuperAdmin(requireUser(ctx)))
    })
    .get('/free-rooms', guards.authenticate, (ctx) => {
      const user = requireUser(ctx)
      const facultyId = ctx.query.get('facultyId')
      if (!facultyId) throw badRequest('Նշեք ֆակուլտետը')
      assertFacultyAccess(user, facultyId)
      const slot = ctx.query.get('slot')
      return reportsService.freeRooms(
        facultyId,
        requireOneOf(ctx.query.get('day'), DAY_KEYS, 'Օր'),
        slot && slot !== 'all' ? requireOneOf(slot, SLOT_KEYS, 'Դասաժամ') : null,
      )
    })
    // Բախումները համալսարանային են, ուստի գլխավոր ադմինը կարող է տեսնել նաև այլ
    // ֆակուլտետների հետ բախումները, իսկ ֆակուլտետի ադմինը՝ միայն իրենը
    .get('/conflicts', guards.authenticate, (ctx) => {
      const user = requireUser(ctx)
      const requested = ctx.query.get('facultyId') || undefined
      if (isSuperAdmin(user)) return reportsService.conflicts(requested)
      if (!user.facultyId) throw forbidden('Ձեր հաշիվը կապված չէ ֆակուլտետի հետ')
      if (requested && requested !== user.facultyId) {
        throw forbidden('Կարող եք տեսնել միայն Ձեր ֆակուլտետի բախումները')
      }
      return reportsService.conflicts(user.facultyId)
    })
    .get('/search', guards.authenticate, (ctx) => {
      const user = requireUser(ctx)
      if (!isSuperAdmin(user) && !user.facultyId) throw forbidden('Ձեր հաշիվը կապված չէ ֆակուլտետի հետ')
      return reportsService.search(ctx.query.get('q') ?? '', {
        facultyId: isSuperAdmin(user) ? undefined : (user.facultyId ?? undefined),
        // Սևագիր կուրսերի դասերը որոնման մեջ երևում են միայն գլխավոր ադմինին
        includeDrafts: isSuperAdmin(user),
      })
    })
