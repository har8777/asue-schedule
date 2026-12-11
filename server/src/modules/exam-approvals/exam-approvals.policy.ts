import { forbidden, unauthorized } from '../../core/http/http-error.ts'
import { PERMISSIONS, USER_ROLES } from '../auth/auth.constants.ts'
import { hasFullScope, hasPermission, isSuperAdmin } from '../auth/auth.guards.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import { EXAM_FORWARD_STEPS, type ExamApprovalAction, type ExamStatus } from './exam-approvals.constants.ts'

/**
 * Ով ինչ կարող է անել քննագրաֆիկի հետ՝ ըստ շղթայի քայլի։ Բոլոր կանոնները մեկ
 * տեղում են, որ խմբագրումը, կոճակները և դիտումը երբեք չհակասեն իրար։
 */

/** Ֆակուլտետի քննագրաֆիկը լրացնողը՝ փոխդեկանը (կամ «դասացուցակ խմբագրել» թույլտվությամբ հաշիվը)։ */
export const isFacultyEditor = (user: AuthUser | null, facultyId: string): boolean => {
  if (!user) return false
  if (isSuperAdmin(user)) return true
  if (user.role === USER_ROLES.ACADEMIC_STAFF) return hasPermission(user, PERMISSIONS.EDIT_SCHEDULES)
  return user.role === USER_ROLES.ADMIN && user.facultyId === facultyId
}

/** Ակադեմիական կազմի սպասարկման բաժնի պետի քայլը։ */
export const isExamReviewer = (user: AuthUser | null): boolean => hasPermission(user, PERMISSIONS.REVIEW_EXAMS)

/** Պրոռեկտորի քայլը։ */
export const isProrector = (user: AuthUser | null): boolean =>
  isSuperAdmin(user) || user?.role === USER_ROLES.PRORECTOR

/**
 * Կարո՞ղ է խմբագրել քննագրաֆիկի տողերը։ Լրացման ընթացքում՝ փոխդեկանը, նրա
 * հաստատումից հետո՝ միայն այն ստուգողը, ում մոտ է հիմա քննագրաֆիկը. նա կարող
 * է սխալը ուղղել ինքը՝ առանց հետ ուղարկելու։ Հաստատված և հրապարակված
 * քննագրաֆիկը փոխում է միայն գլխավոր ադմինը։
 */
export const canEditExams = (user: AuthUser | null, facultyId: string, status: ExamStatus): boolean => {
  if (!user) return false
  if (isSuperAdmin(user)) return true
  if (status === 'draft') return isFacultyEditor(user, facultyId)
  if (status === 'submitted') return isExamReviewer(user)
  if (status === 'reviewed') return user.role === USER_ROLES.PRORECTOR
  return false
}

export const assertCanEditExams = (user: AuthUser | null, facultyId: string, status: ExamStatus): void => {
  if (!user) throw unauthorized()
  if (canEditExams(user, facultyId, status)) return
  if (status === 'draft') throw forbidden('Կարող եք խմբագրել միայն Ձեր ֆակուլտետի քննագրաֆիկը')
  throw forbidden(
    isFacultyEditor(user, facultyId)
      ? 'Քննագրաֆիկը հաստատված է և ուղարկված ստուգման, ուստի խմբագրումը փակ է։ Փոփոխության համար խնդրեք թույլտվություն ակադեմիական կազմի սպասարկման բաժնի պետից։'
      : 'Քննագրաֆիկը այս քայլում փոխել չեք կարող։',
  )
}

/** Կարո՞ղ է կատարել գործողությունը տվյալ կարգավիճակում։ */
export const canPerform = (user: AuthUser | null, facultyId: string, status: ExamStatus, action: ExamApprovalAction): boolean => {
  if (!user) return false
  switch (action) {
    case 'submit':
      return status === EXAM_FORWARD_STEPS.submit.from && isFacultyEditor(user, facultyId)
    case 'review':
      return status === EXAM_FORWARD_STEPS.review.from && isExamReviewer(user)
    case 'approve':
      return status === EXAM_FORWARD_STEPS.approve.from && isProrector(user)
    case 'publish':
      // Հրապարակում է միայն գլխավոր ադմինը
      return status === EXAM_FORWARD_STEPS.publish.from && isSuperAdmin(user)
    case 'return':
      if (status === 'draft') return false
      if (isSuperAdmin(user)) return true
      // Հրապարակվածը հետ է բերում միայն գլխավոր ադմինը
      if (status === 'published') return false
      // Բաժնի պետը խմբագրումը բացում է ցանկացած քայլում, պրոռեկտորը՝ իր քայլում
      return isExamReviewer(user) || (status === 'reviewed' && user.role === USER_ROLES.PRORECTOR)
    case 'request':
      // Խնդրում է նա, ում համար խմբագրումը փակ է
      return status !== 'draft' && isFacultyEditor(user, facultyId) && !canEditExams(user, facultyId, status)
  }
}

/**
 * Տեսնո՞ւմ է քննագրաֆիկը։ Մինչև հրապարակումը այն փակ է դրսի դիտողների համար.
 * տեսնում են միայն ֆակուլտետի աշխատողը և համալսարանական մակարդակի հաշիվները։
 */
export const canViewExams = (user: AuthUser | null, facultyId: string, status: ExamStatus): boolean =>
  status === 'published' || hasFullScope(user) || (user?.role === USER_ROLES.ADMIN && user.facultyId === facultyId)
