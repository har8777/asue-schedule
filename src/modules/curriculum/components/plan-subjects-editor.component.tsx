import { BookOpen, ListTree, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Button } from '../../common/components/button.component'
import { ComboboxInput } from '../../common/components/combobox-input.component'
import { EmptyState } from '../../common/components/feedback.component'
import { SegmentedControl, SelectInput, TextInput } from '../../common/components/form-controls.component'
import { cn } from '../../common/utils/classnames'
import { groupPlanSubjects, subjectWithoutGroup } from '../curriculum.utils'
import type { CohortStream } from '../../schedule/schedule.types'
import {
  describeHours,
  entriesForHours,
  formatEntries,
  HOURS_STEP,
  MAX_SUBJECT_HOURS,
  MIN_SUBJECT_HOURS,
  PLAN_SEMESTERS,
  semesterName,
  SUGGESTED_HOURS,
  type PlanSemester,
} from '../curriculum.constants'
import type { PlanSubject, SubjectUsage } from '../curriculum.types'

interface AddSubjectForm {
  subject: string
  hours: string
}

interface PlanSubjectsEditorProps {
  /** Երկու կիսամյակի առարկաները միասին — բաժանումը կատարվում է այստեղ։ */
  subjects: PlanSubject[]
  usage: SubjectUsage[]
  streams: CohortStream[]
  canEdit: boolean
  suggestions: string[]
  /** Ընթացիկ կիսամյակը կարգավորումներից՝ ցուցակում նշելու համար։ */
  activeSemester: PlanSemester
  onAdd: (subject: string, hours: number, semester: PlanSemester) => Promise<void>
  /** Ավելացման ձևից՝ նոր առարկա (ընտրովի խմբում կրկնվողը ստանում է «(N-րդ հոսք)»)։ */
  onCreate: (subject: string, hours: number, semester: PlanSemester) => Promise<void>
  /** Ընտրովի առարկայի անվան փոփոխություն։ */
  onRename: (subject: string, semester: PlanSemester, name: string) => Promise<void>
  onRemove: (subject: string, semester: PlanSemester) => void
}

const subjectKey = (semester: PlanSemester, subject: string): string => `${semester}::${subject}`

/**
 * Ընտրովի առարկայի **խմբագրելի** անունը։ Սեղմելիս դառնում է դաշտ, Enter-ով կամ
 * դուրս գալիս պահպանվում է, Escape-ով՝ չեղարկվում։ «/կN» կոդը չի երևում և
 * պահպանվում է ինքնաշխատ։
 */
const EditableName = ({ name, onSave }: { name: string; onSave: (name: string) => Promise<void> }) => {
  const [draft, setDraft] = useState<string | null>(null)

  const commit = async (): Promise<void> => {
    if (draft === null) return
    const next = draft.replace(/\s+/g, ' ').trim()
    setDraft(null)
    if (next && next !== name) await onSave(next)
  }

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(name)}
        title="Սեղմեք՝ անունը փոխելու համար"
        className="min-w-0 flex-1 cursor-text truncate rounded px-1 py-0.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
      >
        {name}
      </button>
    )
  }
  return (
    <TextInput
      autoFocus
      value={draft}
      maxLength={190}
      aria-label="Առարկայի անունը"
      className="min-w-0 flex-1 py-1 text-sm"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if (event.key === 'Escape') {
          event.stopPropagation()
          setDraft(null)
        }
      }}
    />
  )
}

/**
 * Ժամաքանակի **խմբագրելի** դաշտը ցուցակում։ Պլանը հաստատելուց հետո թիվը փոխելու
 * համար այլևս պետք չէ տողը ջնջել և նորից ավելացնել. նոր արժեքը գրվում է նույն
 * տեղում և անմիջապես երևում (սևագրում, ինչպես ավելացնելիս)։
 */
const HoursField = ({
  hours,
  label,
  disabled,
  onSave,
}: {
  hours: number
  label: string
  disabled?: boolean
  onSave: (hours: number) => void | Promise<void>
}) => {
  const [draft, setDraft] = useState(String(hours))
  const [isSaving, setIsSaving] = useState(false)

  // Դրսից եկած նոր արժեքը (օր.՝ հաստատումից հետո) փոխարինում է չխմբագրվածը
  useEffect(() => {
    setDraft(String(hours))
  }, [hours])

  const commit = async (): Promise<void> => {
    const next = Number(draft)
    if (!Number.isFinite(next) || next < MIN_SUBJECT_HOURS || next > MAX_SUBJECT_HOURS) {
      setDraft(String(hours))
      return
    }
    if (next === hours) return
    setIsSaving(true)
    try {
      await onSave(next)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <span className="flex shrink-0 items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-xs font-bold text-brand-700 dark:bg-brand-900/40 dark:text-brand-100">
      <input
        type="number"
        inputMode="numeric"
        min={MIN_SUBJECT_HOURS}
        max={MAX_SUBJECT_HOURS}
        step={HOURS_STEP}
        value={draft}
        disabled={disabled || isSaving}
        aria-label={`${label}՝ ժամաքանակ`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          }
          if (event.key === 'Escape') setDraft(String(hours))
        }}
        className="w-12 cursor-pointer rounded border-0 bg-transparent px-1 py-0.5 text-right font-bold outline-none focus:bg-white focus:ring-2 focus:ring-brand-400 disabled:cursor-not-allowed dark:focus:bg-slate-900"
      />
      ժամ
    </span>
  )
}

