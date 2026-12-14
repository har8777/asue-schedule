export const EXAM_KINDS = ['exam', 'credit', 'consult', 'defense'] as const
export type ExamKind = (typeof EXAM_KINDS)[number]

export const EXAM_KIND_LABELS: Record<ExamKind, string> = {
  exam: 'Քննություն',
  credit: 'Ստուգարք',
  consult: 'Խորհրդատվություն',
  defense: 'Պաշտպանություն',
}

/** Տեսակի գույնը՝ ցուցակում և տպագրության մեջ տարբերելու համար։ */
export const EXAM_KIND_BADGE_CLASSES: Record<ExamKind, string> = {
  exam: 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-100',
  credit: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-100',
  consult: 'bg-sky-50 text-sky-700 dark:bg-sky-900/40 dark:text-sky-100',
  defense: 'bg-amber-50 text-amber-800 dark:bg-amber-900/40 dark:text-amber-100',
}

/** Քննության ձևը՝ պաշտոնական քննագրաֆիկի «Քննության ձև» սյունակը։ */
export const EXAM_FORMS = ['oral', 'written', 'computer'] as const
export type ExamForm = (typeof EXAM_FORMS)[number]

export const EXAM_FORM_LABELS: Record<ExamForm, string> = {
  oral: 'Բանավոր',
  written: 'Գրավոր',
  computer: 'Համակարգչային',
}

/** Սերվերի նույն սահմանաչափը՝ ձևում նախապես զգուշացնելու համար։ */
export const MAX_EXAMS_PER_COHORT = 200
