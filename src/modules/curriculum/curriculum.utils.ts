import type { Lesson, LessonKey, LessonPart } from '../schedule/schedule.types'
import { entriesForHours, partWeight, roundEntries } from './curriculum.constants'
import type { PlanSubject } from './curriculum.types'

/** Համեմատության համար. փոքրատառ, առանց ավելորդ բացատների (սերվերի նման)։ */
const normalize = (value: string): string => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hy')

/**
 * Մասի կշիռը մուտքերով. ամբողջ դասաժամը 1 է, կեսը՝ 0,5։ Ընտրովի խումբը կեսում
 * (`half` նշանով, տե՛ս schedule/lesson-halves.ts) միասին 0,5 է։
 */
const partWeightAt = (parts: LessonPart[], index: number): number => {
  const half = parts[index]?.half
  if (!half) return partWeight(parts.length)
  return 0.5 / Math.max(1, parts.filter((part) => part.half === half && part.subject).length)
}

export interface SubjectQuota {
  subject: string
  hours: number
  /** Շաբաթական մուտքերի սահմանաչափը։ */
  limit: number
  /** Այս հոսքում արդեն լրացված մուտքերը (առանց խմբագրվող վանդակի)։ */
  used: number
  /** Խմբագրվող վանդակով ավելացող մուտքերը։ */
  added: number
  isOver: boolean
}

/**
 * Հաշվում է, թե առարկան որքան է լրացված տվյալ հոսքում և արդյոք խմբագրվող
 * վանդակը գերազանցում է ուսումնական պլանի ժամաքանակը։
 */
export const buildSubjectQuotas = (
  planSubjects: PlanSubject[],
  lessons: Lesson[],
  key: LessonKey,
  parts: LessonPart[],
): Map<string, SubjectQuota> => {
  const quotas = new Map<string, SubjectQuota>()
  if (planSubjects.length === 0) return quotas

  const limits = new Map(planSubjects.map((item) => [normalize(item.subject), item]))
  /**
   * **Ընտրովի** խմբի անդամները մեկ քվոտա ունեն. ուսանողը խմբից վերցնում է մեկ
   * տարբերակ, ուստի ցանցում խումբը զբաղեցնում է մեկ տեղ։
   *
   * Օտար լեզուները խումբ են միայն ժամաքանակի առումով. ամեն լեզու առանձին դաս է
   * իր ուսանողների համար և ցանցում իր տեղն ունի, ուստի քվոտան չի կիսվում։
   */
  const groupOfName = new Map<string, string>()
  for (const item of planSubjects) {
    if (item.group && item.isElective) groupOfName.set(normalize(item.subject), item.group)
  }
  const quotaKey = (name: string): string => groupOfName.get(name) ?? name
  const others = lessons.filter(
    (lesson) => lesson.streamId === key.streamId && !(lesson.day === key.day && lesson.slot === key.slot),
  )

  const used = new Map<string, number>()
  for (const lesson of others) {
    lesson.parts.forEach((part, index) => {
      if (!part.subject) return
      const name = quotaKey(normalize(part.subject))
      used.set(name, (used.get(name) ?? 0) + partWeightAt(lesson.parts, index))
    })
  }

  const added = new Map<string, number>()
  parts.forEach((part, index) => {
    if (!part.subject) return
    const name = quotaKey(normalize(part.subject))
    added.set(name, (added.get(name) ?? 0) + partWeightAt(parts, index))
  })

  // Խմբի անդամները ստանում են նույն քվոտան՝ ընդհանուր սահմանաչափով
  const byQuotaKey = new Map<string, SubjectQuota>()
  for (const [name, limit] of limits) {
    const key = quotaKey(name)
    const existing = byQuotaKey.get(key)
    if (existing) {
      quotas.set(name, existing)
      continue
    }
    const usedEntries = roundEntries(used.get(key) ?? 0)
    const addedEntries = roundEntries(added.get(key) ?? 0)
    const max = entriesForHours(limit.hours)
    const quota: SubjectQuota = {
      subject: limit.isElective && limit.group ? `${limit.group} խումբ` : limit.subject,
      hours: limit.hours,
      limit: max,
      used: usedEntries,
      added: addedEntries,
      isOver: roundEntries(usedEntries + addedEntries) > max + 0.001,
    }
    byQuotaKey.set(key, quota)
    quotas.set(name, quota)
  }
  return quotas
}

/** Առարկայի քվոտան ըստ անվան (նորմալացված համեմատությամբ)։ */
export const findQuota = (quotas: Map<string, SubjectQuota>, subject: string): SubjectQuota | undefined =>
  subject.trim() ? quotas.get(normalize(subject)) : undefined

