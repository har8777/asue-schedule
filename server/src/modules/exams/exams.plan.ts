import { normalizeName } from '../../core/utils/id.ts'
import { isLanguageSubject, planGroupCode, subjectWithoutGroup } from '../curriculum/curriculum.constants.ts'

/**
 * Ուսումնական պլանի և քննագրաֆիկի կապի կանոնները՝ մեկ տեղում։
 *
 * Պլանում առարկան գրվում է ֆայլի ձևով («Մասնագիտական օտար լեզու - 1
 * (Անգլերեն) /կ7»), իսկ պաշտոնական քննագրաֆիկում՝ առանց տեխնիկական նշումների
 * («Մասնագիտական օտար լեզու-1»)։ Այստեղ է որոշվում, թե պլանի որ տողը
 * քննագրաֆիկի որ առարկան է։
 */

/** Համեմատության բանալի՝ առանց բացատների և կետադրության («Ռուսաց լեզու -1» = «Ռուսաց լեզու-1»)։ */
export const looseSubjectKey = (subject: string): string => normalizeName(subject).replace(/[\s\-–—.,]/g, '')

/**
 * Առարկայի անունը քննագրաֆիկում։
 *
 * - Խմբի կոդը («/կ7») պլանի ֆայլի տեխնիկական նշում է՝ հանվում է։
 * - Օտար լեզվի տարբերակները (անգլերեն, գերմաներեն, ֆրանսերեն) քննագրաֆիկում
 *   **մեկ առարկա** են, ուստի փակագծի լեզուն նույնպես հանվում է։
 */
export const examSubjectName = (planSubject: string): string => {
  const name = subjectWithoutGroup(planSubject)
  if (!planGroupCode(planSubject) || !isLanguageSubject(planSubject)) return name
  const base = name
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return base || name
}

/** Պլանի առարկայի բանալին քննագրաֆիկում։ */
export const examSubjectKey = (planSubject: string): string => looseSubjectKey(examSubjectName(planSubject))

/** Պլանից հանված առարկաները. կային նախորդ ցուցակում, չկան նորում։ */
export const removedPlanSubjects = (previous: string[], next: string[]): string[] => {
  const kept = new Set(next.map(examSubjectKey))
  const seen = new Set<string>()
  const removed: string[] = []
  for (const subject of previous) {
    const key = examSubjectKey(subject)
    if (!key || kept.has(key) || seen.has(key)) continue
    seen.add(key)
    removed.push(examSubjectName(subject))
  }
  return removed
}
