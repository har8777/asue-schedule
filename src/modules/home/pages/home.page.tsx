import { ArrowRight, CalendarDays, FileCheck2, Lock, UserRound } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { useAuth } from '../../auth/auth.context'
import { PageLoader } from '../../common/components/feedback.component'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { cn } from '../../common/utils/classnames'
import { useExamSummary } from '../../exams/hooks/use-exam-summary'
import { useFaculties } from '../../faculties/hooks/use-faculties'
import { useSettings } from '../../settings/settings.context'

interface HomeTileProps {
  to: string
  icon: LucideIcon
  title: string
  description: string
  /** Տող ներքևում՝ քանակները։ */
  meta: string
  /** Պիտակի գույնը՝ երկու քարտերն էլ տեսքով նույնն են, տարբերվում են միայն շեշտով։ */
  accent: 'brand' | 'emerald'
  /** Անանուն այցելուն սեղմելիս ուղարկվում է մուտքի էջ։ */
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
  /** Ցույց տալ «մուտք է պահանջվում» պիտակը։ */
  requiresAuth?: boolean
}

const ACCENTS: Record<HomeTileProps['accent'], string> = {
  brand: 'bg-brand-600 text-white',
  emerald: 'bg-emerald-600 text-white',
}

/** Մեկ մեծ քառակուսի՝ բաժնի անունով, նկարագրությամբ և քանակով։ */
const HomeTile = ({ to, icon: Icon, title, description, meta, accent, onClick, requiresAuth }: HomeTileProps) => (
  <Link
    to={to}
    onClick={onClick}
    className={cn(
      // Հեռախոսում քարտը սեղմ է, որ գլխավոր էջը տեղավորվի մեկ էկրանում՝ առանց ոլորելու
      'group relative flex flex-col justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm transition-all',
      'hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-xl hover:shadow-brand-900/10 dark:border-slate-800 dark:bg-slate-900',
      'sm:min-h-64 sm:gap-6 sm:p-8',
    )}
  >
    {/* Հեռախոսում պատկերակը անվան կողքին է. sm-ից սկսած այս շրջանակը «չկա»
        (display: contents), և դասավորությունը նույնն է, ինչ միշտ՝ սյունակով։ */}
    <div className="flex items-start gap-3 sm:contents">
      <span
        className={cn(
          'flex size-12 shrink-0 items-center justify-center rounded-2xl shadow-sm sm:size-14',
          ACCENTS[accent],
        )}
      >
        <Icon className="size-6 sm:size-7" />
      </span>

      {requiresAuth && (
        <span className="absolute top-4 right-4 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500 sm:top-5 sm:right-5 dark:bg-slate-800 dark:text-slate-300">
          <Lock className="size-3" />
          Մուտք
        </span>
      )}

      <div className="max-sm:min-w-0 max-sm:flex-1">
        <h2
          className={cn(
            'text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white',
            // Նեղ էկրանում անունը չի մտնում «Մուտք» պիտակի տակ
            requiresAuth && 'max-sm:pr-18 max-[380px]:text-lg',
          )}
        >
          {title}
        </h2>
        <p className="mt-2 max-w-sm text-sm text-slate-500 dark:text-slate-400">{description}</p>
      </div>
    </div>

    <div className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
      <span>{meta}</span>
      <ArrowRight className="size-5 shrink-0 text-brand-600 transition-transform group-hover:translate-x-1" />
    </div>
  </Link>
)

/**
 * Գլխավոր էջը կայքի **մուտքի հատվածն է**. Այն միշտ երևում է՝ հերոսով և երկու
 * քարտերով։ «Դասացուցակներ» քարտը անանուն այցելուին ուղարկում է մուտքի էջ
 * (առանց մուտքի դասացուցակը հասանելի է վերևի հղումով)։
 *
 * «Քննագրաֆիկ» քարտը դրսի դիտողի համար **ակտիվանում է միայն հրապարակումից
 * հետո**. քանի դեռ ոչ մի քննագրաֆիկ չի անցել հաստատման շղթան և չի հրապարակվել,
 * քարտը փակ է, իսկ հրապարակվելուց հետո բացվում է առանց մուտքի։
 */
