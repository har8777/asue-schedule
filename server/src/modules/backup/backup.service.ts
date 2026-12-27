import { copyFileSync } from 'node:fs'
import type { Database } from '../../core/database/database.ts'
import { badRequest, HttpError } from '../../core/http/http-error.ts'
import { readImageField } from '../settings/settings.images.ts'
import { createId, nowIso } from '../../core/utils/id.ts'
import { asRecord, requireArray, requireOneOf, requireString } from '../../core/validation/validators.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { CatalogRepository, RoomGrantRecord, RoomGrantsRepository } from '../catalog/catalog.repository.ts'
import type { CatalogService } from '../catalog/catalog.service.ts'
import { CATALOG_TYPES, type CatalogItem } from '../catalog/catalog.types.ts'
import type { ChangeLogRepository } from '../change-log/change-log.repository.ts'
import { createStream } from '../cohorts/cohorts.constants.ts'
import type { CohortsRepository } from '../cohorts/cohorts.repository.ts'
import type { CohortsService } from '../cohorts/cohorts.service.ts'
import type { Cohort } from '../cohorts/cohorts.types.ts'
import {
  MAX_PLAN_SUBJECTS,
  MAX_SUBJECT_HOURS,
  MIN_SUBJECT_HOURS,
  toPlanSemester,
} from '../curriculum/curriculum.constants.ts'
import type { CurriculumRepository } from '../curriculum/curriculum.repository.ts'
import { PLAN_ASSESSMENTS, type CohortPlan, type PlanContent, type PlanSubject } from '../curriculum/curriculum.types.ts'
import type { DivisionsRepository } from '../divisions/divisions.repository.ts'
import type { FacultyDivision } from '../divisions/divisions.types.ts'
import { EXAM_STATUSES, type ExamStatus } from '../exam-approvals/exam-approvals.constants.ts'
import type { ExamApprovalsRepository } from '../exam-approvals/exam-approvals.repository.ts'
import type { ExamsRepository } from '../exams/exams.repository.ts'
import type { Exam } from '../exams/exams.types.ts'
import { parseExamInput } from '../exams/exams.validation.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { FacultiesService } from '../faculties/faculties.service.ts'
import type { Faculty } from '../faculties/faculties.types.ts'
import type { LessonsRepository } from '../lessons/lessons.repository.ts'
import type { Lesson } from '../lessons/lessons.types.ts'
import { getCohortDaySlots, parseLessonParts } from '../lessons/lessons.validation.ts'
import {
  DAY_KEYS,
  MAX_STREAMS,
  SLOT_KEYS,
  type DayKey,
  type SlotKey,
} from '../schedule-config/schedule-config.constants.ts'
import type { SettingsService } from '../settings/settings.service.ts'
import type { PublicSettings } from '../settings/settings.types.ts'
import type { UsersRepository } from '../users/users.repository.ts'
import { isLegacyBackup, parseLegacyBackup, type LegacyCell } from './legacy-backup.parser.ts'

export const BACKUP_FORMAT = 'asue-schedule-backup'
/**
 * v2-ում ավելացան բաժինները, ուսումնական պլանները և քննագրաֆիկը։
 * v3-ում՝ տրամադրված լսարանները և պլանի առարկայի բոլոր դաշտերը («Քննություն/
 * Ստուգարք» նշումը, ընտրովի խումբը). մինչ այդ վերականգնումը դրանք կորցնում էր։
 * Հին ֆայլերը (v1, v2) շարունակում են ընթերցվել։ Տարբերակը բարձրացված է, որ
 * **հին կոդով կայքը նոր ֆայլը մերժի**, ոչ թե լուռ վերականգնի թերի։
 */
export const BACKUP_VERSION = 3
const MIN_SUPPORTED_VERSION = 1

