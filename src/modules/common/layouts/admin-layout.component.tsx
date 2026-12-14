import { CalendarDays, GraduationCap, KeyRound, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { ROLE_LABELS } from '../../auth/auth.constants'
import { useAuth } from '../../auth/auth.context'
import { ChangePasswordModal } from '../../auth/components/change-password-modal.component'
import { SearchPalette } from '../../reports/components/search-palette.component'
import { localStore, STORAGE_KEYS } from '../storage/local-storage'
import { useHotkeys } from '../hooks/use-hotkeys'
import { cn } from '../utils/classnames'
import { ADMIN_NAVIGATION } from './admin-navigation'
import { MobileTabBar } from './mobile-tab-bar.component'
import { ThemeToggle } from './theme-toggle.component'

/**
 * Կողային մենյուի վերևի վերնագիրը։ Էջերը կարող են ժամանակավորապես սահմանել իրենց
 * ենթատեքստը (օր.՝ ֆակուլտետի անունը), հակառակ դեպքում ցուցադրվում է էջի անունը։
 */
const AdminHeaderContext = createContext<{ label: string; setLabel: (label: string | null) => void }>({
  label: 'Կառավարում',
  setLabel: () => undefined,
})

/** Էջը սահմանում է վերնագիրը (օր.՝ «Կիրառական ֆինանսների ֆակուլտետ»)։ */
export const useAdminHeaderLabel = (label?: string | null) => {
  const { setLabel } = useContext(AdminHeaderContext)
  useEffect(() => {
    if (label === undefined) return
    setLabel(label)
    return () => setLabel(null)
  }, [label, setLabel])
}

const SidebarContent = ({ onNavigate }: { onNavigate: () => void }) => {
  const { user, hasRole, can, logout } = useAuth()
  const { label } = useContext(AdminHeaderContext)
  const navigate = useNavigate()
  const [isPasswordOpen, setIsPasswordOpen] = useState(false)

  return (
    <div className="flex h-full flex-col">
      {/* Լոգոն անցում է դեպի կայքի հանրային կողմը. վահանակը բացվում է
          մենյուի «Դասացուցակ» կետից։ Հանրային էջում լոգոն հետ է բերում այստեղ։ */}
      <Link
        to={APP_ROUTES.home}
        onClick={onNavigate}
        title="Հանրային դասացուցակ"
        className="flex items-center gap-2 px-4 py-4"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
          <GraduationCap className="size-5" />
        </span>
        <span className="min-w-0 text-[13px] leading-tight font-extrabold tracking-tight">{label}</span>
      </Link>

      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4">
        {ADMIN_NAVIGATION.map((section) => {
          const items = section.items.filter((item) => hasRole(...item.roles) && (!item.permission || can(item.permission)))
          if (items.length === 0) return null
          return (
            <div key={section.title} className="mt-4 first:mt-0">
              <p className="px-3 pb-1 text-[11px] font-bold tracking-wider text-slate-400 uppercase">{section.title}</p>
              {items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                      isActive
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                    )
                  }
                >
                  <Icon className="size-4" />
                  {label}
                </NavLink>
              ))}
            </div>
          )
        })}
        <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <Link
            to={APP_ROUTES.home}
            onClick={onNavigate}
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <CalendarDays className="size-4" />
            Հանրային դասացուցակ
          </Link>
        </div>
      </nav>

      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <div className="mb-2 px-1">
          <p className="truncate text-sm font-bold">{user?.displayName}</p>
          <p className="truncate text-xs text-slate-500">{user ? ROLE_LABELS[user.role] : ''}</p>
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setIsPasswordOpen(true)}
            className="flex size-10 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Փոխել գաղտնաբառը"
            aria-label="Փոխել գաղտնաբառը"
          >
            <KeyRound className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              logout()
              navigate(APP_ROUTES.home)
            }}
            className="ml-auto flex h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <LogOut className="size-4" />
            Դուրս գալ
          </button>
        </div>
      </div>
      <ChangePasswordModal isOpen={isPasswordOpen} onClose={() => setIsPasswordOpen(false)} />
    </div>
  )
}

