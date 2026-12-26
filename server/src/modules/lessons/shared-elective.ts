import { isLanguageSubject, planGroupCode } from '../curriculum/curriculum.constants.ts'
import type { LessonPart } from './lessons.types.ts'

/**
 * Ընդհանուր ընտրովի դաս. վանդակի բոլոր առարկաները նույն ընտրովի խմբից են
 * (նույն «/կN» կոդով) և օտար լեզու չեն։ Այդպիսի դասը ուսանողները ընտրում են
 * բոլոր հոսքերից, ուստի այն **նույնն է կուրսի բոլոր հոսքերում** նույն օրը,
 * նույն ժամին. պահպանելիս գրվում է բոլոր հոսքերում, իսկ հոսքերի միջև նույն
 * դասախոսը կամ լսարանը բախում չէ։
 *
 * Օտար լեզուները խումբ են միայն ժամաքանակի առումով. ամեն հոսք ունի իր լեզվի
 * դասը, ուստի դրանք այս կանոնի տակ չեն ընկնում։
 *
 * Վերադարձնում է խմբի կոդը (օր.՝ «կ4») կամ `null`։
 */
export const sharedElectiveCode = (parts: LessonPart[]): string | null => {
  const subjects = parts.map((part) => part.subject).filter(Boolean)
  if (subjects.length === 0) return null
  const codes = subjects.map((subject) => planGroupCode(subject))
  const first = codes[0]
  if (!first || codes.some((code) => code !== first)) return null
  if (subjects.some((subject) => isLanguageSubject(subject))) return null
  return first
}
