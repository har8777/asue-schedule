import { badRequest, tooManyRequests, unauthorized } from '../../core/http/http-error.ts'
import type { JwtService } from '../../core/security/jwt.ts'
import { passwordHasher } from '../../core/security/password-hasher.ts'
import { RateLimiter } from '../../core/security/rate-limiter.ts'
import { nowIso } from '../../core/utils/id.ts'
import type { UsersRepository } from '../users/users.repository.ts'
import type { UsersService } from '../users/users.service.ts'
import type { UserRecord } from '../users/users.types.ts'
import { AUTH_CONSTANTS, PERMISSION_VALUES, USER_ROLES } from './auth.constants.ts'
import type { AuthUser, LoginResult, TokenPayload } from './auth.types.ts'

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

  constructor(users: UsersRepository, usersService: UsersService, jwt: JwtService) {
    this.users = users
    this.usersService = usersService
    this.jwt = jwt
  }

  async login(username: string, password: string, ip: string): Promise<LoginResult> {
    const normalized = username.toLowerCase()
    // Երկու հաշվիչ՝ ըստ զույգի (ip + մուտքանուն) և ըստ մուտքանվան։ Երկրորդը թույլ չի
    // տալիս շրջանցել սահմանաչափը՝ փոխելով IP-ն (օր.՝ կեղծ X-Forwarded-For-ով)։
    const pairKey = `pair:${ip}:${normalized}`
    const usernameKey = `user:${normalized}`
    if (!this.limiter.consume(pairKey) || !this.limiter.consume(usernameKey)) {
      throw tooManyRequests('Չափազանց շատ անհաջող փորձեր։ Փորձեք մի քանի րոպե անց։')
    }

    const user = this.users.findByUsername(username)
    // Հեշավորումը կատարվում է միշտ՝ նույնիսկ երբ հաշիվը չկա, որպեսզի պատասխանի
    // ժամանակով հնարավոր չլինի պարզել գոյություն ունեցող մուտքանունները
    const isValid = await passwordHasher.verify(password, user?.passwordHash ?? DUMMY_HASH)
    if (!user || !isValid || !user.isActive) {
      throw unauthorized('Սխալ մուտքանուն կամ գաղտնաբառ')
    }

    this.limiter.reset(pairKey)
    this.limiter.reset(usernameKey)
    const { token, expiresAt } = this.jwt.sign<TokenPayload>({ sub: user.id, role: user.role })
    return { token, expiresAt, user: toAuthUser(user) }
  }

  /** Token-ից վերականգնում է օգտատիրոջը՝ բազայից թարմ տվյալներով (դերի փոփոխությունը կիրառվում է անմիջապես)։ */
  resolveUser(token: string): AuthUser | null {
    const payload = this.jwt.verify<TokenPayload>(token)
    if (!payload) return null
    const user = this.users.findById(payload.sub)
    if (!user || !user.isActive) return null
    return toAuthUser(user)
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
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
    this.users.update({ ...user, passwordHash: await passwordHasher.hash(newPassword), updatedAt: nowIso() })
  }
}
