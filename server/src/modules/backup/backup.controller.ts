import { HttpResult } from '../../core/http/request-context.ts'
import { Router } from '../../core/http/router.ts'
import { PERMISSIONS, USER_ROLES } from '../auth/auth.constants.ts'
import { requireUser, type AuthGuards } from '../auth/auth.guards.ts'
import type { BackupService } from './backup.service.ts'
import { DATABASE_COPY_EXTENSION, type DatabaseCopyService } from './database-copy.service.ts'

export const createBackupController = (
  backupService: BackupService,
  databaseCopy: DatabaseCopyService,
  guards: AuthGuards,
): Router => {
  const canBackup = [guards.authenticate, guards.requirePermission(PERMISSIONS.MANAGE_BACKUP)]
  // Ամբողջական պատճենը պարունակում է օգտատերերի գաղտնաբառերի հեշերը և փոխարինում է
  // նաև օգտատերերին, ուստի հասանելի է միայն գլխավոր ադմինին
  const superOnly = [guards.authenticate, guards.requireRoles(USER_ROLES.SUPER_ADMIN)]

  return new Router('/backup')
    .get('/', ...canBackup, () => {
      const fileName = `asue-schedule-backup-${new Date().toISOString().slice(0, 10)}.json`
      return HttpResult.file(JSON.stringify(backupService.export(), null, 2), fileName, 'application/json; charset=utf-8')
    })
    .post('/restore', ...canBackup, (ctx) => backupService.restore(requireUser(ctx), ctx.body))
    .get('/database', ...superOnly, () => {
      // Առանձին տեսակի ֆայլ (`.asuedb`), որ չշփոթվի սովորական JSON պահուստի հետ
      const fileName = `asue-schedule-full-copy-${new Date().toISOString().slice(0, 10)}.${DATABASE_COPY_EXTENSION}`
      return HttpResult.file(JSON.stringify(databaseCopy.export()), fileName, 'application/octet-stream')
    })
    .post('/database/restore', ...superOnly, (ctx) => databaseCopy.restore(requireUser(ctx), ctx.body))
}
