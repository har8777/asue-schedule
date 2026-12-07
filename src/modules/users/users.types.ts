import type { UserRole } from '../auth/auth.constants'

export interface User {
  id: string
  username: string
  /** Անուն, ազգանուն։ */
  displayName: string
  /** Պաշտոնը, օր.՝ «Դեկան»։ Դատարկը նշանակում է չլրացված։ */
  position: string
  role: UserRole
  facultyId: string | null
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
}

export interface UpdateUserPayload {
  displayName?: string
  position?: string
  password?: string
  role?: UserRole
  facultyId?: string | null
  isActive?: boolean
}
