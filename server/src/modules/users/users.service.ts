import { badRequest, conflict, forbidden, notFound } from '../../core/http/http-error.ts'
import { passwordHasher } from '../../core/security/password-hasher.ts'
import { createId, nowIso } from '../../core/utils/id.ts'
import { AUTH_CONSTANTS, PERMISSIONS, USER_ROLES, type Permission, type UserRole } from '../auth/auth.constants.ts'
import { isSuperAdmin } from '../auth/auth.guards.ts'
import type { AuthUser } from '../auth/auth.types.ts'
import type { FacultiesRepository } from '../faculties/faculties.repository.ts'
import type { UsersRepository } from './users.repository.ts'
import type { CreateUserDto, PublicUser, UpdateUserDto, UserRecord } from './users.types.ts'

export const toPublicUser = ({ passwordHash: _hash, ...user }: UserRecord): PublicUser => user

/**
 * Թույլտվությունները իմաստ ունեն միայն ակադեմիական կազմի բաժնի հաշվի համար։
 * Գլխավոր ադմինը բոլորն ունի ըստ դերի, ֆակուլտետի ադմինը՝ միայն «Ժամ» վանդակի
 * թույլտվությունը (եթե տրված է), ուստի դեր փոխելիս ավելորդը մաքրվում է՝ որ
 * «մոռացված» իրավունք չմնա։
 */
const resolvePermissions = (role: UserRole, permissions: Permission[]): Permission[] => {
  if (role === USER_ROLES.ACADEMIC_STAFF) return permissions
  // Ֆակուլտետի ադմինին կարող է տրվել միայն «Ժամ» վանդակի թույլտվությունը
  if (role === USER_ROLES.ADMIN) return permissions.filter((permission) => permission === PERMISSIONS.EDIT_SLOT_LABELS)
  return []
}

/**
 * **Իրավունքի բարձրացման պաշտպանություն։** «Օգտատերեր» թույլտվությամբ հաշիվը
 * կարող է վերականգնել գաղտնաբառ, վերանվանել, ակտիվացնել/ապաակտիվացնել, բայց
 * **դեր կամ թույլտվություն տալ՝ ոչ** — այլապես ինքն իրեն կդարձներ գլխավոր ադմին։
 */
const assertCanAssignRights = (actor: AuthUser, role: UserRole | undefined, permissions: Permission[] | undefined): void => {
  if (isSuperAdmin(actor)) return
  if (role !== undefined && role !== USER_ROLES.ADMIN) {
    throw forbidden('Միայն գլխավոր ադմինիստրատորը կարող է դեր նշանակել')
  }
  if (permissions !== undefined && permissions.length > 0) {
    throw forbidden('Միայն գլխավոր ադմինիստրատորը կարող է թույլտվություն տալ')
  }
}

/** Գլխավոր ադմինի և ակադեմիական կազմի բաժնի հաշիվներին ձեռք է տալիս միայն գլխավոր ադմինը։ */
const assertCanTouch = (actor: AuthUser, target: UserRecord): void => {
  if (isSuperAdmin(actor)) return
  if (target.role !== USER_ROLES.ADMIN) {
    throw forbidden('Այս հաշիվը կարող է փոխել միայն գլխավոր ադմինիստրատորը')
  }
}

export class UsersService {
  private readonly users: UsersRepository
  private readonly faculties: FacultiesRepository

  constructor(users: UsersRepository, faculties: FacultiesRepository) {
    this.users = users
    this.faculties = faculties
  }

  list(): PublicUser[] {
    return this.users.findAll().map(toPublicUser)
  }

  async create(dto: CreateUserDto, actor: AuthUser): Promise<PublicUser> {
    assertCanAssignRights(actor, dto.role, dto.permissions)
    if (this.users.findByUsername(dto.username)) {
      throw conflict(`«${dto.username}» մուտքանունով օգտատեր արդեն գոյություն ունի`)
    }
    this.assertPassword(dto.password)
    const facultyId = this.resolveFaculty(dto.role, dto.facultyId)
    const now = nowIso()
    const user: UserRecord = {
      id: createId(),
      username: dto.username,
      displayName: dto.displayName,
      position: dto.position,
      passwordHash: await passwordHasher.hash(dto.password),
      role: dto.role,
      permissions: resolvePermissions(dto.role, dto.permissions),
      facultyId,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }
    this.users.insert(user)
    return toPublicUser(user)
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser): Promise<PublicUser> {
    const user = this.users.findById(id)
    if (!user) throw notFound('Օգտատերը չի գտնվել')
    assertCanAssignRights(actor, dto.role, dto.permissions)
    assertCanTouch(actor, user)

    const role = dto.role ?? user.role
    const isActive = dto.isActive ?? user.isActive
    const losesSuperAdmin = user.role === USER_ROLES.SUPER_ADMIN && (role !== USER_ROLES.SUPER_ADMIN || !isActive)
    if (losesSuperAdmin && this.users.countActiveSuperAdmins() <= 1) {
      throw badRequest('Համակարգում պետք է մնա առնվազն մեկ ակտիվ գլխավոր ադմինիստրատոր')
    }
    if (id === actor.id && !isActive) throw badRequest('Չեք կարող ապաակտիվացնել Ձեր սեփական հաշիվը')

    if (dto.password !== undefined) this.assertPassword(dto.password)
    const updated: UserRecord = {
      ...user,
      displayName: dto.displayName ?? user.displayName,
      position: dto.position ?? user.position,
      role,
      permissions: resolvePermissions(role, dto.permissions ?? user.permissions),
      isActive,
      facultyId: this.resolveFaculty(role, dto.facultyId === undefined ? user.facultyId : dto.facultyId),
      passwordHash: dto.password ? await passwordHasher.hash(dto.password) : user.passwordHash,
      updatedAt: nowIso(),
    }
    this.users.update(updated)
    return toPublicUser(updated)
  }

  remove(id: string, actor: AuthUser): void {
    const user = this.users.findById(id)
    if (!user) throw notFound('Օգտատերը չի գտնվել')
    assertCanTouch(actor, user)
    if (id === actor.id) throw badRequest('Չեք կարող ջնջել Ձեր սեփական հաշիվը')
    if (user.role === USER_ROLES.SUPER_ADMIN && this.users.countActiveSuperAdmins() <= 1) {
      throw badRequest('Համակարգում պետք է մնա առնվազն մեկ գլխավոր ադմինիստրատոր')
    }
    this.users.delete(id)
  }

  assertPassword(password: string): void {
    if (password.length < AUTH_CONSTANTS.MIN_PASSWORD_LENGTH) {
      throw badRequest(`Գաղտնաբառը պետք է ունենա առնվազն ${AUTH_CONSTANTS.MIN_PASSWORD_LENGTH} նիշ`)
    }
  }

  /**
   * Ֆակուլտետի ադմինը միշտ կապված է մեկ ֆակուլտետի։ Գլխավոր ադմինը և
   * ակադեմիական կազմի բաժինը աշխատում են ամբողջ համալսարանով, ուստի՝ ոչ մեկին։
   */
  private resolveFaculty(role: UserRecord['role'], facultyId: string | null): string | null {
    if (role !== USER_ROLES.ADMIN) return null
    if (!facultyId) throw badRequest('Ադմինիստրատորի համար պետք է ընտրել ֆակուլտետ')
    if (!this.faculties.findById(facultyId)) throw badRequest('Ընտրված ֆակուլտետը գոյություն չունի')
    return facultyId
  }
}
