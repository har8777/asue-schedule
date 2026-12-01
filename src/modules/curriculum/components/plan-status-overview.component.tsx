import { CheckCircle2, CircleDashed, Clock3 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { ErrorState, PageLoader } from '../../common/components/feedback.component'
import { TextInput } from '../../common/components/form-controls.component'
import { Badge, Card } from '../../common/components/page-header.component'
import { useAsyncData } from '../../common/hooks/use-async-data'
import { cn } from '../../common/utils/classnames'
import { curriculumRequests } from '../curriculum.requests'
import type { FacultyPlanStatus, PlanStatusRow } from '../curriculum.types'

type PlanState = 'published' | 'pending' | 'missing'

/**
 * Կուրսի պլանի վիճակը մեկ բառով.
 * - `published` — հաստատված է և սևագրի հետ տարբերություն չկա,
 * - `pending` — կան չհաստատված փոփոխություններ (կամ պլանը դեռ հաստատված չէ, բայց սևագիր կա),
 * - `missing` — պլան դեռ չկա։
 */
export const planState = (row: PlanStatusRow): PlanState => {
  if (row.hasPendingChanges) return 'pending'
  if (row.isPublished) return 'published'
  return 'missing'
}

const STATE_META: Record<PlanState, { label: string; className: string }> = {
  published: { label: 'Հաստատված', className: 'text-emerald-600 dark:text-emerald-400' },
  pending: { label: 'Չհաստատված', className: 'text-amber-600 dark:text-amber-400' },
  missing: { label: 'Պլան չկա', className: 'text-slate-400' },
}

const StateIcon = ({ state }: { state: PlanState }) => {
  const className = cn('size-4 shrink-0', STATE_META[state].className)
  if (state === 'published') return <CheckCircle2 className={className} />
  if (state === 'pending') return <Clock3 className={className} />
  return <CircleDashed className={className} />
}

const countPending = (faculty: FacultyPlanStatus): number =>
  faculty.cohorts.filter((row) => planState(row) !== 'published').length

/**
 * Բոլոր կուրսերի ուսումնական պլանների վիճակը մեկ տեղում՝ որն է հաստատված,
 * որում կան չհաստատված փոփոխություններ և որտեղ պլան դեռ չկա։
 * Ֆակուլտետի անվան կողքին՝ ուշադրության կարիք ունեցողների քանակը։
 */
export const PlanStatusOverview = ({ initialFacultyId }: { initialFacultyId?: string }) => {
  const { data, error, isLoading, reload } = useAsyncData<FacultyPlanStatus[]>(() => curriculumRequests.status(), [])
  const [facultyId, setFacultyId] = useState(initialFacultyId ?? '')
  const [filter, setFilter] = useState('')

  const faculties = data ?? []
  const active = faculties.find((item) => item.facultyId === facultyId) ?? faculties[0] ?? null
  const totals = useMemo(() => {
    const rows = faculties.flatMap((faculty) => faculty.cohorts)
    return {
      all: rows.length,
      published: rows.filter((row) => planState(row) === 'published').length,
      pending: rows.filter((row) => planState(row) === 'pending').length,
      missing: rows.filter((row) => planState(row) === 'missing').length,
    }
  }, [faculties])

  const query = filter.trim().toLocaleLowerCase('hy')
  const rows = (active?.cohorts ?? []).filter((row) => !query || row.cohortName.toLocaleLowerCase('hy').includes(query))

  if (isLoading && !data) return <PageLoader />
  if (error) return <ErrorState message={error} onRetry={reload} />

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Պլանների վիճակ</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {totals.all} կուրս · {totals.published} հաստատված · {totals.pending} չհաստատված · {totals.missing} առանց պլանի
          </p>
        </div>
        <TextInput
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Զտել կուրսերը..."
          aria-label="Զտել կուրսերը"
          className="sm:w-56"
        />
      </div>

      <div className="-mx-1 flex flex-wrap gap-2 px-1">
        {faculties.map((faculty) => {
          const pending = countPending(faculty)
          const isActive = faculty.facultyId === active?.facultyId
          return (
            <button
              key={faculty.facultyId}
              type="button"
              onClick={() => setFacultyId(faculty.facultyId)}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors',
                isActive
                  ? 'border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-700 dark:bg-brand-900/40 dark:text-brand-100'
                  : 'border-slate-200 hover:border-brand-200 dark:border-slate-800',
              )}
            >
              <span className="max-w-56 truncate">{faculty.facultyName}</span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[11px]',
                  pending > 0
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
                )}
              >
                {pending > 0 ? pending : '✓'}
              </span>
            </button>
          )
        })}
      </div>

      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        {rows.map((row) => {
          const state = planState(row)
          const counts = state === 'pending' ? row.draftCounts : row.publishedCounts
          return (
            <li key={row.cohortId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
              <StateIcon state={state} />
              <Link
                to={`${APP_ROUTES.admin.curriculum}?cohortId=${row.cohortId}`}
                className="min-w-0 flex-1 font-medium hover:underline"
              >
                {row.cohortName}
              </Link>
              {!row.isCohortPublished && <Badge>սևագիր կուրս</Badge>}
              <span className="text-xs text-slate-500 dark:text-slate-400">
                1-ին՝ {counts[1]} · 2-րդ՝ {counts[2]}
              </span>
              <span className={cn('w-28 text-right text-xs font-semibold', STATE_META[state].className)}>
                {STATE_META[state].label}
              </span>
            </li>
          )
        })}
        {rows.length === 0 && (
          <li className="px-3 py-6 text-center text-sm text-slate-500">
            {active ? 'Կուրս չգտնվեց' : 'Ֆակուլտետներ չկան'}
          </li>
        )}
      </ul>
    </Card>
  )
}