export const HomePage = () => {
  const { isInitializing } = useAuth()

  if (isInitializing) return <PageLoader label="Ստուգվում է սեսիան..." />
  return <HomeHub />
}

const HomeHub = () => {
  useDocumentTitle(null)
  const { isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const { settings } = useSettings()
  const { data: faculties } = useFaculties()
  // Դրսի դիտողին սերվերը վերադարձնում է միայն հրապարակված քննագրաֆիկները
  const { data: examSummary } = useExamSummary()

  const cohortCount = faculties?.reduce((total, faculty) => total + faculty.cohorts.length, 0) ?? 0
  const examCount = examSummary?.reduce((total, entry) => total + entry.count, 0) ?? 0
  // Հրապարակված քննագրաֆիկ կա՝ բաժինը բաց է բոլորին, առանց մուտքի
  const isExamsOpen = isAuthenticated || examCount > 0

  // Անանուն այցելուն քարտից չի մտնում բաժին, այլ՝ մուտքի էջ (և հետո վերադառնում է)
  const openSection = (to: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (isAuthenticated) return
    event.preventDefault()
    navigate(APP_ROUTES.login, { state: { from: to } })
  }

  return (
    <div className="flex flex-1 flex-col justify-center py-2">
      <section className="mb-4 rounded-3xl bg-gradient-to-br from-brand-900 to-brand-600 px-5 py-5 text-white shadow-lg sm:mb-6 sm:px-8 sm:py-9">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{settings.universityName} դասացուցակ</h1>
        <p className="mt-2 max-w-xl text-sm text-blue-100 sm:text-base">
          Ընտրեք բաժինը՝ դասացուցակը կամ քննագրաֆիկը դիտելու համար։
        </p>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
        <HomeTile
          to={APP_ROUTES.schedules}
          icon={CalendarDays}
          title="Դասացուցակներ"
          description="Ֆակուլտետներ և կուրսեր՝ շաբաթվա դասացուցակով, ներբեռնմամբ և օրացույցով։"
          meta={faculties ? `${faculties.length} ֆակուլտետ · ${cohortCount} կուրս` : 'Բեռնվում է…'}
          accent="brand"
          onClick={openSection(APP_ROUTES.schedules)}
          requiresAuth={!isAuthenticated}
        />
        <HomeTile
          to={APP_ROUTES.examsList}
          icon={FileCheck2}
          title="Քննագրաֆիկ"
          description="Քննություններ, ստուգարքներ, խորհրդատվություններ և պաշտպանություններ՝ ըստ օրերի։"
          meta={
            examSummary && examCount > 0 ? `${examCount} գրառում` : isAuthenticated ? 'Դեռ լրացված չէ' : 'Դեռ հրապարակված չէ'
          }
          accent="emerald"
          onClick={isExamsOpen ? undefined : openSection(APP_ROUTES.examsList)}
          requiresAuth={!isExamsOpen}
        />
      </div>

      <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500 sm:mt-6 dark:text-slate-400">
        {isAuthenticated ? (
          <>
            Մուտք գործած եք։
            <Link
              to={APP_ROUTES.lecturers}
              className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline"
            >
              <UserRound className="size-4" />
              Դասախոսների դասացուցակ
            </Link>
          </>
        ) : (
          <>
            {examCount > 0
              ? 'Քննագրաֆիկը հրապարակված է և բաց է բոլորին։ Դասացուցակը առանց մուտքի հասանելի է վերևի «Դասացուցակներ» հղումով։'
              : 'Քննագրաֆիկը կբացվի հրապարակվելուց հետո։ Առանց մուտքի հասանելի է վերևի «Դասացուցակներ» հղումը։'}
            <Link to={APP_ROUTES.login} className="font-semibold text-brand-600 hover:underline">
              Մուտք գործել
            </Link>
          </>
        )}
      </p>
    </div>
  )
}
