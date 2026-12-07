import type { Permission, UserRole } from '../auth/auth.constants'

export interface User {
  id: string
  username: string
  /** Անուն, ազգանուն։ */
  displayName: string
  /** Պաշտոնը, օր.՝ «Դեկան»։ Դատարկը նշանակում է չլրացված։ */
  position: string
  role: UserRole
  facultyId: string | null
  /** Բացված թույլտվությունները (միայն ակադեմիական կազմի բաժնի դերի համար)։ */
  permissions: Permission[]
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateUserPayload {
  username: string
  displayName: string
  position: string
  password: string
  role: UserRole
  facultyId: string | null
  permissions: Permission[]
}

export interface UpdateUserPayload {
  displayName?: string
  position?: string
  permissions?: Permission[]
  password?: string
  role?: UserRole
  facultyId?: string | null
  isActive?: boolean
}