/** Վերականգնվող ֆայլի չափի ողջամիտ սահմաններ՝ սերվերը չծանրաբեռնելու համար։ */
const MAX_BACKUP_FACULTIES = 500
const MAX_BACKUP_COHORTS = 20_000
const MAX_BACKUP_ROWS = 100_000

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  settings: PublicSettings
  faculties: Faculty[]
  divisions: FacultyDivision[]
  cohorts: Cohort[]
  plans: CohortPlan[]
  exams: Exam[]
  /** Քննագրաֆիկների հաստատման քայլերը. բացակայող կուրսը սևագիր է։ Հին պահուստներում չկա։ */
  examStatuses?: { cohortId: string; status: ExamStatus }[]
  lessons: Lesson[]
  catalog: CatalogItem[]
  /** Ուրիշ ֆակուլտետին տրամադրված լսարանները։ v3-ից. հին ֆայլերում չկա։ */
  roomGrants?: RoomGrantRecord[]
}

export interface RestoreResult {
  mode: 'full' | 'legacy'
  faculties: number
  cohorts: number
  lessons: number
  /** v2-ում վերականգնված բաժինների, պլանների և քննությունների քանակը։ */
  divisions?: number
  plans?: number
  exams?: number
  /** Մինչ վերականգնումը արված բազայի ֆայլի պատճենը (ժամանակավոր բազայի համար՝ չկա)։ */
  snapshot?: string
}

interface BackupDependencies {
  db: Database
  faculties: FacultiesRepository
  facultiesService: FacultiesService
  divisions: DivisionsRepository
  cohorts: CohortsRepository
  cohortsService: CohortsService
  plans: CurriculumRepository
  exams: ExamsRepository
  examApprovals: ExamApprovalsRepository
  lessons: LessonsRepository
  catalog: CatalogRepository
  catalogService: CatalogService
  roomGrants: RoomGrantsRepository
  settings: SettingsService
  users: UsersRepository
  changeLog: ChangeLogRepository
}

/** Վերականգնման ընթացքում քննության հում գրառումը. հղումները ստուգվում են մինչև վերջնական վավերացումը։ */
interface BackupExamRow {
  record: Record<string, unknown>
  id: string
  cohortId: string
  streamId: string | null
  subject: string
  updatedAt: string
}

/**
 * Դասի «օր» դաշտը կա՛մ շաբաթվա օր է, կա՛մ հեռակա դասացուցակի ամսաթիվ (օր.՝
 * «2026-11-09»)։ Երկուսն էլ պահուստից վերականգնվում են ինչպես որ կան. ամսաթիվը
 * չմերժելը կարևոր է, որ իրական տվյալների պահուստը հետ վերականգնվի։
 */
const DATE_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const readBackupDay = (value: unknown): DayKey => {
  if (typeof value === 'string' && DATE_DAY_PATTERN.test(value)) return value as DayKey
  return requireOneOf(value, DAY_KEYS, 'Օր')
}

const PLAN_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

/** Ուսումնական պլանի բովանդակությունը՝ հայտնի դաշտերի վավերացմամբ, անհայտները՝ անտեսվում։ */
const parsePlanContent = (value: unknown, label: string): PlanContent => {
  const item = asRecord(value, label)
  const subjects = requireArray(item.subjects ?? [], 'Առարկաներ', { max: MAX_PLAN_SUBJECTS }).map((raw): PlanSubject => {
    const row = asRecord(raw, 'Առարկան')
    const hours = typeof row.hours === 'number' ? row.hours : Number(row.hours)
    if (!Number.isFinite(hours) || hours < MIN_SUBJECT_HOURS || hours > MAX_SUBJECT_HOURS) {
      throw badRequest('Պլանի «Ժամաքանակ» դաշտը անվավեր է')
    }
    const subject: PlanSubject = {
      subject: requireString(row.subject, 'Առարկա', { max: 200 }),
      hours: Math.round(hours),
      // Հին պահոցներում կիսամյակ չկա. այդպիսի առարկաները 1-ին կիսամյակինն են
      semester: toPlanSemester(row.semester),
    }
    // Ոչ պարտադիր դաշտերը պահվում են միայն երբ կան, ինչպես բազայում. առանց
    // սրանց վերականգնված պլանը կորցնում էր «Քննություն/Ստուգարք» նշումը և
    // ընտրովի/լեզվի խմբերը
    if (typeof row.group === 'string' && row.group !== '') subject.group = requireString(row.group, 'Խումբ', { max: 20 })
    if (typeof row.isElective === 'boolean') subject.isElective = row.isElective
    const assessment = PLAN_ASSESSMENTS.find((value) => value === row.assessment)
    if (assessment) subject.assessment = assessment
    return subject
  })

  const days = requireArray(item.days ?? [], 'Օրեր', { max: 7 }).map((day) => requireOneOf(day, DAY_KEYS, 'Օր'))

  const daySlotStart: Partial<Record<DayKey, SlotKey>> = {}
  const rawDaySlotStart = item.daySlotStart === undefined ? {} : asRecord(item.daySlotStart, 'Դասաժամերը')
  for (const [day, slot] of Object.entries(rawDaySlotStart)) {
    daySlotStart[requireOneOf(day, DAY_KEYS, 'Օր')] = requireOneOf(slot, SLOT_KEYS, 'Դասաժամ')
  }

  const slotTimes: PlanContent['slotTimes'] = {}
  const rawSlotTimes = item.slotTimes === undefined ? {} : asRecord(item.slotTimes, 'Ժամերը')
  for (const [slot, raw] of Object.entries(rawSlotTimes)) {
    const time = asRecord(raw, 'Ժամը')
    const start = requireString(time.start, 'Սկիզբ', { max: 5 })
    const end = requireString(time.end, 'Ավարտ', { max: 5 })
    if (!PLAN_TIME_PATTERN.test(start) || !PLAN_TIME_PATTERN.test(end)) {
      throw badRequest('Պլանի ժամը պետք է լինի ԺԺ:ՐՐ ձևաչափով')
    }
    slotTimes[requireOneOf(slot, SLOT_KEYS, 'Դասաժամ')] = { start, end }
  }

  return { subjects, days, daySlotStart, slotTimes }
}

