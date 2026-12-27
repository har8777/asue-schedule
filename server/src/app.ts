import { randomBytes } from 'node:crypto'
import { APP_CONFIG } from './config/app.config.ts'
import { Database } from './core/database/database.ts'
import { runMigrations } from './core/database/migrations.ts'
import { createHttpServer } from './core/http/http-server.ts'
import { Router } from './core/http/router.ts'
import { StaticFiles } from './core/http/static-files.ts'
import { JwtService } from './core/security/jwt.ts'
import { AUTH_CONSTANTS } from './modules/auth/auth.constants.ts'
import { createAuthController } from './modules/auth/auth.controller.ts'
import { createAuthGuards } from './modules/auth/auth.guards.ts'
import { AuthService } from './modules/auth/auth.service.ts'
import { RevokedTokensRepository } from './modules/auth/revoked-tokens.repository.ts'
import { createBackupController } from './modules/backup/backup.controller.ts'
import { BackupService } from './modules/backup/backup.service.ts'
import { createCatalogController } from './modules/catalog/catalog.controller.ts'
import { CatalogRepository } from './modules/catalog/catalog.repository.ts'
import { RoomGrantsRepository } from './modules/catalog/catalog.repository.ts'
import { CatalogService } from './modules/catalog/catalog.service.ts'
import { createChangeLogController } from './modules/change-log/change-log.controller.ts'
import { ChangeLogRepository } from './modules/change-log/change-log.repository.ts'
import { createCohortsController } from './modules/cohorts/cohorts.controller.ts'
import { CohortsRepository } from './modules/cohorts/cohorts.repository.ts'
import { CohortsService } from './modules/cohorts/cohorts.service.ts'
import { createCurriculumController } from './modules/curriculum/curriculum.controller.ts'
import { CurriculumRepository } from './modules/curriculum/curriculum.repository.ts'
import { CurriculumService } from './modules/curriculum/curriculum.service.ts'
import { createDivisionsController } from './modules/divisions/divisions.controller.ts'
import { DivisionsRepository } from './modules/divisions/divisions.repository.ts'
import { DivisionsService } from './modules/divisions/divisions.service.ts'
import {
  createExamsController,
  createExamsImportController,
  createExamsSummaryController,
} from './modules/exams/exams.controller.ts'
import { createExamApprovalsController } from './modules/exam-approvals/exam-approvals.controller.ts'
import { ExamApprovalsRepository } from './modules/exam-approvals/exam-approvals.repository.ts'
import { ExamApprovalsService } from './modules/exam-approvals/exam-approvals.service.ts'
import { removedPlanSubjects } from './modules/exams/exams.plan.ts'
import { ExamsRepository } from './modules/exams/exams.repository.ts'
import type { PlanContent } from './modules/curriculum/curriculum.types.ts'
import { ExamsService } from './modules/exams/exams.service.ts'
import { createFacultiesController } from './modules/faculties/faculties.controller.ts'
import { FacultiesRepository } from './modules/faculties/faculties.repository.ts'
import { FacultiesService } from './modules/faculties/faculties.service.ts'
import { createLessonsController } from './modules/lessons/lessons.controller.ts'
import { LessonsRepository } from './modules/lessons/lessons.repository.ts'
import { LessonsService } from './modules/lessons/lessons.service.ts'
import { createReportsController } from './modules/reports/reports.controller.ts'
import { ReportsService } from './modules/reports/reports.service.ts'
import { createSettingsController } from './modules/settings/settings.controller.ts'
import { SettingsRepository } from './modules/settings/settings.repository.ts'
import { SettingsService } from './modules/settings/settings.service.ts'
import { createUsersController } from './modules/users/users.controller.ts'
import { UsersRepository } from './modules/users/users.repository.ts'
import { UsersService } from './modules/users/users.service.ts'
import { DatabaseCopyService } from './modules/backup/database-copy.service.ts'
import { DATA_MIGRATIONS } from './seed/data-migrations.ts'
import { seedDatabase } from './seed/seed.service.ts'

type AppConfig = typeof APP_CONFIG

