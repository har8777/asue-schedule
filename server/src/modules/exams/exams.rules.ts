import type { Cohort } from '../cohorts/cohorts.types.ts'
import { looseSubjectKey } from './exams.plan.ts'
import type { Exam } from './exams.types.ts'

/**
 * Առկա բակալավրիատի քննագրաֆիկի կանոնները՝ մեկ տեղում։
 *
 * Այստեղ միայն «մաքուր» կանոններն են (առանց բազայի). թե երբ են դրանք
 * ստուգվում, որոշում է `ExamsService`-ը։
 */

/** Քննությունների միջև հանգստի օրերի նվազագույն քանակը։ */
export const EXAM_REST_DAYS = 1
/** Նույն խմբի ստուգարքների սկզբի ժամերի նվազագույն տարբերությունը՝ րոպեներով։ */
export const CREDIT_GAP_MINUTES = 30

/**
 * Կանոնները վերաբերում են **առկա բակալավրիատին**։ Հեռակա կուրսը որոշվում է
 * ուսուցման ձևով, մագիստրատուրան՝ կուրսի կամ նրա բաժնի անվանումով
 * («Երեկոյան մագիստրատուրա»), ինչպես պաշտոնական վերնագրում։
 */
export const isFullTimeBachelor = (cohort: Pick<Cohort, 'name' | 'studyForm'>, divisionName: string): boolean =>
  cohort.studyForm === 'full_time' && !/մագ/iu.test(`${cohort.name} ${divisionName}`)

type ExamUnit = Pick<Exam, 'streamId' | 'groupId'>

/**
 * Երկու տողը **նույն ուսանողների՞ն** են վերաբերում (նույն կուրսի ներսում)։
 * Առանց խմբի տողը հոսքի բոլոր խմբերինն է, առանց հոսքի տողը՝ ամբողջ կուրսինը։
 */
export const sharesStudents = (a: ExamUnit, b: ExamUnit): boolean => {
  if (!a.streamId || !b.streamId) return true
  if (a.streamId !== b.streamId) return false
  return !a.groupId || !b.groupId || a.groupId === b.groupId
}

/** Նույն հոսքը (նրա բոլոր խմբերով). առանց հոսքի տողը կուրսի բոլոր հոսքերինն է։ */
export const inSameStream = (a: Pick<Exam, 'cohortId' | 'streamId'>, b: Pick<Exam, 'cohortId' | 'streamId'>): boolean =>
  a.cohortId === b.cohortId && (!a.streamId || !b.streamId || a.streamId === b.streamId)

/**
 * «Դասախոս» և «Սեմինարավար» սյունակները՝ հոսքի խմբի համար։ `names`-ը առարկան
 * հոսքում դասավանդողներն են՝ դասացուցակի կարգով (Ա, Բ, Գ…)։
 *
 * - **Դասախոսը միշտ Ա-ն է**՝ հոսքի բոլոր խմբերում։
 * - Սեմինարավարները մնացածներն են (Բ, Գ…)՝ հերթով ըստ խմբերի։ Երբ նրանք
 *   խմբերից քիչ են, առաջին խմբ(եր)ի սեմինարավարը նույնպես Ա-ն է.
 *     Ա, Բ     → 1-ին խումբ՝ Ա / Ա, 2-րդ խումբ՝ Ա / Բ
 *     Ա, Բ, Գ  → 1-ին խումբ՝ Ա / Բ, 2-րդ խումբ՝ Ա / Գ
 *     Ա        → բոլոր խմբերում՝ Ա / Ա
 *
 * `groupCount = 0`՝ խմբերի չբաժանված հոսքի ընդհանուր տողը (մեկ խմբի պես)։
 */
export const groupStaff = (names: string[], groupIndex: number, groupCount: number): Pick<Exam, 'lecturer' | 'assistant'> => {
  const lecturer = names[0] ?? ''
  const count = Math.max(groupCount, 1)
  const leaders = names.slice(1)
  const padded = [...Array<string>(Math.max(count - leaders.length, 0)).fill(lecturer), ...leaders]
  const index = Math.min(Math.max(groupIndex, 0), padded.length - 1)
  return { lecturer, assistant: padded[index] ?? lecturer }
}

/**
 * Ընտրովի առարկայի սյունակները. դասավանդողները գրվում են **դասացուցակի
 * հերթականությամբ**՝ առաջինը «Դասախոս», երկրորդը «Սեմինարավար», երրորդը
 * հաջորդ «Սեմինարավար»։ Խմբից կախված չէ. ընտրովին ընդհանուր է բոլոր խմբերի համար։
 */
export const electiveStaff = (names: string[]): Pick<Exam, 'lecturer' | 'assistant' | 'assistant2'> => {
  const lecturer = names[0] ?? ''
  return { lecturer, assistant: names[1] ?? lecturer, assistant2: names[2] ?? '' }
}

/**
 * Ընտրովիի նշումները պաշտոնական քննագրաֆիկի առարկաների անուններում.
 * «(ընտրովի)», «(ընտրովի հոսք 1)», «(ընտրովի-1)», «(ընտ.հ2)» և «/Ը/»։
 */
const ELECTIVE_MARK = /ընտրովի|\(\s*ընտ[.․]|\/\s*Ը\s*\//iu

/**
 * Առարկայի ընտրովի խումբը. `null`՝ սովորական առարկա, «կ5»՝ պլանից կամ
 * դասացուցակից հայտնի խումբ, դատարկ տող՝ ընտրովի է, բայց խումբը հայտնի չէ։
 *
 * Պաշտոնական ֆայլից ներմուծված տողերում խմբի կոդ չկա. այնտեղ ընտրովին նշվում
 * է հենց անվան մեջ՝ «Հարկային վարչարարություն (ընտրովի)»։
 *
 * @param electives առարկայի բանալի → խմբի կոդ (կուրսի պլանից և դասացուցակից)
 */
export const electiveGroupOf = (electives: ReadonlyMap<string, string>, subject: string): string | null => {
  const known = electives.get(looseSubjectKey(subject))
  if (known) return known
  return ELECTIVE_MARK.test(subject) ? '' : null
}

/**
 * Երկու տողը **նույն ստուգո՞ւմն** են ուսանողի համար. նույն առարկան (հոսքի
 * մյուս խմբի տողը) կամ նույն ընտրովի խմբի տարբերակները, որոնցից ուսանողը
 * հանձնում է մեկը, և որոնք նշանակվում են նույն օրը նույն ժամին։ Անհայտ խմբով
 * ընտրովին համարվում է մյուս ընտրովիների տարբերակ։
 */
export const isSameAssessment = (electives: ReadonlyMap<string, string>, a: string, b: string): boolean => {
  if (looseSubjectKey(a) === looseSubjectKey(b)) return true
  const groupA = electiveGroupOf(electives, a)
  const groupB = electiveGroupOf(electives, b)
  return groupA !== null && groupB !== null && (groupA === '' || groupB === '' || groupA === groupB)
}

/** HH:MM → րոպեներ՝ օրվա սկզբից։ */
export const minutesOf = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number)
  return (hours ?? 0) * 60 + (minutes ?? 0)
}
