import type { LessonPart } from '../schedule/schedule.types'

export type ChangeLogAction =
  | 'lesson.save'
  | 'lesson.delete'
  | 'cohort.clear'
  | 'cohort.settings'
  | 'plan.publish'
  | 'plan.import'
  | 'faculty.clear'
  | 'schedule.clear-all'
  | 'backup.restore'
  | 'backup.restore-database'
  | 'exam.create'
  | 'exam.update'
  | 'exam.delete'
  | 'exam.import'
  | 'exam.clear'

export const CHANGE_LOG_ACTION_LABELS: Record<ChangeLogAction, string> = {
  'lesson.save': 'Դասի փոփոխություն',
  'lesson.delete': 'Դասը ջնջվեց',
  'cohort.clear': 'Կուրսի դասացուցակը մաքրվեց',
  'cohort.settings': 'Կուրսի կառուցվածքը փոխվեց',
  'plan.publish': 'Ուսումնական պլանը հաստատվեց',
  'plan.import': 'Դասընթացները ներմուծվեցին Excel-ից',
  'faculty.clear': 'Ֆակուլտետի դասացուցակը մաքրվեց',
  'schedule.clear-all': 'Ամբողջ դասացուցակը մաքրվեց',
  'backup.restore': 'Վերականգնում պահուստից',
  'backup.restore-database': 'Կայքի ամբողջական պատճենի վերականգնում',
  'exam.create': 'Քննություն ավելացվեց',
  'exam.update': 'Քննությունը փոփոխվեց',
  'exam.delete': 'Քննությունը ջնջվեց',
  'exam.import': 'Քննագրաֆիկը ներմուծվեց',
  'exam.clear': 'Քննագրաֆիկը մաքրվեց',
}

export interface ChangeLogEntry {
  id: string
  createdAt: string
  userId: string | null
  userName: string
  facultyId: string | null
  cohortId: string | null
  cohortName: string
  action: ChangeLogAction
  day: string
  slot: string
  streamId: string
  before: LessonPart[] | null
  after: LessonPart[] | null
}
