export const EXAM_KINDS = ['exam', 'credit', 'consult', 'defense'] as const
export type ExamKind = (typeof EXAM_KINDS)[number]

export const EXAM_KIND_LABELS: Record<ExamKind, string> = {
  exam: 'Քննություն',
  credit: 'Ստուգարք',
  consult: 'Խորհրդատվություն',
  defense: 'Պաշտպանություն',
}

/**
 * Քննության ձևը՝ պաշտոնական քննագրաֆիկի «Քննության ձև» սյունակը։
 */
export const EXAM_FORMS = ['oral', 'written', 'computer'] as const
export type ExamForm = (typeof EXAM_FORMS)[number]

export const EXAM_FORM_LABELS: Record<ExamForm, string> = {
  oral: 'Բանավոր',
  written: 'Գրավոր',
  computer: 'Համակարգչային',
}

/** Մեկ կուրսի քննագրաֆիկի ողջամիտ վերին սահմանը։ */
export const MAX_EXAMS_PER_COHORT = 200

export const EXAM_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
export const EXAM_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
