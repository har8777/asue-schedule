import {
  BookOpen,
  Building2,
  ClipboardList,
  Database,
  DoorOpen,
  FileCheck2,
  History,
  LayoutDashboard,
  Settings,
  TriangleAlert,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { APP_ROUTES } from '../../../app/app.routes'
import { ADMIN_ROLES, FULL_SCOPE_ROLES, PERMISSIONS, type Permission, type UserRole } from '../../auth/auth.constants'

export interface AdminNavItem {
  to: string
  label: string
  icon: LucideIcon
  roles: UserRole[]
  /** Ոչ պարտադիր՝ կետը երևում է միայն այս թույլտվությունը բացված լինելիս։ */
  permission?: Permission
  end?: boolean
}

export interface AdminNavSection {
  title: string
  items: AdminNavItem[]
}

/** Մենյուն կառուցվում է դերերից. յուրաքանչյուր օգտատեր տեսնում է միայն իրեն հասանելիները։ */
export const ADMIN_NAVIGATION: AdminNavSection[] = [
  {
    title: 'Դասացուցակ',
    items: [
      { to: APP_ROUTES.admin.dashboard, label: 'Դասացուցակ', icon: LayoutDashboard, roles: ADMIN_ROLES, end: true },
      { to: APP_ROUTES.admin.exams, label: 'Քննագրաֆիկ', icon: FileCheck2, roles: ADMIN_ROLES },
      { to: APP_ROUTES.admin.conflicts, label: 'Խաչվող դասեր', icon: TriangleAlert, roles: ADMIN_ROLES },
      { to: APP_ROUTES.admin.freeRooms, label: 'Ազատ լսարաններ', icon: DoorOpen, roles: ADMIN_ROLES },
      // Ֆակուլտետի ադմինին պատմությունը չի ցուցադրվում (սերվերն էլ է մերժում)
      { to: APP_ROUTES.admin.changeLog, label: 'Փոփոխություններ', icon: History, roles: FULL_SCOPE_ROLES },
      { to: APP_ROUTES.admin.curriculum, label: 'Ուսումնական պլան', icon: ClipboardList, roles: ADMIN_ROLES },
      { to: APP_ROUTES.admin.catalog, label: 'Տեղեկատու', icon: BookOpen, roles: ADMIN_ROLES },
    ],
  },
  {
    title: 'Համակարգ',
    items: [
      {
        to: APP_ROUTES.admin.faculties,
        label: 'Ֆակուլտետներ',
        icon: Building2,
        roles: FULL_SCOPE_ROLES,
        permission: PERMISSIONS.MANAGE_FACULTIES,
      },
      { to: APP_ROUTES.admin.users, label: 'Օգտատերեր', icon: Users, roles: FULL_SCOPE_ROLES, permission: PERMISSIONS.MANAGE_USERS },
      {
        to: APP_ROUTES.admin.backup,
        label: 'Պահուստավորում',
        icon: Database,
        roles: FULL_SCOPE_ROLES,
        permission: PERMISSIONS.MANAGE_BACKUP,
      },
      {
        to: APP_ROUTES.admin.settings,
        label: 'Կարգավորումներ',
        icon: Settings,
        roles: FULL_SCOPE_ROLES,
        permission: PERMISSIONS.MANAGE_SETTINGS,
      },
    ],
  },
]
