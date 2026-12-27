import { ArrowUpDown, LoaderCircle, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { isRoomActive, type FacultyCatalog } from '../../catalog/catalog.types'
import { Button } from '../../common/components/button.component'
import { useConfirm } from '../../common/components/confirm.context'
import { ComboboxInput } from '../../common/components/combobox-input.component'
import { normalizeOptionText } from '../../common/components/dropdown-list.component'
import { FormField, SegmentedControl } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { ResourcePicker } from '../../common/components/resource-picker.component'
import { useToast } from '../../common/components/toast.context'
import { useAsyncData } from '../../common/hooks/use-async-data'
import { formatEntries } from '../../curriculum/curriculum.constants'
import type { PlanSubject } from '../../curriculum/curriculum.types'
import { buildSubjectQuotas, findQuota, sharedElectiveCode, subjectGroupCode, subjectWithoutGroup } from '../../curriculum/curriculum.utils'
import { getErrorMessage } from '../../common/http/http-error'
import { cn } from '../../common/utils/classnames'
import { useConflictCheck } from '../hooks/use-conflict-check'
import { canonicalParts, contentInHalf, HALVES, hasSharedElective, isHalved, isWholeElective, partsOfHalf, type Half } from '../lesson-halves'
import { compactPart, expandPart } from '../lesson-rows'
import { DAY_LABELS, partLabel } from '../schedule.constants'
import { scheduleRequests } from '../schedule.requests'
import type { Cohort, Lesson, LessonKey, LessonPart, SlotOccupancy } from '../schedule.types'
import { buildResourceOptions, lecturersForSubject, resolveSlotLabel, siblingStreamPart, sortByPreferred } from '../schedule.utils'
import { ConflictList } from './conflict-list.component'

type LessonMode = 'single' | 'split'

interface LessonFormValues {
  mode: LessonMode
  parts: LessonPart[]
}

export interface LessonEditTarget {
  key: LessonKey
  lesson: Lesson | undefined
}

interface LessonEditorModalProps {
  cohort: Cohort
  catalog: FacultyCatalog
  /** Հաստատված ուսումնական պլանի առարկաները՝ ժամաքանակի սահմանաչափի համար։ */
  planSubjects: PlanSubject[]
  lessons: Lesson[]
  target: LessonEditTarget | null
  onClose: () => void
  /** Կանչվում է հաջող պահպանումից/ջնջումից հետո՝ նախկին և նոր արժեքներով (undo-ի համար)։ */
  onChanged: (key: LessonKey, before: LessonPart[] | null, after: Lesson | null) => void
  /**
   * Նոր լսարան ֆակուլտետի ցուցակում։ Տրվում է միայն գլխավոր ադմինին և «Լսարանի
   * ավելացում» թույլտվությամբ հաշիվներին. առանց դրա կոճակը չի երևում։
   */
  onAddRoom?: (room: string) => Promise<void>
}

const EMPTY_PART: LessonPart = { subject: '', lecturers: [], rooms: [] }
const EMPTY_OCCUPANCY: SlotOccupancy = { lecturers: [], rooms: [] }

const toFormValues = (lesson: Lesson | undefined): LessonFormValues => {
  // Պատուհանում դատարկ դաշտերը իրենց տեղում են (`''`), պահվում են տողերի համարները
  const parts = (lesson?.parts.length ? lesson.parts : [EMPTY_PART]).map(expandPart)
  if (isHalved(parts)) return { mode: 'split', parts: parts.map((part) => ({ ...part })) }
  // Սովորական համարիչ/հայտարարը. խմբագրիչում ամեն մասը գիտի իր կեսը
  if (parts.length === 2 && !isWholeElective(parts)) {
    return { mode: 'split', parts: parts.map((part, index): LessonPart => ({ ...part, half: index === 0 ? 1 : 2 })) }
  }
  return { mode: 'single', parts: parts.map((part) => ({ ...part })) }
}

/** Ձևի տողը կարող է դեռ կիսատ լինել, ուստի ամեն դաշտ ստուգվում է։ */
const cleanParts = (parts: (LessonPart | undefined)[] | undefined): LessonPart[] =>
  (parts ?? []).map((part) => {
    const subject = (part?.subject ?? '').trim()
    const half: Pick<LessonPart, 'half'> = part?.half ? { half: part.half } : {}
    return subject
      ? { subject, lecturers: part?.lecturers ?? [], rooms: part?.rooms ?? [], ...half }
      : { ...EMPTY_PART, ...half }
  })

/** Պատուհանի արժեքները → այն ձևը, որը պահվում և ստուգվում է։ */
const toPayload = (parts: LessonPart[]): LessonPart[] => canonicalParts(parts.map(compactPart))

export const LessonEditorModal = ({ cohort, catalog, planSubjects, lessons, target, onClose, onChanged, onAddRoom }: LessonEditorModalProps) => {
  const toast = useToast()
  const confirm = useConfirm()
  const [isDeleting, setIsDeleting] = useState(false)
  const [addingRoom, setAddingRoom] = useState<string | null>(null)
  const { control, handleSubmit, reset, setValue, setError, formState } = useForm<LessonFormValues>({
    defaultValues: toFormValues(undefined),
  })
  const { fields, replace } = useFieldArray({ control, name: 'parts' })
  const mode = useWatch({ control, name: 'mode' })
  const watchedParts = useWatch({ control, name: 'parts' }) ?? []

  useEffect(() => {
    if (target) reset(toFormValues(target.lesson))
  }, [target, reset])

  // Առարկան ընտրելուց հետո լսարանը/դասախոսը լրացվում են մյուս հոսքերի նույն դասից
  const editKey = target?.key
  // Բանալին փոխվում է միայն առարկա ընտրելիս, ուստի դասերի ցանկը ամեն
  // ստեղնահարումից հետո չի վերլուծվում
  const subjectsKey = watchedParts.map((part) => part?.subject ?? '').join('|')
  useEffect(() => {
    if (!editKey) return
    watchedParts.forEach((part, index) => {
      const subject = part?.subject?.trim()
      if (!subject) return
      if ((part?.rooms?.length ?? 0) > 0 || (part?.lecturers?.length ?? 0) > 0) return
      const sibling = siblingStreamPart(lessons, editKey, subject)
      if (!sibling) return
      if (sibling.rooms.length > 0) setValue(`parts.${index}.rooms`, sibling.rooms, { shouldDirty: true })
      if (sibling.lecturers.length > 0) setValue(`parts.${index}.lecturers`, sibling.lecturers, { shouldDirty: true })
    })
    // watchedParts-ը կարդացվում է, բայց կախվածությունը առարկաների բանալին է
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey, lessons, setValue, subjectsKey])

  /**
   * **Ընտրովի** խմբի անդամները ուսումնական պլանից՝ ըստ «/կN» կոդի։ Վանդակում
   * խումբը ցույց է տրվում ամբողջությամբ՝ ամեն առարկա իր դասախոսով և լսարանով։
   * Օտար լեզուները այստեղ չեն մտնում։
   */
  const groupMembers = useMemo(() => {
    const byCode = new Map<string, string[]>()
    for (const item of planSubjects) {
      // Օտար լեզուները սովորական առարկաներ են՝ վանդակը խմբով չի լրացվում
      if (!item.group || !item.isElective) continue
      byCode.set(item.group, [...(byCode.get(item.group) ?? []), item.subject])
    }
    return byCode
  }, [planSubjects])

  /**
   * Ընտրովի առարկա նշելիս վանդակը (կամ բաժանված դասի տվյալ կեսը) լրացվում է
   * **խմբի բոլոր տարբերակներով**։ Արդեն գրված դասախոսներն ու լսարանները պահպանվում են։
   */
  useEffect(() => {
    const current = cleanParts(watchedParts)
    const fillGroup = (scope: LessonPart[]): LessonPart[] | null => {
      const code = subjectGroupCode(scope[0]?.subject ?? '')
      const members = code ? groupMembers.get(code) : undefined
      // Մեկից ավելի առարկա արդեն կա (նաև՝ նույն խումբը) — ձեռք չենք տալիս
      if (!members || members.length < 2 || scope.filter((part) => part.subject).length > 1) return null
      const byName = new Map(scope.map((part) => [part.subject, part]))
      return members.map((name) => ({
        ...EMPTY_PART,
        ...byName.get(name),
        subject: name,
        ...(scope[0]?.half ? { half: scope[0].half } : {}),
      }))
    }
    const scopes = isHalved(current) ? HALVES.map((half) => current.filter((part) => part.half === half)) : [current]
    const filled = scopes.map(fillGroup)
    if (filled.some(Boolean)) replace(scopes.flatMap((scope, index) => filled[index] ?? scope))
    // Կախվածությունը ընտրված առարկաներն են. մնացածը կարդացվում է ընթացիկ վիճակից
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjectsKey, groupMembers, replace])

  const { conflicts, isChecking } = useConflictCheck(cohort.id, target?.key ?? null, toPayload(cleanParts(watchedParts)))
  // Նույն ժամին զբաղված դասախոսներ/լսարաններ. ցուցակում դրանք ոչ ակտիվ են
  const { data: occupancy } = useAsyncData(
    () => (target ? scheduleRequests.getOccupancy(cohort.id, target.key) : Promise.resolve(EMPTY_OCCUPANCY)),
    [cohort.id, target],
  )

  const catalogNames = useMemo(
    () => ({
      // Եթե կուրսն ունի հաստատված ուսումնական պլան, առաջարկվում են միայն պլանի առարկաները
      // Ընտրովի խմբի տարբերակները ցուցակում երևում են «Ընտրովի» պիտակով
      subjects:
        planSubjects.length > 0
          ? planSubjects.map((item) => ({
              value: item.subject,
              // Միայն ընտրովին է նշվում. օտար լեզուն սովորական առարկա է
              label: item.isElective ? `Ընտրովի՝ ${subjectWithoutGroup(item.subject)}` : item.subject,
            }))
          : catalog.subjects.map((item) => ({ value: item.name })),
      lecturers: catalog.lecturers.map((item) => item.name),
      // Տեղեկատուում չնշված լսարանը (օր.՝ դահլիճ) չի առաջարկվում
      rooms: catalog.rooms.filter(isRoomActive).map((item) => item.name),
    }),
    [catalog, planSubjects],
  )

  // Ցուցակի լսարանները և այս կուրսի դասերում արդեն եղածները (օր.՝ ներմուծված դասից)
  const knownRooms = useMemo(
    () =>
      new Set(
        [...catalogNames.rooms, ...lessons.flatMap((item) => item.parts.flatMap((part) => part.rooms))].map(normalizeOptionText),
      ),
    [catalogNames.rooms, lessons],
  )
  /** Տեղեկատուում կա, բայց նշված չէ դասերի համար։ */
  const isHiddenRoom = (room: string): boolean =>
    catalog.rooms.some((item) => !isRoomActive(item) && normalizeOptionText(item.name) === normalizeOptionText(room))
  const roomError = (room: string): string | undefined =>
    knownRooms.has(normalizeOptionText(room))
      ? undefined
      : isHiddenRoom(room)
        ? `«${room}» լսարանը նշված չէ դասերի համար։ Նշանը դրվում է Տեղեկատուում`
        : `«${room}» լսարանը ֆակուլտետի ցուցակում չկա։ ${
          onAddRoom ? 'Ընտրեք ցուցակից կամ ավելացրեք' : 'Ընտրեք ցուցակից կամ դիմեք գլխավոր ադմինիստրատորին'
        }`

  const addRoom = async (room: string): Promise<void> => {
    if (!onAddRoom) return
    setAddingRoom(room)
    try {
      await onAddRoom(room)
      toast.success(`«${room}» լսարանն ավելացվեց ֆակուլտետի ցուցակում`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setAddingRoom(null)
    }
  }

  if (!target) return null
  const { key, lesson } = target
  const stream = cohort.settings.streams.find((item) => item.id === key.streamId)
  // Ձեռքով փոխված ժամը, ինչպես աղյուսակի «Ժամ» սյունակում
  const slotLabel = resolveSlotLabel(cohort.settings, key.day, key.slot)
  const hasConflicts = conflicts.length > 0
  const currentParts = cleanParts(watchedParts)
  // Վանդակը ընտրովի խումբ է, երբ բոլոր մասերը նույն «/կN» կոդն ունեն
  const isSplit = isHalved(currentParts)
  const electiveCode = (() => {
    if (isSplit) return null
    const codes = currentParts.filter((part) => part.subject).map((part) => subjectGroupCode(part.subject))
    const first = codes[0]
    return codes.length > 1 && first && codes.every((code) => code === first) ? first : null
  })()
  // Ուսումնական պլանի ժամաքանակից ավել նշել հնարավոր չէ
  const quotas = buildSubjectQuotas(planSubjects, lessons, key, currentParts)
  const overQuota = [...quotas.values()].filter((quota) => quota.isOver)
  const isBlocked = hasConflicts || overQuota.length > 0

  /** Բաժանված դասի կեսերում դրված ընտրովի խմբերի կոդերը՝ [համարիչ, հայտարար]։ */
  const halfCodes = HALVES.map((half) => (isSplit ? sharedElectiveCode(partsOfHalf(currentParts, half)) : null))

  const changeMode = (nextMode: LessonMode) => {
    if (nextMode === mode) return
    setValue('mode', nextMode)
    if (nextMode === 'split') {
      // Եղածը (նաև ընտրովի խումբն ամբողջությամբ) դառնում է համարիչ
      replace([...currentParts.map((part): LessonPart => ({ ...part, half: 1 })), { ...EMPTY_PART, half: 2 }])
      return
    }
    const numerator = partsOfHalf(currentParts, 1)
    replace(numerator.some((part) => part.subject) ? numerator : partsOfHalf(currentParts, 2))
  }

  const swapHalves = () =>
    replace([
      ...partsOfHalf(currentParts, 2).map((part): LessonPart => ({ ...part, half: 1 })),
      ...partsOfHalf(currentParts, 1).map((part): LessonPart => ({ ...part, half: 2 })),
    ])

  /** Կեսում դրված խմբի փոխարեն ուրիշ առարկա ընտրելիս (կամ դաշտը մաքրելիս) խումբը հանվում է այդ կեսից։ */
  const replaceGroupInHalf = (half: Half | undefined, subject: string): void => {
    if (!half) return
    const current = partsOfHalf(currentParts, half)
    const isChosen = subject === '' || catalogNames.subjects.some((option) => option.value === subject)
    if (current.length < 2 || !isChosen) return
    // Նույն խմբի տարբերակն է — խումբը մնում է
    const code = subjectGroupCode(subject)
    if (code && current.some((part) => subjectGroupCode(part.subject) === code)) return
    replace(
      HALVES.flatMap((item) =>
        item === half ? [{ ...EMPTY_PART, subject, half }] : currentParts.filter((part) => part.half === item),
      ),
    )
  }

  /** Բախումներով դասը սերվերը մերժում է. պատուհանը մնում է բաց, և բախումները երևում են ներքևում։ */
  const save = async (parts: LessonPart[]): Promise<void> => {
    try {
      const result = await scheduleRequests.saveLesson(cohort.id, { ...key, parts })
      onChanged(key, lesson?.parts ?? null, result.lesson)
      toast.success('Դասը պահպանվեց')
      onClose()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const onSubmit = async (values: LessonFormValues) => {
    // Նույն լսարանը երկու դաշտում գրված լինելու դեպքում պահվում է մեկ անգամ
    const parts = toPayload(
      cleanParts(values.parts).map((part) => {
        const keys = part.rooms.map(normalizeOptionText)
        return { ...part, rooms: part.rooms.map((room, index) => (keys.indexOf(keys[index] ?? '') === index ? room : '')) }
      }),
    )
    const unknownRoom = parts.flatMap((part) => part.rooms).map(roomError).find(Boolean)
    if (unknownRoom) {
      toast.error(unknownRoom)
      return
    }
    if (parts.every((part) => !part.subject)) {
      setError('parts.0.subject', { message: 'Լրացրեք առնվազն մեկ առարկա կամ ջնջեք դասը' })
      return
    }
    // Ընդհանուր ընտրովին գրվում է բոլոր հոսքերում և փոխարինում այնտեղ եղած այլ դասը
    if (hasSharedElective(parts)) {
      // Կեսում դրված խումբը մյուս հոսքերում փոխարինում է միայն այդ կեսը
      const isReplaced = (item: Lesson): boolean =>
        isHalved(parts)
          ? HALVES.some((half) => {
              const code = sharedElectiveCode(partsOfHalf(parts, half))
              const existing = contentInHalf(item.parts, half)
              if (!code || existing.every((part) => !part.subject)) return false
              const existingCode = sharedElectiveCode(existing)
              return !existingCode || (existingCode !== code && existingCode !== sharedElectiveCode(contentInHalf(lesson?.parts, half)))
            })
          : sharedElectiveCode(item.parts) !== sharedElectiveCode(parts) && item.parts.some((part) => part.subject)
      const replaced = lessons.filter(
        (item) => item.day === key.day && item.slot === key.slot && item.streamId !== key.streamId && isReplaced(item),
      )
      if (replaced.length > 0) {
        const names = replaced
          .map((item) => cohort.settings.streams.find((stream) => stream.id === item.streamId)?.name ?? item.streamId)
          .join(', ')
        const isConfirmed = await confirm({
          title: 'Փոխարինե՞լ մյուս հոսքերի դասը',
          message: `Ընտրովին դրվում է բոլոր հոսքերում նույն ժամին։ Այս վանդակում արդեն դաս կա՝ ${names}։ Այն կփոխարինվի ընտրովիով։`,
          confirmText: 'Փոխարինել',
          isDanger: true,
        })
        if (!isConfirmed) return
      }
    }
    await save(parts)
  }

  const deleteLesson = async () => {
    const isShared = hasSharedElective(lesson?.parts)
    const isConfirmed = await confirm({
      title: 'Ջնջե՞լ դասը',
      message: isShared
        ? `${DAY_LABELS[key.day]}, ${slotLabel}։ Ընտրովին կջնջվի բոլոր հոսքերից։ Այս գործողությունը կարող եք հետարկել «Հետարկել» կոճակով։`
        : `${DAY_LABELS[key.day]}, ${slotLabel}, ${stream?.name ?? ''}։ Այս գործողությունը կարող եք հետարկել «Հետարկել» կոճակով։`,
      confirmText: 'Ջնջել',
      isDanger: true,
    })
    if (!isConfirmed) return
    setIsDeleting(true)
    try {
      await scheduleRequests.deleteLesson(cohort.id, key)
      onChanged(key, lesson?.parts ?? null, null)
      toast.success('Դասը ջնջվեց')
      onClose()
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      closeOnBackdrop={false}
      title={lesson ? 'Խմբագրել դասը' : 'Նոր դաս'}
      description={`${DAY_LABELS[key.day]} • ${slotLabel} • ${stream?.name ?? ''}`}
      footer={
        <>
          {lesson && (
            <Button
              variant="ghost"
              className="mr-auto text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
              icon={<Trash2 className="size-4" />}
              isLoading={isDeleting}
              onClick={deleteLesson}
            >
              Ջնջել
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Չեղարկել
          </Button>
          <Button
            type="submit"
            form="lesson-editor-form"
            isLoading={formState.isSubmitting}
            disabled={isBlocked}
            title={isBlocked ? 'Ուղղեք նշված խնդիրները՝ պահպանելու համար' : undefined}
          >
            Պահպանել
          </Button>
        </>
      }
    >
      <form id="lesson-editor-form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <SegmentedControl<LessonMode>
          value={mode}
          onChange={changeMode}
          className="w-full"
          options={[
            { value: 'single', label: 'Հիմնական' },
            { value: 'split', label: 'Համարիչ / Հայտարար' },
          ]}
        />
        {electiveCode && (
          <p className="rounded-lg bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
            Ընտրովի խումբ «{electiveCode}» — վանդակում խմբի բոլոր տարբերակներն են։ Ամեն առարկայի դիմաց նշեք իր
            դասախոսն ու լսարանը։
          </p>
        )}
        {halfCodes.some(Boolean) && (
          <div className="flex flex-col gap-1.5 rounded-lg bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
            <p>
              {halfCodes
                .flatMap((code, index) => (code ? [`${partLabel(index)}ում՝ ընտրովի խումբ «${code}»`] : []))
                .join(', ')}
              ։ Խումբը դրվում է բոլոր հոսքերում, իսկ մյուս կեսը կարող է մնալ դատարկ կամ ունենալ այլ առարկա։
            </p>
            <Button variant="secondary" size="sm" className="self-start" icon={<ArrowUpDown className="size-4" />} onClick={swapHalves}>
              Համարիչն ու հայտարարը փոխել տեղերով
            </Button>
          </div>
        )}

        {fields.map((field, index) => {
          const part = currentParts[index]
          const hasSubject = Boolean(watchedParts[index]?.subject?.trim())
          const quota = findQuota(quotas, watchedParts[index]?.subject ?? '')
          return (
            <fieldset
              key={field.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3 sm:p-4 dark:border-slate-700"
            >
              {electiveCode && (
                <legend className="px-1 text-xs font-bold text-violet-700 dark:text-violet-300">
                  {subjectWithoutGroup(watchedParts[index]?.subject ?? '')}
                </legend>
              )}
              {part?.half && (
                <legend
                  className={cn(
                    'px-1 text-xs font-bold',
                    halfCodes[part.half - 1] ? 'text-violet-700 dark:text-violet-300' : 'text-slate-500',
                  )}
                >
                  {partLabel(part.half - 1)}
                  {halfCodes[part.half - 1] && ` · ${subjectWithoutGroup(part.subject)}`}
                </legend>
              )}
              <FormField label="Առարկա" error={formState.errors.parts?.[index]?.subject?.message}>
                <Controller
                  control={control}
                  name={`parts.${index}.subject`}
                  render={({ field: subjectField }) => (
                    <ComboboxInput
                      ref={subjectField.ref}
                      value={subjectField.value}
                      onChange={(value) => {
                        subjectField.onChange(value)
                        replaceGroupInHalf(part?.half, value)
                      }}
                      onBlur={subjectField.onBlur}
                      options={catalogNames.subjects}
                      placeholder="Ընտրեք կամ գրեք առարկան"
                      hasError={Boolean(formState.errors.parts?.[index]?.subject)}
                    />
                  )}
                />
              </FormField>
              {quota && (
                <p
                  className={cn(
                    'rounded-lg px-2.5 py-1.5 text-xs font-semibold',
                    quota.isOver
                      ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                  )}
                >
                  {quota.hours} ժամ = {formatEntries(quota.limit)} մուտք։ {stream?.name ?? 'Հոսք'}՝ լրացված է{' '}
                  {formatEntries(quota.used)}, այս վանդակով՝ {formatEntries(quota.used + quota.added)}։
                  {quota.isOver && ' Ժամաքանակը գերազանցված է։'}
                  {quota.isOver && !isSplit && quota.used + 0.5 <= quota.limit + 0.001 && (
                    <> Մնացել է կես մուտք՝ վերևում ընտրեք «Համարիչ / Հայտարար»։</>
                  )}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  label="Դասախոս(ներ)"
                  hint={hasSubject ? 'Այս առարկան վարածները՝ ցուցակի սկզբում' : 'Նախ ընտրեք առարկան'}
                >
                  <Controller
                    control={control}
                    name={`parts.${index}.lecturers`}
                    render={({ field: tagField }) => (
                      <ResourcePicker
                        value={tagField.value}
                        onChange={tagField.onChange}
                        options={sortByPreferred(
                          buildResourceOptions(catalogNames.lecturers, occupancy?.lecturers ?? [], currentParts, index, 'lecturers'),
                          lecturersForSubject(lessons, watchedParts[index]?.subject ?? ''),
                        )}
                        placeholder="Դասախոս"
                        disabled={!hasSubject}
                        addLabel="Ավելացնել դասախոս"
                      />
                    )}
                  />
                </FormField>
                <FormField label="Լսարան(ներ)" hint={hasSubject ? 'Ընտրվում է միայն ցուցակից — նոր լսարանը ավելացվում է Տեղեկատուում' : undefined}>
                  <Controller
                    control={control}
                    name={`parts.${index}.rooms`}
                    render={({ field: tagField }) => (
                      <ResourcePicker
                        value={tagField.value}
                        onChange={tagField.onChange}
                        options={buildResourceOptions(catalogNames.rooms, occupancy?.rooms ?? [], currentParts, index, 'rooms')}
                        placeholder="Լսարան"
                        disabled={!hasSubject}
                        addLabel="Ավելացնել լսարան"
                        getError={roomError}
                        renderErrorAction={
                          onAddRoom &&
                          ((room) =>
                            isHiddenRoom(room) ? null : (
                              <Button
                                variant="secondary"
                                size="sm"
                                className="self-start"
                                icon={<Plus className="size-4" />}
                                isLoading={addingRoom === room}
                                onClick={() => void addRoom(room)}
                              >
                                {`Ավելացնել «${room}»-ը ցուցակում`}
                              </Button>
                            ))
                        }
                      />
                    )}
                  />
                </FormField>
              </div>
            </fieldset>
          )
        })}

        {isChecking && (
          <p className="flex items-center gap-2 text-xs text-slate-400">
            <LoaderCircle className="size-3.5 animate-spin" /> Ստուգվում են բախումները...
          </p>
        )}
        {!isChecking && conflicts.length > 0 && (
          <ConflictList conflicts={conflicts} current={{ cohortId: cohort.id, streamId: key.streamId }} />
        )}
      </form>
    </Modal>
  )
}