/**
 * Ստուգում է պահուստային ֆայլի ներքին հղումները՝ նախքան որևէ տվյալ ջնջելը։
 * Վերադարձնում է մարդու համար ընթեռնելի խնդիրների ցուցակը (դատարկ՝ ամեն ինչ ճիշտ է)։
 */
const validateBackupReferences = (
  facultyList: Faculty[],
  divisionList: FacultyDivision[],
  cohortList: Cohort[],
  planList: CohortPlan[],
  examRows: BackupExamRow[],
  lessonList: Lesson[],
  catalogList: CatalogItem[],
  roomGrantList: RoomGrantRecord[],
): string[] => {
  const problems: string[] = []
  const facultyIds = new Set<string>()
  for (const faculty of facultyList) {
    if (facultyIds.has(faculty.id)) problems.push(`Կրկնվող ֆակուլտետի id՝ «${faculty.id}»`)
    facultyIds.add(faculty.id)
  }

  const divisionById = new Map<string, FacultyDivision>()
  for (const division of divisionList) {
    if (divisionById.has(division.id)) problems.push(`Կրկնվող բաժնի id՝ «${division.id}»`)
    divisionById.set(division.id, division)
    if (!facultyIds.has(division.facultyId)) {
      problems.push(`«${division.name}» բաժինը հղված է ֆայլում չեղած ֆակուլտետի (${division.facultyId})`)
    }
  }

  const cohortById = new Map<string, Cohort>()
  for (const cohort of cohortList) {
    if (cohortById.has(cohort.id)) problems.push(`Կրկնվող կուրսի id՝ «${cohort.id}»`)
    cohortById.set(cohort.id, cohort)
    if (!facultyIds.has(cohort.facultyId)) {
      problems.push(`«${cohort.name}» կուրսը հղված է ֆայլում չեղած ֆակուլտետի (${cohort.facultyId})`)
    }
    if (cohort.divisionId) {
      const division = divisionById.get(cohort.divisionId)
      if (!division) {
        problems.push(`«${cohort.name}» կուրսը հղված է ֆայլում չեղած բաժնի (${cohort.divisionId})`)
      } else if (division.facultyId !== cohort.facultyId) {
        problems.push(`«${cohort.name}» կուրսի բաժինը պատկանում է այլ ֆակուլտետի`)
      }
    }
  }

  const planCohortIds = new Set<string>()
  for (const plan of planList) {
    if (planCohortIds.has(plan.cohortId)) problems.push(`Կրկնվող պլան կուրսի համար՝ «${plan.cohortId}»`)
    planCohortIds.add(plan.cohortId)
    if (!cohortById.has(plan.cohortId)) {
      problems.push(`Ուսումնական պլանը հղված է ֆայլում չեղած կուրսի (${plan.cohortId})`)
    }
  }

  const examIds = new Set<string>()
  for (const exam of examRows) {
    if (examIds.has(exam.id)) problems.push(`Կրկնվող քննության id՝ «${exam.id}»`)
    examIds.add(exam.id)
    const cohort = cohortById.get(exam.cohortId)
    if (!cohort) {
      problems.push(`Քննությունը (${exam.subject || exam.id}) հղված է ֆայլում չեղած կուրսի (${exam.cohortId})`)
      continue
    }
    if (exam.streamId && !cohort.settings.streams.some((stream) => stream.id === exam.streamId)) {
      problems.push(`«${cohort.name}» կուրսում «${exam.streamId}» հոսք չկա (քննություն՝ ${exam.subject || exam.id})`)
    }
  }

  const lessonKeys = new Set<string>()
  for (const lesson of lessonList) {
    const cohort = cohortById.get(lesson.cohortId)
    if (!cohort) {
      problems.push(`Դասը (${lesson.day} ${lesson.slot}) հղված է ֆայլում չեղած կուրսի (${lesson.cohortId})`)
      continue
    }
    if (!cohort.settings.streams.some((stream) => stream.id === lesson.streamId)) {
      problems.push(`«${cohort.name}» կուրսում «${lesson.streamId}» հոսք չկա`)
    }
    const key = `${lesson.cohortId}|${lesson.day}|${lesson.slot}|${lesson.streamId}`
    if (lessonKeys.has(key)) problems.push(`Կրկնվող դաս նույն վանդակում՝ ${lesson.day} ${lesson.slot}`)
    lessonKeys.add(key)
  }

  const roomIds = new Set<string>()
  for (const item of catalogList) {
    if (!facultyIds.has(item.facultyId)) {
      problems.push(`Տեղեկատուի «${item.name}» տարրը հղված է ֆայլում չեղած ֆակուլտետի`)
    }
    if (item.type === 'room') roomIds.add(item.id)
  }

  for (const grant of roomGrantList) {
    if (!roomIds.has(grant.roomItemId)) problems.push(`Տրամադրված լսարանը (${grant.roomItemId}) ֆայլի տեղեկատուում չկա`)
    if (!facultyIds.has(grant.toFacultyId)) {
      problems.push(`Լսարանը տրամադրված է ֆայլում չեղած ֆակուլտետի (${grant.toFacultyId})`)
    }
  }
  return problems
}

