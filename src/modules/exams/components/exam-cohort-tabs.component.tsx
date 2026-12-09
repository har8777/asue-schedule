import { Settings2 } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { cn } from '../../common/utils/classnames'
import type { FacultyDivision } from '../../faculties/faculties.types'
import type { Cohort } from '../../schedule/schedule.types'
import { sortCohorts } from '../../schedule/schedule.utils'

interface ExamCohortTabsProps {
  cohorts: Cohort[]
  divisions: FacultyDivision[]
  buildLink: (cohortId: string) => string
  /** Լրացված՝ երևում է «Կառավարել էջերը» կոճակը։ */
  onManage?: () => void
}

interface TabGroup {
  key: string
  label: string
  cohorts: Cohort[]
}

/**
 * Քննագրաֆիկի կուրսերի փոխարկիչը։ Ի տարբերություն դասացուցակի մեկ երկար
 * տողի՝ էջերը **փաթաթվում են** և խմբավորված են ըստ բաժնի (հիմնական,
 * «Հեռակա», «Մագիստրատուրա» …), որպեսզի շատ կուրս ունեցող ֆակուլտետում
 * ամեն էջ միանգամից երևա՝ առանց հորիզոնական ոլորման։
 */
export const ExamCohortTabs = ({ cohorts, divisions, buildLink, onManage }: ExamCohortTabsProps) => {
  const ordered = [...divisions].sort((a, b) => a.sortOrder - b.sortOrder)
  const groups: TabGroup[] = []

  const main = cohorts.filter((cohort) => !cohort.divisionId)
  if (main.length > 0) groups.push({ key: 'main', label: 'Հիմնական', cohorts: main })

  for (const division of ordered) {
    const inDivision = cohorts.filter((cohort) => cohort.divisionId === division.id)
    if (inDivision.length > 0) groups.push({ key: division.id, label: division.name, cohorts: inDivision })
  }

  // Բաժինը ջնջված է, բայց կուրսերը մնացել են — չկորցնենք դրանք
  const grouped = new Set(groups.flatMap((group) => group.cohorts.map((cohort) => cohort.id)))
  const rest = cohorts.filter((cohort) => !grouped.has(cohort.id))
  if (rest.length > 0) groups.push({ key: 'rest', label: 'Այլ', cohorts: rest })

  const hasGroupLabels = groups.length > 1

  if (cohorts.length === 0 && !onManage) return null

  return (
    <nav className="print-hidden flex flex-col gap-2" aria-label="Կուրսեր">
      {groups.map((group) => (
        <div key={group.key} className="flex flex-wrap items-center gap-1.5">
          {hasGroupLabels && (
            <span className="mr-1 w-full text-[11px] font-semibold tracking-wide text-slate-400 uppercase sm:w-auto dark:text-slate-500">
              {group.label}
            </span>
          )}
          {sortCohorts(group.cohorts).map((cohort) => (
            <NavLink
              key={cohort.id}
              to={buildLink(cohort.id)}
              replace
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition-colors',
                  isActive
                    ? 'bg-brand-600 text-white shadow-sm'
                    : cohort.kind === 'program'
                      ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700',
                )
              }
            >
              {cohort.name}
            </NavLink>
          ))}
        </div>
      ))}

      {onManage && (
        <div>
          <button
            type="button"
            onClick={onManage}
            className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700 dark:border-slate-600 dark:text-slate-300 dark:hover:border-brand-700 dark:hover:bg-brand-950/40 dark:hover:text-brand-200"
          >
            <Settings2 className="size-3.5" />
            Կառավարել էջերը՝ ավելացնել / ջնջել
          </button>
        </div>
      )}
    </nav>
  )
}
