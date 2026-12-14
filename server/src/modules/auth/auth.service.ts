import { createHash, randomBytes } from 'node:crypto'
import { badRequest, tooManyRequests, unauthorized } from '../../core/http/http-error.ts'
import type { JwtService } from '../../core/security/jwt.ts'
import { passwordHasher } from '../../core/security/password-hasher.ts'
import { RateLimiter } from '../../core/security/rate-limiter.ts'
import { nowIso } from '../../core/utils/id.ts'
import type { UsersRepository } from '../users/users.repository.ts'
import type { UsersService } from '../users/users.service.ts'
import type { UserRecord } from '../users/users.types.ts'
import { AUTH_CONSTANTS, PERMISSION_VALUES, USER_ROLES } from './auth.constants.ts'
import type { AuthUser, LoginResult, TokenPayload, TokenResult } from './auth.types.ts'
import type { RevokedTokensRepository } from './revoked-tokens.repository.ts'

/**
 * Պրոքսիի (nginx, Tailscale) հետևում առանց TRUST_PROXY-ի բոլոր այցելուները
 * երևում են այս հասցեներով. IP-սահմանը նրանց վրա կիրառելը մեկ հարձակվողին
 * թույլ կտար փակել մուտքը ամբողջ կայքի համար։
 */
const isLoopback = (ip: string): boolean => ip === '::1' || ip.startsWith('127.') || ip.startsWith('::ffff:127.')

const toAuthUser = (user: UserRecord): AuthUser => ({
  id: user.id,
  username: user.username,
  displayName: user.displayName,
  role: user.role,
  facultyId: user.facultyId,
  // Գլխավոր ադմինը միշտ ունի բոլոր թույլտվությունները՝ անկախ պահվածից
  permissions: user.role === USER_ROLES.SUPER_ADMIN ? [...PERMISSION_VALUES] : user.permissions,
})

/**
 * Գոյություն չունեցող մուտքանվան դեպքում ստուգվում է այս կեղծ հեշը։ Առանց դրա
 * պատասխանի ժամանակը կբացահայտեր՝ հաշիվը կա՞, թե ոչ (scrypt-ը տասնյակ
 * միլիվայրկյան է տևում, իսկ «չկա»-ն վերադառնում էր ակնթարթորեն)։
 */
const DUMMY_HASH = 'scrypt$YWFhYWFhYWFhYWFhYWFhYQ==$' + 'A'.repeat(88)

/**
 * Գաղտնաբառի կնիքը token-ի համար։ Հեշը ինքը token-ում չի դրվում (token-ը
 * բրաուզերում է), միայն դրանից ստացված կարճ, անդարձելի արժեքը։
 */
const passwordStamp = (passwordHash: string): string =>
  createHash('sha256').update(passwordHash).digest('base64url').slice(0, 16)

export class AuthService {
  private readonly users: UsersRepository
  private readonly usersService: UsersService
  private readonly jwt: JwtService
  private readonly limiter = new RateLimiter(AUTH_CONSTANTS.LOGIN_ATTEMPTS_LIMIT, AUTH_CONSTANTS.LOGIN_WINDOW_MS)
  /** Գաղտնաբառի փոփոխությունը նույնպես գաղտնաբառ է ստուգում՝ ուրեմն սահմանաչափ պետք է։ */
  private readonly passwordChangeLimiter = new RateLimiter(
    AUTH_CONSTANTS.LOGIN_ATTEMPTS_LIMIT,
    AUTH_CONSTANTS.LOGIN_WINDOW_MS,
  )
  /** Անհաջող մուտքերը ըստ IP-ի (հաշվվում են միայն սխալները)։ */
  private readonly ipFailures = new RateLimiter(AUTH_CONSTANTS.LOGIN_IP_FAILURES_LIMIT, AUTH_CONSTANTS.LOGIN_WINDOW_MS)

  private readonly revokedTokens: RevokedTokensRepository | null

  constructor(
    users: UsersRepository,
    usersService: UsersService,
    jwt: JwtService,
    revokedTokens: RevokedTokensRepository | null = null,
  ) {
    this.users = users
    this.usersService = usersService
    this.jwt = jwt
    this.revokedTokens = revokedTokens
  }

