import type { Permission, UserRole } from './auth.constants.ts'

/** Մուտք գործած օգտատերը, որը guard-երը կցում են հարցմանը։ */
export interface AuthUser {
  id: string
  username: string
  displayName: string
  role: UserRole
  facultyId: string | null
  /** Բացված թույլտվությունները։ Գլխավոր ադմինի մոտ՝ բոլորը։ */
  permissions: Permission[]
}

export interface TokenPayload {
  sub: string
  role: UserRole
  /**
   * Գաղտնաբառի «կնիքը» (հեշի հեշի սկիզբը)։ Գաղտնաբառը փոխելիս այն փոխվում է,
   * և նախկինում տրված բոլոր token-ները դադարում են աշխատել։ Հին token-ներում
   * դաշտը չկա. դրանք ընդունվում են մինչև իրենց ժամկետի ավարտը։
   */
  pwd?: string
  /** Token-ի եզակի նույնացուցիչ (տե՛ս AuthService.issueToken)։ */
  jti?: string
}

export interface TokenResult {
  token: string
  expiresAt: string
}

export interface LoginResult {
  token: string
  expiresAt: string
  user: AuthUser
}