/** Ադմինիստրատիվ էջերի շրջանակ. համակարգչում՝ կողային մենյու, հեռախոսում՝ բացվող մենյու։ */
export const AdminLayout = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [pageLabel, setPageLabel] = useState<string | null>(null)
  // Կողային մենյուն կարելի է թաքցնել, որ լայն աղյուսակները (դասացուցակը) ամբողջությամբ երևան
  const [isSidebarHidden, setIsSidebarHidden] = useState(() =>
    localStore.get<boolean>(STORAGE_KEYS.ADMIN_SIDEBAR_HIDDEN, false),
  )
  const location = useLocation()

  const toggleSidebar = () => {
    setIsSidebarHidden((hidden) => {
      localStore.set(STORAGE_KEYS.ADMIN_SIDEBAR_HIDDEN, !hidden)
      return !hidden
    })
  }

  // Եթե էջը իր անունը չի սահմանել, վերնագիրը վերցվում է ընթացիկ բաժնից։
  const routeLabel = useMemo(() => {
    if (location.pathname === APP_ROUTES.admin.dashboard) return 'Գլխավոր'
    const match = ADMIN_NAVIGATION.flatMap((section) => section.items)
      .filter((item) => item.to !== APP_ROUTES.admin.dashboard && location.pathname.startsWith(item.to))
      .sort((a, b) => b.to.length - a.to.length)[0]
    if (match) return match.label
    if (location.pathname.startsWith('/admin/schedule')) return 'Դասացուցակ'
    return 'Կառավարում'
  }, [location.pathname])

  const headerValue = useMemo(
    () => ({ label: pageLabel ?? routeLabel, setLabel: setPageLabel }),
    [pageLabel, routeLabel],
  )

  useHotkeys({ 'mod+k': () => setIsSearchOpen((open) => !open) })
  useEffect(() => setIsMenuOpen(false), [location.pathname])
  // Հանրային էջի ներքևի տողի «Ավելին»-ը բերում է այստեղ՝ մենյուն բաց։ Նշանը
  // անմիջապես հանվում է, որ էջը թարմացնելիս մենյուն նորից չբացվի։
  const navigate = useNavigate()
  useEffect(() => {
    if ((location.state as { openMenu?: boolean } | null)?.openMenu) {
      setIsMenuOpen(true)
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.state, location.pathname, navigate])

  return (
    <AdminHeaderContext.Provider value={headerValue}>
      <div className="min-h-viewport flex">
        {!isSidebarHidden && (
          <aside className="print-hidden sticky top-0 hidden h-screen w-64 shrink-0 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
            <SidebarContent onNavigate={() => undefined} />
          </aside>
        )}

        {isMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-slate-900/60" onClick={() => setIsMenuOpen(false)} aria-hidden />
            <aside className="animate-sheet-in safe-top absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-2xl dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setIsMenuOpen(false)}
                className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-3 cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Փակել մենյուն"
              >
                <X className="size-5" />
              </button>
              <SidebarContent onNavigate={() => setIsMenuOpen(false)} />
            </aside>
          </div>
        )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print-hidden h-header safe-top sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-white/90 px-3 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-950/90">
          <button
            type="button"
            onClick={() => setIsMenuOpen(true)}
            className="flex size-10 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Բացել մենյուն"
          >
            <Menu className="size-5" />
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            className="hidden h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700 lg:flex dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-brand-500 dark:hover:bg-slate-800"
            title={isSidebarHidden ? 'Ցույց տալ մենյուն' : 'Թաքցնել մենյուն'}
            aria-label={isSidebarHidden ? 'Ցույց տալ մենյուն' : 'Թաքցնել մենյուն'}
            aria-pressed={isSidebarHidden}
          >
            {isSidebarHidden ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
            <span className="hidden xl:inline">{isSidebarHidden ? 'Ցույց տալ մենյուն' : 'Թաքցնել մենյուն'}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            className="flex h-10 w-full max-w-md cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-400 hover:border-brand-300 dark:border-slate-700 dark:bg-slate-900"
          >
            <Search className="size-4" />
            <span className="flex-1 text-left">Որոնել դաս, դասախոս, լսարան...</span>
            <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 font-mono text-[10px] font-bold sm:inline dark:border-slate-700 dark:bg-slate-800">
              Ctrl K
            </kbd>
          </button>
        </header>

        <main className="flex w-full flex-1 flex-col px-3 py-4 sm:px-6 sm:py-6">
          <Outlet />
        </main>
        <MobileTabBar onMore={() => setIsMenuOpen(true)} />
      </div>

        <SearchPalette isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
      </div>
    </AdminHeaderContext.Provider>
  )
}
