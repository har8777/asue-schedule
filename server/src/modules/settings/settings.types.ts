import type { PlanSemester } from '../curriculum/curriculum.constants.ts'
import type { SlotKey, SlotTime } from '../schedule-config/schedule-config.constants.ts'

/**
 * Համալսարանի պաշտոնյա՝ անուն և պաշտոն։ Ցուցակը վարվում է «Կարգավորումներ»
 * բաժնից, որպեսզի պաշտոնների փոփոխությունը մեկ տեղից արվի։ Օգտատեր ստեղծելիս
 * անունը գրելուց հետո պաշտոնը լրացվում է հենց այս ցուցակից։
 */
export interface Official {
  name: string
  position: string
}

/** Համալսարանի ընդհանուր կարգավորումներ, որոնք տեսանելի են բոլորին։ */
export interface PublicSettings {
  universityName: string
  semesterLabel: string
  /**
   * Ընթացիկ կիսամյակը՝ 1 կամ 2։ Ուսումնական պլանը պահում է երկուսն էլ, իսկ
   * դասացուցակ կազմելիս առաջարկվում են միայն այս կիսամյակի առարկաները։
   */
  activeSemester: PlanSemester
  /** Կիսամյակի առաջին երկուշաբթին (YYYY-MM-DD)՝ օրացույցի (.ics) արտահանման համար։ */
  semesterStartDate: string | null
  weeksCount: number
  /** Ուսումնական տարին, օր.՝ «2026-2027»։ Դատարկի դեպքում հաշվվում է կիսամյակի սկզբից։ */
  academicYear: string
  /** Պաշտոնական ձևի վերնագրի մակագրությունները և ստորագրությունները։ */
  approverTitle: string
  approverName: string
  approvalDate: string
  /**
   * Ստորագրության առաջին տողը՝ **բոլոր** դասացուցակների տակ (առկա, հեռակա,
   * մագիստրատուրա)՝ ինչպես պաշտոնական թղթային նմուշում։ Երկրորդ տողը ֆակուլտետի
   * դեկանն է՝ `faculties.dean`-ից։
   */
  partTimeHeadLabel: string
  partTimeHeadName: string
  /**
   * Ստորագրությունների և կնիքի պատկերները՝ data URL (png/jpeg/webp, SVG՝ ոչ)։
   * Դատարկ տողը նշանակում է, որ պատկեր դրված չէ։
   */
  logo: string
  approverSignature: string
  partTimeHeadSignature: string
  seal: string
  /**
   * Ցուցադրե՞լ լոգոն դասացուցակի փաստաթղթի վերևի ձախ անկյունում։ Նախնականը **ոչ** է.
   * լոգոն պահվում է, բայց չի երևում, քանի դեռ գլխավոր ադմինը դիտմամբ չի միացրել։
   */
  showLogo: boolean
  /**
   * Ցուցադրե՞լ ստորագրություններն ու կնիքը փաստաթղթում։ Նախնականը **ոչ** է,
   * որպեսզի դեռ չհաստատված դասացուցակը պատահաբար կնիքով դուրս չգա։
   */
  showSignatures: boolean
  /** Ցուցադրե՞լ հաստատողի ստորագրությունը (երբ ընդհանուր ցուցադրումը միացված է)։ */
  showApproverSignature: boolean
  /** Ցուցադրե՞լ ակադեմիական կազմի բաժնի պետի ստորագրությունը։ */
  showPartTimeHeadSignature: boolean
  /** Ցուցադրե՞լ ֆակուլտետի դեկանի ստորագրությունը։ */
  showDeanSignature: boolean
  slotTimes: Record<SlotKey, SlotTime>
  /** Հիմնական պաշտոնյաները՝ անուն + պաշտոն։ */
  officials: Official[]
}
