import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { configureHttpAuth } from '../common/http/http-client'
import { FULL_SCOPE_ROLES, USER_ROLES, type Permission, type UserRole } from './auth.constants'
import { authRequests } from './auth.requests'
import { authStorage } from './auth.storage'
import type { AuthSession, AuthUser, LoginPayload } from './auth.types'

interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  /** true, մինչև պահպանված սեսիան ստուգվի սերվերում։ */
  isInitializing: boolean
  isSuperAdmin: boolean
  /**
   * Տեսնո՞ւմ է ամբողջ համալսարանը՝ սևագրերով հանդերձ (գլխավոր ադմին կամ
   * ակադեմիական կազմի բաժին)։ Սա **տեսանելիության** մասին է, ոչ թե իրավունքի։
   */
  hasFullScope: boolean
  /** Բացվա՞ծ է տվյալ գործողությունը։ Գլխավոր ադմինի մոտ՝ միշտ այո։ */
  can: (permission: Permission) => boolean
  hasRole: (...roles: UserRole[]) => boolean
  /** Արդյոք օգտատերը կարող է խմբագրել տվյալ ֆակուլտետի դասացուցակը։ */
  canEditFaculty: (facultyId: string | null | undefined) => boolean
  login: (payload: LoginPayload) => Promise<AuthUser>
  /** Փոխում է միայն token-ը (օր.՝ գաղտնաբառը փոխելուց հետո), օգտատերը մնում է մուտք գործած։ */
  replaceToken: (token: string, expiresAt: string) => void
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<AuthSession | null>(() => authStorage.read())
  const [isInitializing, setIsInitializing] = useState(() => authStorage.read() !== null)
  const sessionRef = useRef(session)
  sessionRef.current = session

  // Միայն տեղային մաքրում (օր.՝ սերվերը 401 է տվել. token-ն արդեն անվավեր է)
  const clearSession = useCallback(() => {
    authStorage.clear()
    sessionRef.current = null
    setSession(null)
  }, [])

  // «Ելք». սեսիան փակվում է անմիջապես, իսկ token-ը չեղարկվում է նաև սերվերում,
  // որ պատճենված լինելու դեպքում այլևս չաշխատի։ Ցանցի սխալը ելքին չի խանգարում։
  const logout = useCallback(() => {
    const token = sessionRef.current?.token
    clearSession()
    if (token) void authRequests.logout(token).catch(() => undefined)
  }, [clearSession])

  // http-client-ը token-ը ստանում է այստեղից, իսկ 401-ի դեպքում սեսիան փակվում է։
  // Կարգավորվում է համաժամ (render-ի ընթացքում մեկ անգամ), որպեսզի ներդրված
  // կոմպոնենտների առաջին հարցումներն էլ արդեն ունենան token։
  const isHttpConfigured = useRef(false)
  if (!isHttpConfigured.current) {
    configureHttpAuth(() => sessionRef.current?.token ?? null, clearSession)
    isHttpConfigured.current = true
  }

  // Պահպանված սեսիայի ստուգում և օգտատիրոջ թարմ տվյալների ստացում (օր.՝ եթե դերը փոխվել է)
  useEffect(() => {
    if (!sessionRef.current) return
    authRequests
      .me()
      .then((user) =>
        setSession((current) => {
          if (!current) return current
          const next = { ...current, user }
          authStorage.write(next)
          return next
        }),
      )
      .catch(() => undefined)
      .finally(() => setIsInitializing(false))
  }, [])

  const login = useCallback(async (payload: LoginPayload) => {
    const nextSession = await authRequests.login(payload)
    authStorage.write(nextSession)
    sessionRef.current = nextSession
    setSession(nextSession)
    return nextSession.user
  }, [])

  const replaceToken = useCallback((token: string, expiresAt: string) => {
    const current = sessionRef.current
    if (!current) return
    const next = { ...current, token, expiresAt }
    authStorage.write(next)
    sessionRef.current = next
    setSession(next)
  }, [])

  const value = useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null
    const hasRole = (...roles: UserRole[]) => Boolean(user && roles.includes(user.role))
    return {
      user,
      isAuthenticated: user !== null,
      isInitializing,
      isSuperAdmin: user?.role === USER_ROLES.SUPER_ADMIN,
      hasFullScope: Boolean(user && FULL_SCOPE_ROLES.includes(user.role)),
      can: (permission) =>
        user?.role === USER_ROLES.SUPER_ADMIN || Boolean(user?.permissions?.includes(permission)),
      hasRole,
      canEditFaculty: (facultyId) =>
        Boolean(
          user &&
            facultyId &&
            (user.role === USER_ROLES.SUPER_ADMIN ||
              (user.role === USER_ROLES.ACADEMIC_STAFF && Boolean(user.permissions?.includes('EDIT_SCHEDULES'))) ||
              user.facultyId === facultyId),
        ),
      login,
      replaceToken,
      logout,
    }
  }, [session, isInitializing, login, replaceToken, logout])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth-ը պետք է օգտագործվի AuthProvider-ի ներսում')
  return context
}
