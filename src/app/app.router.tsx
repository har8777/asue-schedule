import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { createBrowserRouter, Navigate, useParams } from 'react-router-dom'
import { FULL_SCOPE_ROLES, PERMISSIONS } from '../modules/auth/auth.constants'
import { APP_ROUTES } from './app.routes'
import { GuestOnlyGuard } from '../modules/auth/guards/guest-only.guard'
import { RequireAuthGuard } from '../modules/auth/guards/require-auth.guard'
import { RequireRoleGuard } from '../modules/auth/guards/require-role.guard'
import { LoginPage } from '../modules/auth/pages/login.page'
import { PageLoader } from '../modules/common/components/feedback.component'
import { AdminLayout } from '../modules/common/layouts/admin-layout.component'
import { PublicLayout } from '../modules/common/layouts/public-layout.component'
import { ForbiddenPage, NotFoundPage } from '../modules/common/pages/status.page'
import { FacultiesPage } from '../modules/faculties/pages/faculties.page'
import { HomePage } from '../modules/home/pages/home.page'
import { LecturerSchedulePage } from '../modules/reports/pages/lecturer-schedule.page'
import { ScheduleViewPage } from '../modules/schedule/pages/schedule-view.page'

/** Ադմինի էջերը բեռնվում են առանձին (code splitting), որ ուսանողների համար կայքը ավելի թեթև լինի։ */
const lazyPage = <TModule,>(loader: () => Promise<TModule>, pick: (module: TModule) => ComponentType): ReactNode => {
  const Page = lazy(async () => ({ default: pick(await loader()) }))
  return (
    <Suspense fallback={<PageLoader />}>
      <Page />
    </Suspense>
  )
}

/** Հին հղումները (`/schedule/<կուրս>/exams`) տանում են նոր բաժին։ */
const LegacyExamsRedirect = () => {
  const { cohortId } = useParams<{ cohortId: string }>()
  return <Navigate to={APP_ROUTES.exams(cohortId ?? '')} replace />
}

export const appRouter = createBrowserRouter(
  [
    {
      element: <PublicLayout />,
      children: [
        { index: true, element: <HomePage /> },
        { path: 'schedule', element: <FacultiesPage /> },
        {
          path: 'schedule/faculty/:facultyId',
          element: lazyPage(() => import('../modules/faculties/pages/schedule-faculty.page'), (m) => m.ScheduleFacultyPage),
        },
        { path: 'schedule/:cohortId', element: <ScheduleViewPage /> },
        { path: 'schedule/:cohortId/exams', element: <LegacyExamsRedirect /> },
        // Քննագրաֆիկը բաց է բոլորին, ինչպես դասացուցակը, բայց սերվերը դրսի
        // դիտողին տալիս է միայն հրապարակվածը (հաստատման շղթայից հետո)։
        {
          path: 'exams',
          element: lazyPage(() => import('../modules/exams/pages/exams-index.page'), (m) => m.ExamsIndexPage),
        },
        {
          path: 'exams/faculty/:facultyId',
          element: lazyPage(() => import('../modules/exams/pages/exam-faculty.page'), (m) => m.ExamFacultyPage),
        },
        {
          path: 'exams/:cohortId',
          element: lazyPage(() => import('../modules/exams/pages/exam-schedule.page'), (m) => m.ExamSchedulePage),
        },
        {
          // Դասախոսների դասացուցակը բաց է միայն մուտքից հետո։
          element: <RequireAuthGuard />,
          children: [{ path: 'lecturers', element: <LecturerSchedulePage /> }],
        },
        { path: '403', element: <ForbiddenPage /> },
        {
          element: <GuestOnlyGuard />,
          children: [{ path: 'login', element: <LoginPage /> }],
        },
      ],
    },
    {
      path: 'admin',
      element: <RequireAuthGuard />,
      children: [
        {
          element: <AdminLayout />,
          children: [
            { index: true, element: lazyPage(() => import('../modules/dashboard/pages/dashboard.page'), (m) => m.DashboardPage) },
            {
              path: 'schedule/:cohortId',
              element: lazyPage(() => import('../modules/schedule/pages/schedule-editor.page'), (m) => m.ScheduleEditorPage),
            },
            {
              path: 'exams',
              element: lazyPage(() => import('../modules/exams/pages/admin-exams.page'), (m) => m.AdminExamsPage),
            },
            {
              path: 'exams/faculty/:facultyId',
              element: lazyPage(() => import('../modules/exams/pages/exam-faculty.page'), (m) => () => <m.ExamFacultyPage isAdmin />),
            },
            {
              path: 'schedule/:cohortId/exams',
              element: lazyPage(() => import('../modules/exams/pages/exam-schedule.page'), (m) => () => <m.ExamSchedulePage isAdmin />),
            },
            {
              path: 'curriculum',
              element: lazyPage(() => import('../modules/curriculum/pages/curriculum.page'), (m) => m.CurriculumPage),
            },
            { path: 'conflicts', element: lazyPage(() => import('../modules/reports/pages/conflicts.page'), (m) => m.ConflictsPage) },
            { path: 'free-rooms', element: lazyPage(() => import('../modules/reports/pages/free-rooms.page'), (m) => m.FreeRoomsPage) },
            // Փոփոխությունների պատմությունը՝ միայն ամբողջ համալսարանը տեսնողներին
            {
              element: <RequireRoleGuard roles={FULL_SCOPE_ROLES} />,
              children: [
                { path: 'change-log', element: lazyPage(() => import('../modules/change-log/pages/change-log.page'), (m) => m.ChangeLogPage) },
              ],
            },
            { path: 'catalog', element: lazyPage(() => import('../modules/catalog/pages/catalog.page'), (m) => m.CatalogPage) },
            // «Համակարգ» բաժինը. գլխավոր ադմինը միշտ, ակադեմիական կազմի բաժինը՝
            // միայն այն էջերը, որոնք իր համար բացված են
            {
              element: <RequireRoleGuard roles={FULL_SCOPE_ROLES} permission={PERMISSIONS.MANAGE_FACULTIES} />,
              children: [
                {
                  path: 'faculties',
                  element: lazyPage(() => import('../modules/faculties/pages/faculties-manage.page'), (m) => m.FacultiesManagePage),
                },
              ],
            },
            {
              element: <RequireRoleGuard roles={FULL_SCOPE_ROLES} permission={PERMISSIONS.MANAGE_USERS} />,
              children: [{ path: 'users', element: lazyPage(() => import('../modules/users/pages/users.page'), (m) => m.UsersPage) }],
            },
            {
              element: <RequireRoleGuard roles={FULL_SCOPE_ROLES} permission={PERMISSIONS.MANAGE_BACKUP} />,
              children: [{ path: 'backup', element: lazyPage(() => import('../modules/backup/pages/backup.page'), (m) => m.BackupPage) }],
            },
            {
              element: <RequireRoleGuard roles={FULL_SCOPE_ROLES} permission={PERMISSIONS.MANAGE_SETTINGS} />,
              children: [
                { path: 'settings', element: lazyPage(() => import('../modules/settings/pages/settings.page'), (m) => m.SettingsPage) },
              ],
            },
            { path: '*', element: <Navigate to="/admin" replace /> },
          ],
        },
      ],
    },
    { path: '*', element: <PublicLayout />, children: [{ path: '*', element: <NotFoundPage /> }] },
  ],
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' },
)
