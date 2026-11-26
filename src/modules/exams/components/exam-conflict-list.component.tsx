import { DoorOpen, TriangleAlert, UserRound } from 'lucide-react'
import { formatExamDate } from '../exams.utils'
import type { ExamConflict } from '../exams.types'

const KIND_LABEL = { lecturer: 'Դասախոս', room: 'Լսարան' } as const

/** Սերվերի 409 պատասխանից ստացված բախումների ցուցակը՝ առարկայով և կուրսով։ */
export const ExamConflictList = ({ conflicts }: { conflicts: ExamConflict[] }) => (
  <ul className="flex flex-col gap-2">
    {conflicts.map((conflict, index) => {
      const Icon = conflict.kind === 'lecturer' ? UserRound : DoorOpen
      return (
        <li
          key={`${conflict.kind}-${conflict.name}-${index}`}
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900/60 dark:bg-red-950/30"
        >
          <div className="flex flex-wrap items-center gap-2 font-semibold text-red-900 dark:text-red-200">
            <TriangleAlert className="size-4 shrink-0" />
            <Icon className="size-4 shrink-0" />
            <span>
              {KIND_LABEL[conflict.kind]}՝ «{conflict.name}»
            </span>
            <span className="rounded-md bg-white/70 px-1.5 py-0.5 text-xs font-bold dark:bg-black/30">
              {formatExamDate(conflict.date)} • {conflict.startTime}–{conflict.endTime}
            </span>
          </div>
          <p className="mt-1 text-xs text-red-800 dark:text-red-300">Այս ժամին արդեն զբաղված է՝</p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {conflict.locations.map((location) => (
              <li
                key={location.examId}
                className="rounded-md bg-white/80 px-2 py-1 text-xs font-medium text-slate-700 dark:bg-slate-900/60 dark:text-slate-300"
              >
                «{location.subject}» — {location.cohortName}
                {location.streamName ? ` • ${location.streamName}` : ''} • Լսարան {location.room}
              </li>
            ))}
          </ul>
        </li>
      )
    })}
  </ul>
)
