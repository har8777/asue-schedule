import type { PublicSettings } from '../settings/settings.types'
import { resolveAcademicYear } from '../schedule/schedule.official'
import type { Cohort } from '../schedule/schedule.types'
import { EXAM_FORM_LABELS } from './exams.constants'
import type { Exam } from './exams.types'

/**
 * Պաշտոնական քննագրաֆիկի օգնականները։ Ամբողջը կառուցված է ՀՊՏՀ-ի թղթային
 * ձևաթղթի հիման վրա՝ 16 սյունակ, խմբավորված ըստ հոսքի և խմբի։
 */

/** «1-ին կուրս» → «1-ին»։ Պաշտոնական ձևում սյունակներում միայն կարգաթիվն է։ */
export const shortOrdinal = (value: string): string =>
  value
    .replace(/\s*(կուրս|հոսք|խումբ)\s*$/u, '')
    .trim()

/** Ամսաթիվը՝ YYYY-MM-DD → DD.MM.YYYY, ինչպես թղթային ձևում։ */
export const formatOfficialDate = (value: string): string => {
  if (!value) return ''
  const [year, month, day] = value.split('-')
  return year && month && day ? `${day}.${month}.${year}` : value
}

/** «Քննություն/ստուգարք» սյունակը։ Դատարկված տողում (առանց առարկայի) տեսակը չի երևում։ */
export const examKindLabel = (exam: Exam): string =>
  !exam.subject ? '' : exam.kind === 'credit' ? 'Ստուգարք' : exam.kind === 'exam' ? 'Քննություն' : ''

export const examFormLabel = (exam: Exam): string => (exam.subject ? (EXAM_FORM_LABELS[exam.form] ?? '') : '')

/**
 * Աստիճանը՝ ենթավերնագրի համար։ Որոշվում է կուրսի և բաժնի անունից, քանի որ
 * առանձին դաշտ չկա։
 */
const degreeLabel = (cohort: Cohort, divisionName: string): string =>
  /մագ/iu.test(`${cohort.name} ${divisionName}`) ? 'ՄԱԳԻՍՏՐԱՏՈՒՐԱՅԻ' : 'ԲԱԿԱԼԱՎՐԻԱՏԻ'

interface SubtitleOptions {
  facultyName: string
  cohort: Cohort
  divisionName?: string
  settings: PublicSettings
}

/**
 * Ենթավերնագիրը՝ ճիշտ ՀՊՏՀ-ի ձևով.
 *
 *   Կառավարման ֆակուլտետի ԱՌԿԱ ԲԱԿԱԼԱՎՐԻԱՏԻ 1-ին կուրսի 2026-2027 ուստարվա
 *   1-ին կիսամյակի ստուգարքների և քննությունների, 1-ին և 2-րդ լուծարքների
 */
export const buildExamSubtitle = ({ facultyName, cohort, divisionName = '', settings }: SubtitleOptions): string => {
  const studyForm = cohort.studyForm === 'part_time' ? 'ՀԵՌԱԿԱ' : 'ԱՌԿԱ'
  const academicYear = resolveAcademicYear(settings)
  const semester = settings.activeSemester === 2 ? '2-րդ' : '1-ին'
  return [
    `${facultyName}ի`,
    studyForm,
    degreeLabel(cohort, divisionName),
    `${cohort.name}ի`,
    academicYear && `${academicYear} ուստարվա`,
    `${semester} կիսամյակի ստուգարքների և քննությունների,`,
    '1-ին և 2-րդ լուծարքների',
  ]
    .filter(Boolean)
    .join(' ')
}

/** Մեկ տողի խմբավորման բանալին՝ հոսք + խումբ։ */
const rowKey = (exam: Exam): string => `${exam.streamId ?? ''}|${exam.groupId ?? ''}`

export interface ExamRowGroup {
  key: string
  streamId: string | null
  groupId: string | null
  streamName: string
  groupName: string
  /** Ձախ միաձուլված վանդակը՝ «Կառավարում (ըստ ոլորտի), 1-ին կուրս, 1-ին հոսք, 1-ին խումբ»։ */
  programLabel: string
  exams: Exam[]
}

/** Խմբի անվանումը ծրագրի տողում՝ «1-ին» → «1-ին խումբ»։ */
const withWord = (name: string, word: string): string =>
  !name ? '' : new RegExp(word, 'u').test(name) ? name : `${name} ${word}`

/**
 * Տողերը խմբավորվում են ըստ հոսքի և խմբի՝ ճիշտ ինչպես թղթային ձևում, որտեղ
 * ձախ սյունակը միաձուլված է խմբի բոլոր տողերի վրա։ Ներսում դասավորությունը՝
 * նախ ստուգարքները, հետո քննությունները, ամեն մեկը՝ ըստ ամսաթվի։
 */
export const groupExamRows = (cohort: Cohort, exams: Exam[]): ExamRowGroup[] => {
  const streamOrder = new Map(cohort.settings.streams.map((stream, index) => [stream.id, index]))
  const groups = new Map<string, ExamRowGroup>()

  for (const exam of exams) {
    const key = rowKey(exam)
    let group = groups.get(key)
    if (!group) {
      const stream = cohort.settings.streams.find((item) => item.id === exam.streamId)
      const groupName = stream?.groups?.find((item) => item.id === exam.groupId)?.name ?? ''
      const programLabel = [
        cohort.settings.programName,
        cohort.name,
        withWord(stream?.name ?? '', 'հոսք'),
        withWord(groupName, 'խումբ'),
      ]
        .filter(Boolean)
        .join(', ')
      group = {
        key,
        streamId: exam.streamId,
        groupId: exam.groupId,
        streamName: stream?.name ?? '',
        groupName,
        programLabel,
        exams: [],
      }
      groups.set(key, group)
    }
    group.exams.push(exam)
  }

  for (const group of groups.values()) {
    group.exams.sort((a, b) => {
      // Ստուգարքները ձևում միշտ առաջինն են
      if (a.kind !== b.kind) return a.kind === 'credit' ? -1 : 1
      // Օր չունեցող (դեռ չլրացված) տողերը գնում են վերջում՝ անվան կարգով
      if (!a.date !== !b.date) return a.date ? -1 : 1
      return (
        a.date.localeCompare(b.date) ||
        a.startTime.localeCompare(b.startTime) ||
        a.subject.localeCompare(b.subject, 'hy')
      )
    })
  }

  return [...groups.values()].sort((a, b) => {
    const streamDiff = (streamOrder.get(a.streamId ?? '') ?? 99) - (streamOrder.get(b.streamId ?? '') ?? 99)
    if (streamDiff !== 0) return streamDiff
    return a.groupName.localeCompare(b.groupName, 'hy')
  })
}
