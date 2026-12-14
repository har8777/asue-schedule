import { Menu } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/auth.context'
import { cn } from '../utils/classnames'
import { ADMIN_NAVIGATION } from './admin-navigation'
import { isMobileTabActive, MOBILE_TAB_LABELS, pickMobileTabs } from './mobile-tabs.ts'

/**
 * Հեռախոսի և պլանշետի ներքևի տողը՝ հիմնական բաժիններն ամեն էջից մեկ հպումով։
 * Երևում է միայն մուտք գործածին և միայն այնտեղ, որտեղ կողքի մենյուն թաքնված է
 * (lg-ից նեղ). համակարգչում ոչինչ չի փոխվում։ Կետերն ընտրվում են մենյուի նույն
 * դերերով և թույլտվություններով (mobile-tabs.ts), «Ավելին»-ը բացում է լրիվ մենյուն։
 *
 * Բաղադրիչը նաև տեղ է պահում էջի ներքևում, որ վերջին տողերը տողի տակ չմնան։
 */
export const MobileTabBar = ({ onMore }: { onMore: () => void }) => {
  const { hasRole, can } = useAuth()
  const { pathname } = useLocation()

  const visible = ADMIN_NAVIGATION.flatMap((section) => section.items).filter(
    (item) => hasRole(...item.roles) && (!item.permission || can(item.permission)),
  )
  const tabs = pickMobileTabs(visible.map((item) => item.to)).flatMap((to) => visible.filter((item) => item.to === to))
  if (tabs.length === 0) return null

  // «Ավելին»-ը նեղ է (w-14), որ մնացած 4 կետին ավելի շատ տեղ մնա. 375 px-ից նեղ
  // էկրանում տառը մի փոքր փոքր է, որ անունները չկտրվեն
  const tabClass = (isActive: boolean, width = 'min-w-0 flex-1') =>
    cn(
      'flex cursor-pointer flex-col items-center justify-center gap-1 text-[10px] leading-none font-semibold transition-colors max-[374px]:text-[9.5px]',
      width,
      isActive ? 'text-brand-700 dark:text-brand-300' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
    )
  const iconClass = (isActive: boolean) =>
    cn(
      'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
      isActive && 'bg-brand-50 dark:bg-brand-900/40',
    )

  return (
    <>
      <div aria-hidden className="print-hidden h-tabbar shrink-0 lg:hidden" />
      <nav
        aria-label="Հիմնական բաժիններ"
        className="mobile-tabbar print-hidden safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-950/95"
      >
        <div className="mx-auto flex h-16 max-w-xl items-stretch">
          {tabs.map((item) => {
            const isActive = isMobileTabActive(item.to, pathname)
            const Icon = item.icon
            return (
              <Link key={item.to} to={item.to} className={tabClass(isActive)} aria-current={isActive ? 'page' : undefined}>
                <span className={iconClass(isActive)}>
                  <Icon className="size-5" />
                </span>
                <span className="max-w-full truncate">{MOBILE_TAB_LABELS[item.to] ?? item.label}</span>
              </Link>
            )
          })}
          <button type="button" onClick={onMore} className={tabClass(false, 'w-14 flex-none')}>
            <span className={iconClass(false)}>
              <Menu className="size-5" />
            </span>
            <span className="max-w-full truncate">Ավելին</span>
          </button>
        </div>
      </nav>
    </>
  )
}