const resolveJwtSecret = (config: AppConfig, settings: SettingsRepository): string => {
  if (config.jwtSecret) return config.jwtSecret
  const stored = settings.get<string>(AUTH_CONSTANTS.SETTINGS_SECRET_KEY)
  if (stored) return stored
  const generated = randomBytes(48).toString('base64url')
  settings.set(AUTH_CONSTANTS.SETTINGS_SECRET_KEY, generated)
  return generated
}

/**
 * Composition root. բոլոր կախվածությունները ստեղծվում և միացվում են այստեղ
 * (Dependency Injection առանց framework-ի)։
 */
export const createApp = async (config: AppConfig = APP_CONFIG) => {
  const db = new Database(config.databaseFile)
  runMigrations(db, DATA_MIGRATIONS)

  // Repository-ներ
  const settingsRepository = new SettingsRepository(db)
  const facultiesRepository = new FacultiesRepository(db)
  const cohortsRepository = new CohortsRepository(db)
  const lessonsRepository = new LessonsRepository(db)
  const catalogRepository = new CatalogRepository(db)
  const usersRepository = new UsersRepository(db)
  const changeLogRepository = new ChangeLogRepository(db)
  const curriculumRepository = new CurriculumRepository(db)
  const divisionsRepository = new DivisionsRepository(db)
  const examsRepository = new ExamsRepository(db)

  // Ծառայություններ
  const jwt = new JwtService(resolveJwtSecret(config, settingsRepository), config.jwtTtlSeconds)
  const settingsService = new SettingsService(settingsRepository)
  const usersService = new UsersService(usersRepository, facultiesRepository)
  const authService = new AuthService(usersRepository, usersService, jwt, new RevokedTokensRepository(db))
  const roomGrantsRepository = new RoomGrantsRepository(db)
  const catalogService = new CatalogService(db, catalogRepository, facultiesRepository, roomGrantsRepository)
  const divisionsService = new DivisionsService(db, divisionsRepository, facultiesRepository, cohortsRepository)
  const facultiesService = new FacultiesService(
    db,
    facultiesRepository,
    cohortsRepository,
    divisionsRepository,
    lessonsRepository,
    changeLogRepository,
  )
  const cohortsService = new CohortsService(db, cohortsRepository, facultiesRepository, lessonsRepository, changeLogRepository)
  const examApprovalsRepository = new ExamApprovalsRepository(db)
  const examApprovalsService = new ExamApprovalsService(db, examApprovalsRepository, facultiesRepository, cohortsRepository)
  const examsService = new ExamsService(
    db,
    examsRepository,
    cohortsRepository,
    facultiesRepository,
    changeLogRepository,
    lessonsRepository,
    examApprovalsRepository,
    divisionsRepository,
    curriculumRepository,
    () => settingsService.getPublic().activeSemester,
  )
  /** Պլանի ընթացիկ կիսամյակի առարկաները (քննագրաֆիկը կազմվում է հենց դրա համար)։ */
  const activeSubjects = (content: PlanContent | null): string[] => {
    const semester = settingsService.getPublic().activeSemester
    return (content?.subjects ?? []).flatMap((item) => (item.semester === semester ? [item.subject] : []))
  }
  const curriculumService = new CurriculumService(
    db,
    curriculumRepository,
    cohortsRepository,
    facultiesRepository,
    lessonsRepository,
    changeLogRepository,
    {
      // Դասացուցակ ↔ քննագրաֆիկ կապը՝ **ընթացիկ կիսամյակի** շրջանակում.
      // պլանից հանված առարկաների տողերը ջնջվում են հաստատողի որոշմամբ, իսկ
      // «Քննություն»/«Ստուգարք» նշում ունեցողները ավելանում են քննագրաֆիկում
      affectedExams: (cohort, previous, next) => {
        const subjects = removedPlanSubjects(activeSubjects(previous), activeSubjects(next)).filter(
          (subject) => examsService.countRowsOfSubjects(cohort.id, [subject]) > 0,
        )
        return { rows: examsService.countRowsOfSubjects(cohort.id, subjects), subjects }
      },
      onPublished: (user, cohort, published, { previous, removeExams }) => {
        const semester = settingsService.getPublic().activeSemester
        const removed = removeExams
          ? examsService.removeRowsOfSubjects(
              user,
              cohort,
              removedPlanSubjects(activeSubjects(previous), activeSubjects(published)),
            )
          : 0
        const subjects = published.subjects.flatMap((item) =>
          item.semester === semester && item.assessment ? [{ subject: item.subject, assessment: item.assessment }] : [],
        )
        return { created: examsService.syncFromPlan(user, cohort, subjects), removed }
      },
    },
  )
  const lessonsService = new LessonsService(
    db,
    lessonsRepository,
    cohortsRepository,
    facultiesRepository,
    divisionsRepository,
    catalogService,
    curriculumService,
    changeLogRepository,
    // Դասացուցակում դաս պահպանելիս դատարկ քննագրաֆիկը կազմվում է նորից, իսկ
    // կազմվածում լրացվում են դատարկ «Դասախոս» դաշտերը
    { onLessonSaved: (user, cohortId) => examsService.syncFromSchedule(user, cohortId) },
  )
  const reportsService = new ReportsService(lessonsRepository, catalogRepository, facultiesRepository, cohortsRepository, () =>
    catalogService.roomResolver(),
  )
  const backupService = new BackupService({
    db,
    faculties: facultiesRepository,
    facultiesService,
    divisions: divisionsRepository,
    cohorts: cohortsRepository,
    cohortsService,
    plans: curriculumRepository,
    exams: examsRepository,
    examApprovals: examApprovalsRepository,
    lessons: lessonsRepository,
    catalog: catalogRepository,
    catalogService,
    roomGrants: roomGrantsRepository,
    settings: settingsService,
    users: usersRepository,
    changeLog: changeLogRepository,
  })
  const databaseCopyService = new DatabaseCopyService({ db, dataMigrations: DATA_MIGRATIONS, changeLog: changeLogRepository })

  await seedDatabase({
    db,
    faculties: facultiesRepository,
    facultiesService,
    cohorts: cohortsRepository,
    catalog: catalogRepository,
    users: usersRepository,
    superAdmin: config.superAdmin,
  })

  // Route-եր
  const guards = createAuthGuards(authService)
  const router = new Router(config.apiPrefix)
    .get('/health', () => ({ status: 'ok', time: new Date().toISOString() }))
    .use(createAuthController(authService, guards))
    .use(createUsersController(usersService, guards))
    .use(createSettingsController(settingsService, guards))
    .use(createFacultiesController(facultiesService, guards))
    .use(createDivisionsController(divisionsService, guards))
    .use(createExamsController(examsService, guards))
    .use(createExamsSummaryController(examsService, guards))
    .use(createExamsImportController(examsService, guards))
    .use(createExamApprovalsController(examApprovalsService, guards))
    .use(createCohortsController(cohortsService, guards))
    .use(createLessonsController(lessonsService, guards))
    .use(createCurriculumController(curriculumService, guards))
    .use(createCatalogController(catalogService, lessonsRepository, guards))
    .use(createReportsController(reportsService, guards))
    .use(createChangeLogController(changeLogRepository, guards))
    .use(createBackupController(backupService, databaseCopyService, guards))

  const staticFiles = new StaticFiles(config.clientDistDir)
  // Կառուցված կայքի ֆայլերը սեղմվում են ֆոնում, որ առաջին այցելուն էլ սպասի քիչ
  staticFiles.warmUp()
  const server = createHttpServer({
    router,
    apiPrefix: config.apiPrefix,
    corsOrigins: config.corsOrigins,
    maxBodyBytes: config.maxBodyBytes,
    staticFiles,
    isProduction: config.isProduction,
    isDevelopment: config.isDevelopment,
    trustProxy: config.trustProxy,
    canSendLargeBody: (req) => {
      const header = req.headers.authorization
      if (!header?.startsWith('Bearer ')) return false
      const token = header.slice(7).trim()
      return token !== '' && authService.resolveUser(token) !== null
    },
  })

  return { server, db, staticFiles }
}