/** Ամբողջ դասացուցակի արտահանում/վերականգնում (օգտատերերը չեն ներառվում՝ անվտանգության համար)։ */
export class BackupService {
  private readonly deps: BackupDependencies

  constructor(deps: BackupDependencies) {
    this.deps = deps
  }

  export(): BackupFile {
    const { faculties, divisions, cohorts, plans, exams, examApprovals, lessons, catalog, roomGrants, settings } = this.deps
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: nowIso(),
      settings: settings.getPublic(),
      faculties: faculties.findAll(),
      divisions: divisions.findAll(),
      cohorts: cohorts.findAll(),
      plans: plans.findAll(),
      exams: exams.findAll(),
      examStatuses: [...examApprovals.allStates()].map(([cohortId, state]) => ({ cohortId, status: state.status })),
      lessons: lessons.findAll(),
      catalog: catalog.findAll(),
      roomGrants: roomGrants.findAllRaw(),
    }
  }

  restore(user: AuthUser, data: unknown): RestoreResult {
    if (isLegacyBackup(data)) return this.importLegacy(user, parseLegacyBackup(data))
    const body = asRecord(data, 'Ֆայլը')
    if (body.format !== BACKUP_FORMAT) throw badRequest('Ֆայլը այս համակարգի պահուստային պատճեն չէ')
    const version = typeof body.version === 'number' && Number.isInteger(body.version) ? body.version : Number.NaN
    if (!Number.isFinite(version) || version < MIN_SUPPORTED_VERSION || version > BACKUP_VERSION) {
      throw badRequest(
        `Պահուստային ֆայլի տարբերակը (${String(body.version)}) չի համապատասխանում ընթացիկին (${BACKUP_VERSION})`,
      )
    }
    return this.restoreFull(user, body, version)
  }

  private restoreFull(user: AuthUser, body: Record<string, unknown>, version: number): RestoreResult {
    const { db, faculties, divisions, cohorts, plans, exams, lessons, catalog, cohortsService, settings, users } =
      this.deps
    // v1-ում բաժինները, պլանները և քննությունները բացակայում են. վերականգնվում է հին պահվածքը։
    const hasNewCollections = version >= 2

    // Առնվազն մեկ ֆակուլտետ և մեկ կուրս. դատարկ ցուցակներով ֆայլը կջնջեր ամբողջ
    // տվյալները, ուստի նման «պահուստ» չի ընդունվում։
    const facultyList = requireArray(body.faculties, 'Ֆակուլտետներ', { min: 1, max: MAX_BACKUP_FACULTIES }).map(
      (raw): Faculty => {
        const item = asRecord(raw, 'Ֆակուլտետը')
        return {
          id: requireString(item.id, 'id', { max: 100 }),
          name: requireString(item.name, 'Անվանում', { max: 150 }),
          shortName: typeof item.shortName === 'string' ? item.shortName : '',
          building: typeof item.building === 'string' ? item.building : '',
          dean: typeof item.dean === 'string' ? item.dean : '',
          // Հին պահուստներում ստորագրության դաշտը չկա
          deanSignature: readImageField(item.deanSignature, 'Դեկանի ստորագրությունը'),
          sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : 0,
          // Հին պահուստներում դաշտը չկա. այդ տվյալները արդեն հրապարակված էին
          isPublished: item.isPublished !== false,
          // Հին պահուստներում դաշտը չկա՝ ամբողջ ֆակուլտետով
          examApprovalMode: item.examApprovalMode === 'cohort' ? 'cohort' : 'faculty',
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
        }
      },
    )
    const divisionList = hasNewCollections
      ? requireArray(body.divisions ?? [], 'Բաժիններ', { max: MAX_BACKUP_FACULTIES }).map(
          (raw): FacultyDivision => {
            const item = asRecord(raw, 'Բաժինը')
            return {
              id: requireString(item.id, 'id', { max: 100 }),
              facultyId: requireString(item.facultyId, 'facultyId', { max: 100 }),
              name: requireString(item.name, 'Անվանում', { max: 100 }),
              building: typeof item.building === 'string' ? item.building : '',
              sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : 0,
              // Հին ֆայլերում դաշտը չկա. սերմնացված բաժինները հրապարակված են եղել
              isPublished: item.isPublished !== false,
              createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
            }
          },
        )
      : []
    const cohortList = requireArray(body.cohorts, 'Կուրսեր', { min: 1, max: MAX_BACKUP_COHORTS }).map((raw): Cohort => {
      const item = asRecord(raw, 'Կուրսը')
      const rawSettings = asRecord(item.settings, 'Կուրսի կարգավորումները')
      return {
        id: requireString(item.id, 'id', { max: 100 }),
        facultyId: requireString(item.facultyId, 'facultyId', { max: 100 }),
        name: requireString(item.name, 'Անվանում', { max: 80 }),
        kind: requireOneOf(item.kind, ['year', 'program'] as const, 'Տեսակ'),
        // v1-ում բաժինները չկան, ուստի հին հղումը կխախտեր FK-ն. կուրսը վերականգնվում է առանց բաժնի։
        divisionId: hasNewCollections && typeof item.divisionId === 'string' ? item.divisionId : null,
        studyForm: item.studyForm === 'part_time' ? 'part_time' : 'full_time',
        sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : 0,
        // Հին պահուստում քննագրաֆիկի առանձին հերթականություն չկա՝ վերցվում է դասացուցակինը
        examSortOrder:
          typeof item.examSortOrder === 'number' ? item.examSortOrder : typeof item.sortOrder === 'number' ? item.sortOrder : 0,
        isPublished: item.isPublished !== false,
        // Հայտնի դաշտերը վավերացվում են, իսկ լրացուցիչները (օր.՝ հեռակա դասացուցակի
        // «mode»/«sessionDates»/«sessionSlotStart») պահվում են ինչպես կան, որ
        // վերականգնումը չկորցնի իրական տվյալ
        settings: { ...rawSettings, ...cohortsService.parseSettings(rawSettings, { allowEmptyDays: true }) },
      }
    })
    const planList = hasNewCollections
      ? requireArray(body.plans ?? [], 'Ուսումնական պլաններ', { max: MAX_BACKUP_COHORTS }).map((raw): CohortPlan => {
          const item = asRecord(raw, 'Պլանը')
          return {
            cohortId: requireString(item.cohortId, 'cohortId', { max: 100 }),
            draft: parsePlanContent(item.draft, 'Պլանի սևագիրը'),
            published:
              item.published === null || item.published === undefined
                ? null
                : parsePlanContent(item.published, 'Պլանի հաստատված տարբերակը'),
            updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
            publishedAt: typeof item.publishedAt === 'string' ? item.publishedAt : null,
            publishedBy: typeof item.publishedBy === 'string' ? item.publishedBy : null,
          }
        })
      : []
    const examRows = hasNewCollections
      ? requireArray(body.exams ?? [], 'Քննություններ', { max: MAX_BACKUP_ROWS }).map((raw): BackupExamRow => {
          const item = asRecord(raw, 'Քննությունը')
          return {
            record: item,
            id: requireString(item.id, 'id', { max: 100 }),
            cohortId: requireString(item.cohortId, 'cohortId', { max: 100 }),
            streamId:
              item.streamId === undefined || item.streamId === null || item.streamId === ''
                ? null
                : requireString(item.streamId, 'Հոսք', { max: 40 }),
            subject: typeof item.subject === 'string' ? item.subject : '',
            updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
          }
        })
      : []
    const lessonList = requireArray(body.lessons, 'Դասեր', { max: MAX_BACKUP_ROWS }).map((raw): Lesson => {
      const item = asRecord(raw, 'Դասը')
      return {
        id: requireString(item.id, 'id', { max: 100 }),
        cohortId: requireString(item.cohortId, 'cohortId', { max: 100 }),
        day: readBackupDay(item.day),
        slot: requireOneOf(item.slot, SLOT_KEYS, 'Դասաժամ'),
        streamId: requireString(item.streamId, 'Հոսք', { max: 40 }),
        parts: parseLessonParts(item.parts),
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
        updatedBy: null,
      }
    })
    const catalogList = requireArray(body.catalog ?? [], 'Տեղեկատու', { max: MAX_BACKUP_ROWS }).map(
      (raw): CatalogItem => {
        const item = asRecord(raw, 'Տարրը')
        return {
          id: requireString(item.id, 'id', { max: 100 }),
          facultyId: requireString(item.facultyId, 'facultyId', { max: 100 }),
          type: requireOneOf(item.type, CATALOG_TYPES, 'Տեսակ'),
          name: requireString(item.name, 'Անվանում'),
          floor: typeof item.floor === 'string' ? item.floor : '',
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
          // Հին ֆայլերում նշանը չկա՝ բոլորը օգտագործվող են
          isActive: item.isActive !== false,
        }
      },
    )

    // Հին ֆայլերում (v1, v2) ցուցակը չկա
    const roomGrantList = requireArray(body.roomGrants ?? [], 'Տրամադրված լսարաններ', { max: MAX_BACKUP_ROWS }).map(
      (raw): RoomGrantRecord => {
        const item = asRecord(raw, 'Լսարանի տրամադրումը')
        return {
          id: requireString(item.id, 'id', { max: 100 }),
          roomItemId: requireString(item.roomItemId, 'roomItemId', { max: 100 }),
          toFacultyId: requireString(item.toFacultyId, 'toFacultyId', { max: 100 }),
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
        }
      },
    )

    // Նախ ստուգում ենք բոլոր հղումները, հետո միայն ջնջում ենք գործող տվյալները
    const problems = validateBackupReferences(
      facultyList,
      divisionList,
      cohortList,
      planList,
      examRows,
      lessonList,
      catalogList,
      roomGrantList,
    )
    if (problems.length > 0) {
      throw badRequest('Պահուստային ֆայլը ամբողջական չէ. վերականգնումը չեղարկվեց, տվյալները մնացին անփոփոխ', {
        problems: problems.slice(0, 20),
        problemsCount: problems.length,
      })
    }

    // Հղումները ստուգված են. քննությունները վերջնականապես վավերացվում են կուրսի կանոններով։
    const cohortById = new Map(cohortList.map((cohort) => [cohort.id, cohort]))
    const examList: Exam[] = examRows.map((row) => {
      const cohort = cohortById.get(row.cohortId)
      if (!cohort) throw badRequest('Քննությունը հղված է ֆայլում չեղած կուրսի')
      // Դատարկված կմախքի տողը առարկա չունի (տե՛ս ExamsService.clearContent)
      const input = row.subject.trim()
        ? parseExamInput(cohort, row.record)
        : { ...parseExamInput(cohort, { ...row.record, subject: '-' }), subject: '' }
      return { id: row.id, cohortId: row.cohortId, ...input, updatedAt: row.updatedAt, updatedBy: null }
    })

    const snapshot = this.snapshotDatabase()

    const result = db.transaction(() => {
      // Պահպանում ենք ադմինների կապը ֆակուլտետների հետ, որը ջնջման ժամանակ կզրոյանա
      const userFaculties = users.findAll().map((record) => ({ record, facultyId: record.facultyId }))
      // Ֆակուլտետների ջնջումը կասկադով մաքրում է բաժինները, կուրսերը, պլանները,
      // քննությունները, դասերը և տեղեկատուն. ամեն ինչ նորից տեղադրվում է հղումների
      // կարգով՝ ֆակուլտետ → բաժին → կուրս → պլան/քննություն/դաս → տեղեկատու։
      faculties.deleteAll()
      facultyList.forEach((faculty) => faculties.insert(faculty))
      divisionList.forEach((division) => divisions.insert(division))
      cohortList.forEach((cohort) => cohorts.insert(cohort))
      planList.forEach((plan) => plans.save(plan))
      examList.forEach((exam) => exams.insert(exam))
      // Հաստատման քայլերը վերականգնվում են միայն գոյություն ունեցող կուրսերի համար.
      // հին պահուստում դրանք չկան, և բոլոր քննագրաֆիկները դառնում են սևագիր
      const restoredCohorts = new Set(cohortList.map((cohort) => cohort.id))
      for (const raw of Array.isArray(body.examStatuses) ? body.examStatuses : []) {
        const item = asRecord(raw, 'Քննագրաֆիկի կարգավիճակը')
        const status = EXAM_STATUSES.find((value) => value === item.status)
        if (typeof item.cohortId === 'string' && restoredCohorts.has(item.cohortId) && status) {
          this.deps.examApprovals.setStatus(item.cohortId, status)
        }
      }
      lessonList.forEach((lesson) => lessons.upsert(lesson))
      catalogList.forEach((item) => catalog.insertRaw(item))
      // Տրամադրումները հղվում են տեղեկատուի լսարաններին՝ տեղադրվում են դրանցից հետո
      roomGrantList.forEach((grant) => this.deps.roomGrants.insertRaw(grant))
      if (body.settings !== undefined) settings.updatePublic(body.settings)

      const facultyIds = new Set(facultyList.map((faculty) => faculty.id))
      userFaculties.forEach(({ record, facultyId }) => {
        if (facultyId && facultyIds.has(facultyId)) users.update({ ...record, facultyId })
      })

      this.logRestore(user)
      return {
        mode: 'full' as const,
        faculties: facultyList.length,
        cohorts: cohortList.length,
        lessons: lessonList.length,
        divisions: divisionList.length,
        plans: planList.length,
        exams: examList.length,
      }
    })
    return snapshot === undefined ? result : { ...result, snapshot }
  }

  /**
   * Ջնջելուց առաջ բազայի ֆայլի պատճեն։ Առանց դրա սխալ վերականգնումը անվերադարձ
   * կկործաներ տվյալները։ Պատճենը չհաջողվելու դեպքում վերականգնումը չի սկսվում։
   */
  private snapshotDatabase(): string | undefined {
    const { db } = this.deps
    if (db.filePath === ':memory:') return undefined
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const target = `${db.filePath}.${stamp}.bak`
      copyFileSync(db.filePath, target)
      console.log(`[Backup] Նախավերականգնման պատճեն՝ ${target}`)
      return target
    } catch (error) {
      console.error('[Backup] Չհաջողվեց ստեղծել նախավերականգնման պատճեն', error)
      throw new HttpError(500, 'BACKUP_SNAPSHOT_FAILED', 'Չհաջողվեց ստեղծել պահուստային պատճեն. վերականգնումը չեղարկվեց')
    }
  }

  /** Հին տարբերակի տվյալները միաձուլվում են ընթացիկ բազայի հետ (նույն վանդակները վերագրվում են)։ */
  private importLegacy(user: AuthUser, cells: LegacyCell[]): RestoreResult {
    if (cells.length === 0) throw badRequest('Ֆայլում դասեր չեն գտնվել')
    const { db, faculties, facultiesService, cohorts, lessons, catalogService } = this.deps

    return db.transaction(() => {
      const createdFaculties = new Set<string>()
      const touchedCohorts = new Map<string, Cohort>()

      const resolveCohort = (cell: LegacyCell): Cohort => {
        let faculty = faculties.findByName(cell.facultyName)
        if (!faculty) {
          faculty = facultiesService.create({ name: cell.facultyName }, undefined, true)
          createdFaculties.add(faculty.id)
        }
        const key = `${faculty.id}|${cell.cohortName}`
        const cached = touchedCohorts.get(key)
        if (cached) return cached
        let cohort = cohorts.findByName(faculty.id, cell.cohortName)
        if (!cohort) {
          cohort = {
            id: createId(),
            facultyId: faculty.id,
            name: cell.cohortName,
            kind: /կուրս/.test(cell.cohortName) ? 'year' : 'program',
            divisionId: null,
            studyForm: 'full_time',
            sortOrder: cohorts.nextSortOrder(faculty.id),
            examSortOrder: cohorts.nextExamSortOrder(faculty.id),
            isPublished: true,
            settings: { streams: [1, 2, 3, 4].map(createStream), days: DAY_KEYS.slice(0, 5), daySlotStart: {} },
          }
          cohorts.insert(cohort)
        }
        touchedCohorts.set(key, cohort)
        return cohort
      }

      const placed = cells.map((cell) => ({ cell, cohort: resolveCohort(cell) }))
      placed.forEach(({ cell, cohort }) => this.extendGrid(cohort, cell))
      touchedCohorts.forEach((cohort) => cohorts.update(cohort))

      placed.forEach(({ cell, cohort }) => {
        const existing = lessons.findOne({ cohortId: cohort.id, day: cell.day, slot: cell.slot, streamId: cell.streamId })
        lessons.upsert({
          id: existing?.id ?? createId(),
          cohortId: cohort.id,
          day: cell.day,
          slot: cell.slot,
          streamId: cell.streamId,
          parts: cell.parts,
          updatedAt: nowIso(),
          updatedBy: user.id,
        })
        catalogService.learnFromParts(cohort.facultyId, cell.parts)
      })

      this.logRestore(user)
      return { mode: 'legacy' as const, faculties: createdFaculties.size, cohorts: touchedCohorts.size, lessons: placed.length }
    })
  }

  /** Ընդլայնում է կուրսի աղյուսակը, որպեսզի հին դասը տեղավորվի (հոսք, օր, դասաժամ)։ */
  private extendGrid(cohort: Cohort, cell: LegacyCell): void {
    const { settings } = cohort
    const streamNumber = Number(cell.streamId.replace('stream-', ''))
    for (let index = settings.streams.length + 1; index <= Math.min(streamNumber, MAX_STREAMS); index++) {
      settings.streams.push(createStream(index))
    }
    if (!settings.days.includes(cell.day)) {
      settings.days = DAY_KEYS.filter((day: DayKey) => day === cell.day || settings.days.includes(day))
    }
    if (!getCohortDaySlots(cohort, cell.day).includes(cell.slot)) {
      const currentStart: SlotKey = settings.daySlotStart[cell.day] ?? '1-2'
      if (SLOT_KEYS.indexOf(cell.slot) < SLOT_KEYS.indexOf(currentStart)) settings.daySlotStart[cell.day] = cell.slot
    }
  }

  private logRestore(user: AuthUser): void {
    this.deps.changeLog.insert({
      userId: user.id,
      userName: user.displayName,
      facultyId: null,
      cohortId: null,
      cohortName: '',
      action: 'backup.restore',
      day: '',
      slot: '',
      streamId: '',
      before: null,
      after: null,
    })
  }
}
