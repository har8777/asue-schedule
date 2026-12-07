import { HttpResult } from '../../core/http/request-context.ts'
import { Router } from '../../core/http/router.ts'
import { PERMISSIONS } from '../auth/auth.constants.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { BackupService } from './backup.service.ts'

export const createBackupController = (backupService: BackupService, guards: AuthGuards): Router => {
  const canBackup = [guards.authenticate, guards.requirePermission(PERMISSIONS.MANAGE_BACKUP)]

  return new Router('/backup')
    .get('/', ...canBackup, () => {
      const fileName = `asue-schedule-backup-${new Date().toISOString().slice(0, 10)}.json`
      return HttpResult.file(JSON.stringify(backupService.export(), null, 2), fileName, 'application/json; charset=utf-8')
    })
    .post('/restore', ...canBackup, (ctx) => backupService.restore(requireUser(ctx), ctx.body))
}
