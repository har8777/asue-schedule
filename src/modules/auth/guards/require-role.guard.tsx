import { Navigate, Outlet } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import type { Permission, UserRole } from '../auth.constants'
import { useAuth } from '../auth.context'

interface RequireRoleGuardProps {
  roles: UserRole[]
  /**
   * Ոչ պարտադիր՝ լրացուցիչ թույլտվություն։ Դերը բավական չէ, եթե այս
   * գործողությունը բաց չէ հաշվի համար (գլխավոր ադմինի մոտ միշտ բաց է)։
   */
  permission?: Permission
}

/** Դերային guard. օրինակ՝ օգտատերերի կառավարումը բաց է միայն համապատասխան իրավունքով։ */
export const RequireRoleGuard = ({ roles, permission }: RequireRoleGuardProps) => {
  const { hasRole, can } = useAuth()
  const isAllowed = hasRole(...roles) && (!permission || can(permission))
  return isAllowed ? <Outlet /> : <Navigate to={APP_ROUTES.forbidden} replace />
}
