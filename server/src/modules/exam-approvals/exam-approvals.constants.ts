/**
 * Քննագրաֆիկի հաստատման շղթան.
 *
 *   draft      փոխդեկանը լրացնում է
 *   submitted  փոխդեկանը հաստատել է → ստուգում է ակադեմիական կազմի սպասարկման բաժնի պետը
 *   reviewed   բաժնի պետը հաստատել է → ստուգում է պրոռեկտորը
 *   approved   պրոռեկտորը հաստատել է → սպասում է գլխավոր ադմինի հրապարակմանը
 *   published  հրապարակված է՝ տեսանելի բոլորին, ինչպես դասացուցակը
 *
 * Կարգավիճակը պահվում է **ամեն կուրսի համար**։ Երբ ֆակուլտետը հաստատվում է
 * ամբողջությամբ, գործողությունը պարզապես կիրառվում է նրա բոլոր կուրսերին միասին։
 */
export const EXAM_STATUSES = ['draft', 'submitted', 'reviewed', 'approved', 'published'] as const
export type ExamStatus = (typeof EXAM_STATUSES)[number]

export const EXAM_STATUS_LABELS: Record<ExamStatus, string> = {
  draft: 'Լրացվում է',
  submitted: 'Սպասում է բաժնի պետի հաստատմանը',
  reviewed: 'Սպասում է պրոռեկտորի հաստատմանը',
  approved: 'Սպասում է հրապարակմանը',
  published: 'Հրապարակված է',
}

/**
 * Շղթայի գործողությունները։
 *
 * - `submit`   փոխդեկանի «Հաստատել»-ը (draft → submitted)
 * - `review`   բաժնի պետի «Հաստատել»-ը (submitted → reviewed)
 * - `approve`  պրոռեկտորի «Հաստատել»-ը (reviewed → approved)
 * - `publish`  գլխավոր ադմինի «Հրապարակել»-ը (approved → published)
 * - `return`   վերադարձ փոխդեկանին՝ ուղղելու (ցանկացած քայլից → draft). տվյալները չեն կորչում
 * - `request`  փոխդեկանի խնդրանքը՝ բացել խմբագրումը (կարգավիճակը չի փոխվում)
 */
export const EXAM_APPROVAL_ACTIONS = ['submit', 'review', 'approve', 'publish', 'return', 'request'] as const
export type ExamApprovalAction = (typeof EXAM_APPROVAL_ACTIONS)[number]

/** Առաջ տանող գործողությունները՝ որ քայլից որ քայլ։ */
export const EXAM_FORWARD_STEPS: Record<'submit' | 'review' | 'approve' | 'publish', { from: ExamStatus; to: ExamStatus }> = {
  submit: { from: 'draft', to: 'submitted' },
  review: { from: 'submitted', to: 'reviewed' },
  approve: { from: 'reviewed', to: 'approved' },
  publish: { from: 'approved', to: 'published' },
}

export const MAX_APPROVAL_NOTE = 500
/** Պատմության քանի վերջին գրառում է վերադարձվում։ */
export const APPROVAL_HISTORY_LIMIT = 30
