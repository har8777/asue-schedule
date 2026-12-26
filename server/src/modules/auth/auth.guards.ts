import { forbidden, unauthorized } from '../../core/http/http-error.ts'
import type { RequestContext, RouteHandler } from '../../core/http/request-context.ts'
import { PERMISSIONS, USER_ROLES, type Permission, type UserRole } from './auth.constants.ts'
import type { AuthService } from './auth.service.ts'
import type { AuthUser } from './auth.types.ts'

export interface AuthGuards {
  /** Պահանջում է վավեր token։ */
  authenticate: RouteHandler
  /** Կցում է օգտատիրոջը, եթե token կա, բայց չի պահանջում։ */
  identify: RouteHandler
  /** Թույլ է տալիս միայն նշված դերերին (կանչվում է authenticate-ից հետո)։ */
  requireRoles: (...roles: UserRole[]) => RouteHandler
  /**
   * Թույլ է տալիս գլխավոր ադմինին միշտ, իսկ մնացածին՝ միայն եթե տվյալ
   * թույլտվությունը բացված է նրա հաշվում։ Ֆակուլտետի ադմինը այստեղ չի անցնում։
   */
  requirePermission: (permission: Permission) => RouteHandler
}

const readBearerToken = (ctx: RequestContext): string | null => {
  const header = ctx.req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  return header.slice(7).trim() || null
}

export const createAuthGuards = (authService: AuthService): AuthGuards => ({
  authenticate: (ctx) => {
    const token = readBearerToken(ctx)
    const user = token ? authService.resolveUser(token) : null
    if (!user) throw unauthorized('Սեսիան ավարտվել է։ Խնդրում ենք կրկին մուտք գործել։')
    ctx.user = user
  },
  identify: (ctx) => {
    const token = readBearerToken(ctx)
    ctx.user = token ? authService.resolveUser(token) : null
  },
  requireRoles:
    (...roles) =>
    (ctx) => {
      if (!ctx.user) throw unauthorized()
      if (!roles.includes(ctx.user.role)) throw forbidden()
    },
  requirePermission: (permission) => (ctx) => {
    if (!ctx.user) throw unauthorized()
    if (!hasPermission(ctx.user, permission)) throw forbidden(PERMISSION_DENIED)
  },
})

const PERMISSION_DENIED = 'Այս գործողությունը բաց չէ Ձեր հաշվի համար։ Դիմեք գլխավոր ադմինիստրատորին։'

export const requireUser = (ctx: RequestContext): AuthUser => {
  if (!ctx.user) throw unauthorized()
  return ctx.user
}

export const isSuperAdmin = (user: AuthUser | null): boolean => user?.role === USER_ROLES.SUPER_ADMIN

/**
 * Ունի՞ տվյալ թույլտվությունը։ Գլխավոր ադմինը միշտ ունի, ֆակուլտետի ադմինը՝
 * միայն «Ժամ» վանդակինը, եթե գլխավոր ադմինը բացել է (նա աշխատում է միայն իր
 * ֆակուլտետի սահմաններում)։
 */
export const hasPermission = (user: AuthUser | null, permission: Permission): boolean => {
  if (!user) return false
  if (user.role === USER_ROLES.SUPER_ADMIN) return true
  // Ֆակուլտետի ադմինին կարող է տրվել միայն «Ժամ» վանդակի թույլտվությունը
  if (user.role === USER_ROLES.ADMIN) {
    return permission === PERMISSIONS.EDIT_SLOT_LABELS && user.permissions.includes(permission)
  }
  if (user.role !== USER_ROLES.ACADEMIC_STAFF) return false
  return user.permissions.includes(permission)
}

/**
 * Տեսնո՞ւմ է ամբողջ համալսարանը՝ սևագրերով հանդերձ։ Սա **միայն տեսանելիության**
 * մասին է. ի՞նչ կարող է փոխել՝ որոշում է `hasPermission`-ը։
 */
export const hasFullScope = (user: AuthUser | null): boolean =>
  user?.role === USER_ROLES.SUPER_ADMIN || user?.role === USER_ROLES.ACADEMIC_STAFF || user?.role === USER_ROLES.PRORECTOR

export const assertPermission = (user: AuthUser | null, permission: Permission): void => {
  if (!user) throw unauthorized()
  if (!hasPermission(user, permission)) throw forbidden(PERMISSION_DENIED)
}

/** Ադմինը կարող է փոփոխել միայն իր ֆակուլտետի տվյալները։ */
export const assertFacultyAccess = (user: AuthUser | null, facultyId: string): void => {
  if (!user) throw unauthorized()
  if (user.role === USER_ROLES.SUPER_ADMIN) return
  // Ակադեմիական կազմի բաժինը ֆակուլտետի կապված չէ. նա խմբագրում է բոլորինը,
  // բայց միայն եթե այդ թույլտվությունը բացված է
  if (user.role === USER_ROLES.ACADEMIC_STAFF) {
    assertPermission(user, PERMISSIONS.EDIT_SCHEDULES)
    return
  }
  // Պրոռեկտորը ֆակուլտետի տվյալներ չի խմբագրում. նրա միակ գործը քննագրաֆիկի հաստատումն է
  if (user.role === USER_ROLES.PRORECTOR) throw forbidden(PERMISSION_DENIED)
  if (user.facultyId !== facultyId) {
    throw forbidden('Կարող եք խմբագրել միայն Ձեր ֆակուլտետի դասացուցակը')
  }
}