/**
 * Առարկաների ցուցակը ժամաքանակով և հոսքերում լրացվածի ցուցիչով։ Պլանը պահում է
 * երկու կիսամյակն էլ, ուստի վերևում կա կիսամյակի ընտրիչ՝ առարկաների քանակով։
 */
export const PlanSubjectsEditor = ({
  subjects,
  usage,
  streams,
  canEdit,
  suggestions,
  activeSemester,
  onAdd,
  onCreate,
  onRename,
  onRemove,
}: PlanSubjectsEditorProps) => {
  const [semester, setSemester] = useState<PlanSemester>(activeSemester)
  const { register, control, handleSubmit, reset, setValue, watch, formState } = useForm<AddSubjectForm>({
    defaultValues: { subject: '', hours: String(SUGGESTED_HOURS[1]) },
  })
  const usageBySubject = new Map(usage.map((item) => [subjectKey(item.semester, item.subject), item]))
  const visible = subjects.filter((item) => item.semester === semester)
  // Ընտրովի/լեզվի խմբերը առանձին բաժնում են՝ մեկ տողով (նկար 12)
  const { plain, groups } = groupPlanSubjects(visible)

  /**
   * Տվյալ առարկան և իր խմբի մյուս անդամները։ Օտար լեզուները ցուցակում առանձին
   * տողեր են, բայց ժամաքանակը ընդհանուր է, ուստի փոփոխությունը վերաբերում է
   * բոլորին։ Խմբում չլինելու դեպքում վերադարձվում է միայն ինքը։
   */
  const sameGroupAs = (item: PlanSubject): PlanSubject[] =>
    item.group ? visible.filter((other) => other.group === item.group && other.semester === item.semester) : [item]
  const hoursValue = watch('hours')
  const previewEntries = Number(hoursValue) > 0 ? entriesForHours(Number(hoursValue)) : 0

  const submit = handleSubmit(async ({ subject, hours }) => {
    await onCreate(subject.trim(), Number(hours), semester)
    reset({ subject: '', hours })
  })

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegmentedControl<string>
          value={String(semester)}
          onChange={(value) => setSemester(Number(value) === 2 ? 2 : 1)}
          options={PLAN_SEMESTERS.map((value) => ({
            value: String(value),
            label: `${semesterName(value)} (${subjects.filter((item) => item.semester === value).length})`,
          }))}
        />
        {semester === activeSemester ? (
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Ընթացիկ կիսամյակն է — դասացուցակում առաջարկվում են այս առարկաները
          </span>
        ) : (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Ընթացիկը {semesterName(activeSemester)}-ն է (փոխվում է «Կարգավորումներ»-ում)
          </span>
        )}
      </div>
      {canEdit && (
        <form onSubmit={submit} className="mb-4 flex flex-col gap-2 sm:flex-row" noValidate>
          <div className="relative flex-1">
            <Controller
              control={control}
              name="subject"
              rules={{ required: true, maxLength: 200 }}
              render={({ field }) => (
                <ComboboxInput
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  options={suggestions}
                  placeholder="Դասընթացի անվանում"
                  hasError={Boolean(formState.errors.subject)}
                />
              )}
            />
          </div>
          <div className="flex gap-2 sm:w-64">
            <TextInput
              type="number"
              min={MIN_SUBJECT_HOURS}
              max={MAX_SUBJECT_HOURS}
              step={1}
              className="w-24"
              aria-label="Ժամաքանակ"
              hasError={Boolean(formState.errors.hours)}
              {...register('hours', {
                required: true,
                min: MIN_SUBJECT_HOURS,
                max: MAX_SUBJECT_HOURS,
                valueAsNumber: false,
              })}
            />
            <SelectInput
              className="flex-1"
              aria-label="Ընտրել ժամաքանակ"
              value={SUGGESTED_HOURS.includes(Number(hoursValue)) ? String(hoursValue) : ''}
              onChange={(event) => event.target.value && setValue('hours', event.target.value)}
            >
              <option value="">Ձեռքով</option>
              {SUGGESTED_HOURS.map((hours) => (
                <option key={hours} value={hours}>
                  {hours} ժամ — {formatEntries(entriesForHours(hours))} մուտք
                </option>
              ))}
            </SelectInput>
          </div>
          <Button type="submit" icon={<Plus className="size-4" />} isLoading={formState.isSubmitting}>
            Ավելացնել
          </Button>
        </form>
      )}
      {canEdit && previewEntries > 0 && (
        <p className="mb-4 -mt-2 text-xs text-slate-500 dark:text-slate-400">
          {hoursValue} ժամ = {formatEntries(previewEntries)} շաբաթական մուտք (ժամաքանակ ÷ 2 ÷ 16)
        </p>
      )}

      {visible.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="size-10" />}
          title={`${semesterName(semester)}ում դասընթացներ դեռ չկան`}
          description={canEdit ? 'Ավելացրեք դասընթաց և նշեք կիսամյակային ժամաքանակը։' : undefined}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {plain.map((item) => {
            const subjectUsage = usageBySubject.get(subjectKey(item.semester, item.subject))
            const limit = entriesForHours(item.hours)
            return (
              <li
                key={subjectKey(item.semester, item.subject)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  <BookOpen className="size-4 shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1 truncate font-semibold">{item.subject}</span>
                  {canEdit ? (
                    <HoursField
                      hours={item.hours}
                      label={item.subject}
                      // Օտար լեզուները նույն ժամաքանակն ունեն. մեկը փոխելիս
                      // խմբի մյուս լեզուներինն էլ է փոխվում
                      onSave={async (hours) => {
                        for (const member of sameGroupAs(item)) await onAdd(member.subject, hours, member.semester)
                      }}
                    />
                  ) : (
                    <span className="shrink-0 rounded-md bg-brand-50 px-2 py-1 text-xs font-bold text-brand-700 dark:bg-brand-900/40 dark:text-brand-100">
                      {item.hours} ժամ
                    </span>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onRemove(item.subject, item.semester)}
                      className="cursor-pointer rounded p-1 text-slate-300 hover:text-red-600"
                      aria-label={`Հեռացնել ${item.subject}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
                <p className="mt-1 pl-6 text-xs text-slate-500 dark:text-slate-400">{describeHours(item.hours)}</p>
                {subjectUsage && streams.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-1.5 pl-6">
                    {streams.map((stream) => {
                      const used = subjectUsage.usedByStream[stream.id] ?? 0
                      const isFull = used >= limit - 0.001
                      return (
                        <li
                          key={stream.id}
                          className={cn(
                            'rounded-md px-2 py-0.5 text-[11px] font-semibold',
                            used === 0
                              ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                              : isFull
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
                          )}
                        >
                          {stream.name}՝ {formatEntries(used)}/{formatEntries(limit)}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {groups.length > 0 && (
        <section className="mt-4">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-200">
            <ListTree className="size-4 text-slate-400" />
            Ընտրովի առարկաներ
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {groups.length}
            </span>
          </h3>
          <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
            Նույն խմբի տարբերակներից ուսանողը վերցնում է մեկը, ուստի ժամաքանակը ընդհանուր է, իսկ դասացուցակում խումբը
            զբաղեցնում է մեկ վանդակ։
          </p>
          <ul className="grid grid-cols-1 gap-2">
            {groups.map((group) => (
              <li
                key={group.code}
                className="flex gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex w-28 shrink-0 flex-col items-start gap-1 border-r border-dashed border-slate-200 pr-3 dark:border-slate-700">
                  <span
                    className={cn(
                      'rounded-md px-2 py-0.5 text-xs font-bold',
                      group.isElective
                        ? 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200'
                        : 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
                    )}
                  >
                    {group.label}
                  </span>
                  <span className="text-[11px] text-slate-400">{group.code}</span>
                  {canEdit ? (
                    // Խմբի ժամաքանակը ընդհանուր է, ուստի փոփոխությունը կիրառվում է բոլոր տարբերակներին
                    <HoursField
                      hours={group.hours}
                      label={group.label}
                      onSave={async (hours) => {
                        for (const member of group.members) await onAdd(member.subject, hours, member.semester)
                      }}
                    />
                  ) : (
                    <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700 dark:bg-brand-900/40 dark:text-brand-100">
                      {group.hours} ժամ
                    </span>
                  )}
                </div>
                <ul className="min-w-0 flex-1 space-y-1">
                  {group.members.map((member) => (
                    <li key={member.subject} className="flex items-center gap-2 text-sm">
                      {canEdit && group.isElective ? (
                        <EditableName
                          name={subjectWithoutGroup(member.subject)}
                          onSave={(name) => onRename(member.subject, member.semester, name)}
                        />
                      ) : (
                        <span className="min-w-0 flex-1 truncate">{subjectWithoutGroup(member.subject)}</span>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onRemove(member.subject, member.semester)}
                          className="shrink-0 cursor-pointer rounded p-1 text-slate-300 hover:text-red-600"
                          aria-label={`Հեռացնել ${member.subject}`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
