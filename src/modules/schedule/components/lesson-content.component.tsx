import { DoorOpen, UserRound } from 'lucide-react'
import { subjectGroupCode, subjectGroupLabel, subjectWithoutGroup } from '../../curriculum/curriculum.utils'
import { cn } from '../../common/utils/classnames'
import { HALVES, isHalved, partsOfHalf } from '../lesson-halves'
import { partLabel } from '../schedule.constants'
import type { LessonPart } from '../schedule.types'

interface LessonContentProps {
  parts: LessonPart[]
  size?: 'sm' | 'md'
}

const PART_COLORS = [
  'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
]

/** Դասի բովանդակությունը՝ առարկա, դասախոս(ներ), լսարան(ներ)։ Բաժանված դասի մասերը ցուցադրվում են իրար տակ։ */
export const LessonContent = ({ parts, size = 'sm' }: LessonContentProps) => {
  // Ընտրովի խումբը կեսում է. ամեն կեսը՝ իր պիտակով և իր ամբողջ խմբով
  if (isHalved(parts)) {
    return (
      <div className="flex flex-col divide-y divide-dashed divide-slate-200 dark:divide-slate-700">
        {HALVES.map((half, index) => (
          <div key={half} className="flex flex-col gap-0.5 py-1 text-left first:pt-0 last:pb-0">
            <span className={cn('w-fit rounded px-1.5 py-px text-[10px] font-bold', PART_COLORS[index])}>{partLabel(index)}</span>
            <LessonContent parts={partsOfHalf(parts, half)} size={size} />
          </div>
        ))}
      </div>
    )
  }
  /**
   * Ընտրովի խումբը մեկ վանդակում ցույց է տալիս իր բոլոր տարբերակները, ուստի
   * «Համարիչ/Հայտարար» պիտակները այնտեղ տեղին չեն — դրանք միաժամանակ են։
   */
  // Միայն ընտրովին է մեկ վանդակում ցույց տրվում խմբով. օտար լեզուները սովորական
  // առարկաներ են, ուստի երկու լեզու համարիչ/հայտարարում խումբ չի համարվում
  const filled = parts.filter((part) => part.subject)
  const codes = filled.map((part) => subjectGroupCode(part.subject))
  const firstCode = codes[0]
  const isElective =
    codes.length > 1 &&
    Boolean(firstCode) &&
    codes.every((code) => code === firstCode) &&
    filled.every((part) => subjectGroupLabel(part.subject) === 'Ընտրովի')
  const isSplit = parts.length > 1 && !isElective
  return (
    <div
      className={cn(
        'flex flex-col',
        (isSplit || isElective) && 'divide-y divide-dashed divide-slate-200 dark:divide-slate-700',
      )}
    >
      {isElective && (
        <span className="mb-0.5 w-fit rounded bg-violet-100 px-1.5 py-px text-[10px] font-bold text-violet-800 dark:bg-violet-900/40 dark:text-violet-200">
          Ընտրովի {firstCode}
        </span>
      )}
      {parts.map((part, index) => (
        <div
          key={index}
          className={cn(
            'flex flex-col gap-0.5 text-left',
            (isSplit || isElective) && 'py-1 first:pt-0 last:pb-0',
            // Դատարկ կեսը ներկվում է մոխրագույն՝ ինչպես դատարկ վանդակները
            isSplit && !part.subject.trim() && '-mx-2 rounded bg-slate-100 px-2 dark:bg-slate-800/70',
          )}
        >
          {isSplit && (
            <span
              className={cn(
                'w-fit rounded px-1.5 py-px text-[10px] font-bold',
                PART_COLORS[index] ?? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
              )}
            >
              {partLabel(index)}
            </span>
          )}
          {part.subject ? (
            <>
              {/* «/կ5»-ով առարկան ընտրովի/լեզվի խումբ է՝ կոդի փոխարեն երևում է պիտակը */}
              {!isElective && subjectGroupLabel(part.subject) && (
                <span className="w-fit rounded bg-violet-100 px-1.5 py-px text-[10px] font-bold text-violet-800 dark:bg-violet-900/40 dark:text-violet-200">
                  {subjectGroupLabel(part.subject)}
                </span>
              )}
              <span className={cn('leading-snug font-semibold', size === 'sm' ? 'text-xs' : 'text-sm')}>
                {subjectWithoutGroup(part.subject)}
              </span>
              {part.lecturers.length > 0 && (
                <span className="flex items-start gap-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  <UserRound className="mt-px size-3 shrink-0" aria-hidden />
                  {part.lecturers.join(', ')}
                </span>
              )}
              {part.rooms.length > 0 && (
                <span className="flex items-center gap-1 text-[11px] font-bold text-brand-700 dark:text-brand-100">
                  <DoorOpen className="size-3 shrink-0" aria-hidden />
                  <span className="font-mono">{part.rooms.join(', ')}</span>
                </span>
              )}
            </>
          ) : (
            <span className="text-xs text-slate-400">Դատարկ</span>
          )}
        </div>
      ))}
    </div>
  )
}
