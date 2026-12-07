import type { Permission, UserRole } from '../auth/auth.constants.ts'

export interface UserRecord {
  id: string
  username: string
  /** Անուն, ազգանուն։ */
  displayName: string
  /** Պաշտոնը, օր.՝ «Դեկան»։ Ոչ պարտադիր՝ դատարկը նշանակում է չլրացված։ */
  position: string
  passwordHash: string
  role: UserRole
  facultyId: string | null
  /** Առանձին բացված թույլտվությունները (տե՛ս PERMISSIONS)։ */
  permissions: Permission[]
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type PublicUser = Omit<UserRecord, 'passwordHash'>

export interface CreateUserDto {
  username: string
  displayName: string
  position: string
  password: string
  role: UserRole
  facultyId: string | null
  permissions: Permission[]
}

export interface UpdateUserDto {
  displayName?: string
  position?: string
  permissions?: Permission[]
  password?: string
  role?: UserRole
  facultyId?: string | null
  isActive?: boolean
}
