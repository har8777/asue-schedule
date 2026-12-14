import { httpClient } from '../common/http/http-client'
import type { AuthSession, AuthUser, ChangePasswordPayload, LoginPayload } from './auth.types'

export const authRequests = {
  login: async (payload: LoginPayload): Promise<AuthSession> =>
    (await httpClient.post<AuthSession>('/auth/login', payload)).data,

  me: async (): Promise<AuthUser> => (await httpClient.get<AuthUser>('/auth/me')).data,

  /** Գաղտնաբառը փոխելուց հետո հին token-ները չեն գործում. սերվերը տալիս է նորը։ */
  changePassword: async (payload: ChangePasswordPayload): Promise<{ token?: string; expiresAt?: string } | undefined> =>
    (await httpClient.post<{ token?: string; expiresAt?: string } | undefined>('/auth/change-password', payload)).data,
}
