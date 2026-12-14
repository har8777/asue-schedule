import { Building2, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '../../common/utils/classnames'
import type { FacultyWithCohorts } from '../../faculties/faculties.types'
import { groupCohorts } from '../../faculties/faculties.utils'
import type { Cohort } from '../../schedule/schedule.types'
import { sortExamCohorts } from '../exams.utils'

interface ExamFacultyGridProps {
  faculties: FacultyWithCohorts[]
  /** Ֆակուլտետի էջի հղումը՝ քարտի ցանկացած կետի վրա սեղմելիս (բացի կուրսի կոճակներից)։ */
  buildFacultyLink: (facultyId: string) => string
  /** Կուրսի հղումը՝ ուղիղ քննագրաֆիկ կամ խմբագրիչ։ */
  buildLink: (cohortId: string) => string
  renderBadge?: (cohort: Cohort) => ReactNode
  isDimmed?: (cohort: Cohort) => boolean
  /** Ֆակուլտետի կողքի ընդհանուր թիվը (օր.՝ բոլոր քննությունները)։ */
  facultyCount?: (faculty: FacultyWithCohorts) => number
  /** Ֆակուլտետի վերնագրի տակի նշումը (օր.՝ հաստատման քայլը)։ */
  renderFacultyNote?: (faculty: FacultyWithCohorts) => ReactNode
}

/**
 * «Քննագրաֆիկ» բաժնի գլխավոր ցանցը։
 *
 * Երկու ճանապարհ՝ **ֆակուլտետի քարտի ցանկացած կետը** տանում է ֆակուլտետի էջ,
 * որտեղ կուրսերն ավելի ընդարձակ են ներկայացված, իսկ կուրսի կոճակները
 * շարունակում են ուղիղ բացել ուզած կուրսը՝ առանց ֆակուլտետ մտնելու։ Նույնը
 * «Դասացուցակներ» էջում է (CohortLinkGrid)։
 */
export const ExamFacultyGrid = ({
  faculties,
  buildFacultyLink,
  buildLink,
  renderBadge,
  isDimmed,
  facultyCount,
  renderFacultyNote,
}: ExamFacultyGridProps) => (
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
    {faculties.map((faculty) => {
      const total = facultyCount?.(faculty) ?? 0
      return (
        <article
          key={faculty.id}
          className="group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:border-brand-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
        >
          {/* Ամբողջ քարտը ծածկող հղում. կուրսի կոճակները դրա վրա են (relative z-10)։
              Հղումը հղման մեջ դնել չի կարելի, դրա համար այն առանձին շերտ է։ */}
          <Link
            to={buildFacultyLink(faculty.id)}
            className="absolute inset-0 rounded-2xl"
            aria-label={`Բացել ֆակուլտետը՝ ${faculty.name}`}
          />
          <div className="mb-3 flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-600 group-hover:text-white dark:bg-brand-900/40 dark:text-brand-100">
              <Building2 className="size-5" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <h2 className="flex items-center gap-1 leading-snug font-bold group-hover:text-brand-700 dark:group-hover:text-brand-200">
                <span className="min-w-0">{faculty.name}</span>
                <ChevronRight className="size-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600 dark:text-slate-600" />
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {faculty.dean ? `Դեկան՝ ${faculty.dean}` : 'Բացել ֆակուլտետը'}
                {total > 0 && <span className="ml-2 font-semibold tabular-nums">{total} քննություն</span>}
              </p>
            </div>
          </div>
          {renderFacultyNote?.(faculty)}

          <div className="flex flex-col gap-3">
            {groupCohorts(faculty, sortExamCohorts).map((group) => (
              <div key={group.division?.id ?? 'main'}>
                {group.division && (
                  <p className="mb-1.5 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    {group.division.name}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {group.cohorts.map((cohort) => {
                    const dimmed = isDimmed?.(cohort) ?? false
                    return (
                      <Link
                        key={cohort.id}
                        to={buildLink(cohort.id)}
                        className={cn(
                          'relative z-10 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-colors',
                          dimmed
                            ? 'bg-white text-slate-400 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-600 dark:bg-slate-900 dark:text-slate-500 dark:ring-slate-700 dark:hover:text-slate-300'
                            : cohort.kind === 'program'
                              ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-700 hover:bg-brand-600 hover:text-white dark:bg-slate-800 dark:text-slate-200',
                        )}
                      >
                        {cohort.name}
                        {renderBadge?.(cohort)}
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </article>
      )
    })}
  </div>
)