/** Ընտրովի կամ լեզվի խումբ՝ պլանում մեկ տող, դասացուցակում՝ մեկ վանդակ։ */
export interface PlanGroup {
  /** Խմբի կոդը ֆայլից՝ «կ5»։ */
  code: string
  /** Ցուցադրվող անունը՝ «Ընտրովի» կամ «Օտար լեզու»։ */
  label: string
  isElective: boolean
  /** Խմբի ժամաքանակը՝ բոլոր տարբերակների համար ընդհանուր։ */
  hours: number
  members: PlanSubject[]
}

/**
 * Բաժանում է պլանի առարկաները՝ սովորական տողեր և **ընտրովի** խմբեր։ Ընտրովի
 * խմբի տարբերակները ուսանողի համար մեկ ընտրություն են, ուստի ցուցակում ցույց են
 * տրվում մեկ տողում՝ «Ընտրովի» նախածանցով։
 *
 * Օտար լեզուները խմբի մեջ չեն մտնում՝ դրանք սովորական առարկաներ են, որոնք
 * պարզապես նույն ժամաքանակն ունեն։
 */
export const groupPlanSubjects = (subjects: PlanSubject[]): { plain: PlanSubject[]; groups: PlanGroup[] } => {
  const plain: PlanSubject[] = []
  const byCode = new Map<string, PlanGroup>()
  for (const item of subjects) {
    // Օտար լեզուները սովորական առարկաներ են՝ ցուցակում իրենց տողով։ Խմբի կոդը
    // նրանց համար միայն ժամաքանակը հավասարեցնելու համար է։
    if (!item.group || !item.isElective) {
      plain.push(item)
      continue
    }
    const existing = byCode.get(item.group)
    if (existing) {
      existing.members.push(item)
      existing.hours = Math.max(existing.hours, item.hours)
      continue
    }
    byCode.set(item.group, {
      code: item.group,
      label: 'Ընտրովի',
      isElective: true,
      hours: item.hours,
      members: [item],
    })
  }
  return { plain, groups: [...byCode.values()] }
}

/** Օտար լեզուների անունները՝ լեզվի խմբերը ընտրովիներից առանձնացնելու համար։ */
const LANGUAGE_WORDS = [
  'օտար լեզու', 'անգլերեն', 'գերմաներեն', 'ֆրանսերեն', 'ռուսերեն', 'իսպաներեն',
  'իտալերեն', 'պարսկերեն', 'չինարեն', 'արաբերեն', 'թուրքերեն', 'վրացերեն',
  'հունարեն', 'լատիներեն', 'ճապոներեն', 'կորեերեն',
]

/** Խմբի կոդը առարկայի անունից՝ «Արժեթղթավորում /կ5» → «կ5»։ */
export const subjectGroupCode = (subject: string): string | null => {
  const match = subject.match(/\/\s*կ\s*(\d+)/i)
  return match ? `կ${match[1]}` : null
}

/**
 * Առարկայի «Ընտրովի» պիտակը՝ ցանկացած տեղից (դասի անունը ինքն է կրում «/կN»
 * կոդը, ուստի պլանի հասանելիություն պետք չէ)։ `null`՝ երբ առարկան ընտրովի չէ,
 * այդ թվում՝ օտար լեզուների համար։
 */
export const subjectGroupLabel = (subject: string): string | null => {
  if (!subjectGroupCode(subject)) return null
  // Օտար լեզուն սովորական առարկա է՝ վանդակում պիտակ չի ստանում
  const text = normalize(subject)
  return LANGUAGE_WORDS.some((word) => text.includes(word)) ? null : 'Ընտրովի'
}

/**
 * Ընդհանուր ընտրովի դաս. վանդակի բոլոր առարկաները նույն ընտրովի խմբից են
 * (նույն «/կN» կոդով, ոչ օտար լեզու)։ Սերվերը այդպիսի դասը գրում, փոխում և
 * ջնջում է կուրսի բոլոր հոսքերում միասին (տե՛ս server/…/shared-elective.ts)։
 */
export const sharedElectiveCode = (parts: { subject: string }[] | null | undefined): string | null => {
  const subjects = (parts ?? []).map((part) => part.subject).filter(Boolean)
  if (subjects.length === 0) return null
  const first = subjectGroupCode(subjects[0] ?? '')
  if (!first) return null
  return subjects.every((subject) => subjectGroupCode(subject) === first && subjectGroupLabel(subject) !== null)
    ? first
    : null
}

/** Առարկայի անունը՝ առանց «/կ5» կոդի։ */
export const subjectWithoutGroup = (subject: string): string =>
  subject.replace(/\s*\/\s*կ\s*\d+\s*/i, ' ').replace(/\s+/g, ' ').trim()
