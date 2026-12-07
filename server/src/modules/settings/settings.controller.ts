import { Router } from '../../core/http/router.ts'
import { PERMISSIONS } from '../auth/auth.constants.ts'
import type { AuthGuards } from '../auth/auth.guards.ts'
import type { SettingsService } from './settings.service.ts'

export const createSettingsController = (settingsService: SettingsService, guards: AuthGuards): Router =>
  new Router('/settings')
    .get('/', () => settingsService.getPublic())
    .put('/', guards.authenticate, guards.requirePermission(PERMISSIONS.MANAGE_SETTINGS), (ctx) =>
      settingsService.updatePublic(ctx.body),
    )