  async login(username: string, password: string, ip: string): Promise<LoginResult> {
    const normalized = username.toLowerCase()
    // Երկու հաշվիչ՝ ըստ զույգի (ip + մուտքանուն) և ըստ մուտքանվան։ Երկրորդը թույլ չի
    // տալիս շրջանցել սահմանաչափը՝ փոխելով IP-ն (օր.՝ կեղծ X-Forwarded-For-ով)։
    const pairKey = `pair:${ip}:${normalized}`
    const usernameKey = `user:${normalized}`
    const ipKey = isLoopback(ip) ? null : `ip:${ip}`
    if (ipKey && this.ipFailures.isLimited(ipKey)) {
      console.warn(`[Auth] Մուտքը արգելափակված է IP-ի համար. ip=${ip} username=${normalized}`)
      throw tooManyRequests('Չափազանց շատ անհաջող փորձեր։ Փորձեք մի քանի րոպե անց։')
    }
    if (!this.limiter.consume(pairKey) || !this.limiter.consume(usernameKey)) {
      console.warn(`[Auth] Մուտքը արգելափակված է շատ սխալ փորձերի պատճառով. ip=${ip} username=${normalized}`)
      throw tooManyRequests('Չափազանց շատ անհաջող փորձեր։ Փորձեք մի քանի րոպե անց։')
    }

    const user = this.users.findByUsername(username)
    // Հեշավորումը կատարվում է միշտ՝ նույնիսկ երբ հաշիվը չկա, որպեսզի պատասխանի
    // ժամանակով հնարավոր չլինի պարզել գոյություն ունեցող մուտքանունները
    const isValid = await passwordHasher.verify(password, user?.passwordHash ?? DUMMY_HASH)
    if (!user || !isValid || !user.isActive) {
      if (ipKey) this.ipFailures.consume(ipKey)
      throw unauthorized('Սխալ մուտքանուն կամ գաղտնաբառ')
    }

    this.limiter.reset(pairKey)
    this.limiter.reset(usernameKey)
    return { ...this.issueToken(user), user: toAuthUser(user) }
  }

  private issueToken(user: UserRecord): TokenResult {
    // jti-ն տարբերում է նույն վայրկյանին տրված token-ները. առանց դրա երկու սարքի
    // մուտքը կստանար նույն token-ը, և մեկի ելքը կփակեր մյուսին էլ
    return this.jwt.sign<TokenPayload>({
      sub: user.id,
      role: user.role,
      pwd: passwordStamp(user.passwordHash),
      jti: randomBytes(9).toString('base64url'),
    })
  }

  /** Token-ից վերականգնում է օգտատիրոջը՝ բազայից թարմ տվյալներով (դերի փոփոխությունը կիրառվում է անմիջապես)։ */
  resolveUser(token: string): AuthUser | null {
    const payload = this.jwt.verify<TokenPayload>(token)
    if (!payload) return null
    if (this.revokedTokens?.isRevoked(token)) return null
    const user = this.users.findById(payload.sub)
    if (!user || !user.isActive) return null
    // Գաղտնաբառը փոխվել է token-ը տալուց հետո՝ սեսիան այլևս վավեր չէ
    if (payload.pwd !== undefined && payload.pwd !== passwordStamp(user.passwordHash)) return null
    return toAuthUser(user)
  }

  /** Ելք. token-ը չեղարկվում է մինչև իր ժամկետի ավարտը (մյուս սարքերի սեսիաները մնում են)։ */
  logout(token: string): void {
    const payload = this.jwt.verify<TokenPayload & { exp: number }>(token)
    if (!payload) return
    this.revokedTokens?.revoke(token, payload.exp)
  }

  /**
   * Փոխում է գաղտնաբառը և վերադարձնում նոր token. մնացած բոլոր սեսիաները
   * (նաև ուրիշ սարքերում) այդ պահից փակվում են։
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<TokenResult> {
    if (!this.passwordChangeLimiter.consume(`password:${userId}`)) {
      throw tooManyRequests('Չափազանց շատ փորձեր։ Փորձեք մի քանի րոպե անց։')
    }
    const user = this.users.findById(userId)
    if (!user) throw unauthorized()
    if (!(await passwordHasher.verify(currentPassword, user.passwordHash))) {
      throw badRequest('Ընթացիկ գաղտնաբառը սխալ է')
    }
    this.passwordChangeLimiter.reset(`password:${userId}`)
    this.usersService.assertPassword(newPassword)
    const updated: UserRecord = { ...user, passwordHash: await passwordHasher.hash(newPassword), updatedAt: nowIso() }
    this.users.update(updated)
    return this.issueToken(updated)
  }
}
