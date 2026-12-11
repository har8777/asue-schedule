import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Button } from '../../common/components/button.component'
import { ComboboxInput } from '../../common/components/combobox-input.component'
import { FormField, inputClassName, SelectInput, TextInput } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { useToast } from '../../common/components/toast.context'
import { getApiError, getErrorMessage } from '../../common/http/http-error'
import { cn } from '../../common/utils/classnames'
import type { Cohort } from '../../schedule/schedule.types'
import {
  EXAM_FORMS,
  EXAM_FORM_LABELS,
  EXAM_KINDS,
  EXAM_KIND_LABELS,
  MAX_EXAMS_PER_COHORT,
  type ExamForm,
  type ExamKind,
} from '../exams.constants'
import { examsRequests } from '../exams.requests'
import type { Exam, ExamConflict, ExamConflictDetails, ExamPayload, SubjectLecturers } from '../exams.types'
import { isRealExamDate } from '../exams.utils'
import { ExamConflictList } from './exam-conflict-list.component'

interface ExamFormValues {
  subject: string
  lecturer: string
  assistant: string
  assistant2: string
  room: string
  date: string
  startTime: string
  endTime: string
  kind: ExamKind
  form: ExamForm
  streamId: string
  groupId: string
  retake1Date: string
  retake1Time: string
  retake2Date: string
  retake2Time: string
  note: string
}

const toFormValues = (exam: Exam | null): ExamFormValues => ({
  subject: exam?.subject ?? '',
  lecturer: exam?.lecturer ?? '',
  assistant: exam?.assistant ?? '',
  assistant2: exam?.assistant2 ?? '',
  room: exam?.room ?? '',
  date: exam?.date ?? '',
  startTime: exam?.startTime ?? '09:00',
  endTime: exam?.endTime ?? '',
  kind: exam?.kind ?? 'exam',
  form: exam?.form ?? 'oral',
  streamId: exam?.streamId ?? '',
  groupId: exam?.groupId ?? '',
  retake1Date: exam?.retake1Date ?? '',
  retake1Time: exam?.retake1Time ?? '',
  retake2Date: exam?.retake2Date ?? '',
  retake2Time: exam?.retake2Time ?? '',
  note: exam?.note ?? '',
})

interface ExamFormModalProps {
  isOpen: boolean
  cohort: Cohort
  /** null՝ նոր գրառում, հակառակ դեպքում՝ խմբագրվողը։ */
  exam: Exam | null
  examCount: number
  /** Դասացուցակում առարկաները դասավանդողները՝ «Դասախոս»/«Սեմինարավար» դաշտերի առաջարկների համար։ */
  subjectLecturers?: SubjectLecturers[]
  onClose: () => void
  onSaved: (exam: Exam, isNew: boolean) => void
  /** Խմբագրման ժամանակ՝ ջնջելու կոճակը։ Չտրվելու դեպքում կոճակը չկա։ */
  onDelete?: (exam: Exam) => void
}

/**
 * Քննագրաֆիկի գրառման ձևը։ Պահպանումից առաջ ամսաթիվը, ժամերը և տեսակը
 * ստուգվում են այստեղ, իսկ դասախոսի/լսարանի բախումը վերադարձնում է սերվերը
 * (409)՝ ցուցադրվելով ձևի ներսում։
 */
/** Առարկաների անունների համեմատում՝ առանց բացատների, գծիկների և մեծատառերի։ */
const subjectKey = (value: string): string => value.toLocaleLowerCase('hy').replace(/[\s\-–—.,]/g, '')

export const ExamFormModal = ({
  isOpen,
  cohort,
  exam,
  examCount,
  subjectLecturers = [],
  onClose,
  onSaved,
  onDelete,
}: ExamFormModalProps) => {
  const toast = useToast()
  const [conflicts, setConflicts] = useState<ExamConflict[]>([])
  const { register, control, handleSubmit, reset, getValues, setValue, formState } = useForm<ExamFormValues>({
    defaultValues: toFormValues(exam),
  })
  const isEdit = exam !== null
  // Խմբերը կախված են ընտրված հոսքից
  const streamId = useWatch({ control, name: 'streamId' })
  const groups = cohort.settings.streams.find((stream) => stream.id === streamId)?.groups ?? []
  /**
   * Դասախոսի և սեմինարավարի առաջարկները. նախ՝ հենց այս առարկան դասացուցակում
   * դասավանդողները, իսկ եթե առարկան դասացուցակում դեռ չկա՝ կուրսի բոլոր դասախոսները։
   */
  const subject = useWatch({ control, name: 'subject' })
  const lecturerOptions = (() => {
    const key = subjectKey(subject ?? '')
    const matched = key ? subjectLecturers.filter((item) => subjectKey(item.subject) === key) : []
    const source = matched.length > 0 ? matched : subjectLecturers
    return [...new Set(source.flatMap((item) => item.lecturers))].sort((a, b) => a.localeCompare(b, 'hy'))
  })()

  useEffect(() => {
    if (!isOpen) return
    reset(toFormValues(exam))
    setConflicts([])
  }, [isOpen, exam, reset])

  const onSubmit = async (values: ExamFormValues) => {
    setConflicts([])
    const payload: ExamPayload = {
      streamId: values.streamId || null,
      groupId: values.groupId || null,
      subject: values.subject.trim(),
      lecturer: values.lecturer.trim(),
      assistant: values.assistant.trim(),
      assistant2: values.assistant2.trim(),
      room: values.room.trim(),
      date: values.date,
      startTime: values.startTime,
      // Դատարկ ավարտը սերվերը լրացնում է՝ սկզբից 2 ժամ հետո
      endTime: values.startTime ? values.endTime || undefined : undefined,
      kind: values.kind,
      form: values.form,
      retake1Date: values.retake1Date,
      retake1Time: values.retake1Time,
      retake2Date: values.retake2Date,
      retake2Time: values.retake2Time,
      note: values.note.trim(),
    }
    try {
      const saved = exam
        ? await examsRequests.update(cohort.id, exam.id, payload)
        : await examsRequests.create(cohort.id, payload)
      onSaved(saved, !isEdit)
    } catch (error) {
      const apiError = getApiError<ExamConflictDetails>(error)
      if (apiError?.details?.conflicts?.length) setConflicts(apiError.details.conflicts)
      toast.error(getErrorMessage(error))
    }
  }

  const isCapReached = !isEdit && examCount >= MAX_EXAMS_PER_COHORT

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={isEdit ? 'Խմբագրել քննությունը' : 'Նոր քննություն'}
      description={`${cohort.name} • Քննագրաֆիկ`}
      footer={
        <>
          {isEdit && onDelete && exam && (
            <Button
              variant="ghost"
              className="mr-auto text-red-600"
              icon={<Trash2 className="size-4" />}
              onClick={() => onDelete(exam)}
            >
              Ջնջել
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Չեղարկել
          </Button>
          <Button type="submit" form="exam-form" isLoading={formState.isSubmitting} disabled={isCapReached}>
            Պահպանել
          </Button>
        </>
      }
    >
      {isCapReached && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Այս կուրսն արդեն ունի {MAX_EXAMS_PER_COHORT} քննություն՝ սահմանաչափը լրացված է։
        </p>
      )}
      <form id="exam-form" onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
        <FormField label="Առարկա" error={formState.errors.subject?.message} className="sm:col-span-2">
          <TextInput
            placeholder="Օր.՝ Ֆինանսների հիմունքներ"
            {...register('subject', {
              required: 'Մուտքագրեք առարկան',
              maxLength: { value: 150, message: 'Առավելագույնը 150 նիշ' },
            })}
          />
        </FormField>
        <FormField label="Դասախոս" error={formState.errors.lecturer?.message}>
          <Controller
            control={control}
            name="lecturer"
            rules={{ maxLength: { value: 100, message: 'Առավելագույնը 100 նիշ' } }}
            render={({ field }) => (
              <ComboboxInput
                value={field.value ?? ''}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={lecturerOptions}
                hasError={Boolean(formState.errors.lecturer)}
                placeholder="Ընտրեք ցուցակից կամ գրեք անունը"
              />
            )}
          />
        </FormField>
        <FormField label="Սեմինարավար" error={formState.errors.assistant?.message} hint="Ոչ պարտադիր">
          <Controller
            control={control}
            name="assistant"
            rules={{ maxLength: { value: 100, message: 'Առավելագույնը 100 նիշ' } }}
            render={({ field }) => (
              <ComboboxInput
                value={field.value ?? ''}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={lecturerOptions}
                hasError={Boolean(formState.errors.assistant)}
                placeholder="Ընտրեք ցուցակից կամ գրեք անունը"
              />
            )}
          />
        </FormField>
        <FormField label="Երկրորդ սեմինարավար" error={formState.errors.assistant2?.message} hint="Ոչ պարտադիր">
          <Controller
            control={control}
            name="assistant2"
            rules={{ maxLength: { value: 100, message: 'Առավելագույնը 100 նիշ' } }}
            render={({ field }) => (
              <ComboboxInput
                value={field.value ?? ''}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={lecturerOptions}
                hasError={Boolean(formState.errors.assistant2)}
                placeholder="Ոչ պարտադիր"
              />
            )}
          />
        </FormField>
        <FormField label="Ամսաթիվ" error={formState.errors.date?.message}>
          <TextInput
            type="date"
            {...register('date', {
              // Օրը կարող է լրացվել հետո (պլանից ավելացված տողերում դատարկ է)
              validate: (value) => !value || isRealExamDate(value) || 'Ամսաթիվը անվավեր է',
            })}
          />
        </FormField>
        <FormField label="Տեսակ">
          <SelectInput {...register('kind')}>
            {EXAM_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {EXAM_KIND_LABELS[kind]}
              </option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label="Սկիզբ" error={formState.errors.startTime?.message}>
          <TextInput type="time" {...register('startTime')} />
        </FormField>
        <FormField
          label="Ավարտ"
          error={formState.errors.endTime?.message}
          hint="Ոչ պարտադիր. դատարկի դեպքում՝ սկզբից 2 ժամ հետո"
        >
          <TextInput
            type="time"
            {...register('endTime', {
              validate: (value) =>
                !value || !getValues('startTime') || value > getValues('startTime') || 'Ավարտը պետք է լինի սկզբից ուշ',
            })}
          />
        </FormField>
        <FormField label="Քննության ձև">
          <SelectInput {...register('form')}>
            {EXAM_FORMS.map((form) => (
              <option key={form} value={form}>
                {EXAM_FORM_LABELS[form]}
              </option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label="Հոսք" hint="Դատարկ՝ քննությունը ընդհանուր է կուրսի բոլոր հոսքերի համար">
          <SelectInput
            {...register('streamId', {
              // Հոսքը փոխելիս խումբը զրոյացվում է, որ օտար խումբ չմնա
              onChange: () => setValue('groupId', ''),
            })}
          >
            <option value="">— Ամբողջ կուրսը —</option>
            {cohort.settings.streams.map((stream) => (
              <option key={stream.id} value={stream.id}>
                {stream.name}
              </option>
            ))}
          </SelectInput>
        </FormField>
        <FormField
          label="Խումբ"
          hint={groups.length === 0 ? 'Այս հոսքը խմբերի բաժանված չէ' : 'Դատարկ՝ ամբողջ հոսքը'}
        >
          <SelectInput {...register('groupId')} disabled={groups.length === 0}>
            <option value="">— Ամբողջ հոսքը —</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </SelectInput>
        </FormField>

        <div className="rounded-xl border border-slate-200 p-4 sm:col-span-2 dark:border-slate-800">
          <p className="mb-3 font-semibold">Լուծարքներ</p>
          <div className="grid gap-4 sm:grid-cols-4">
            <FormField label="1-ին լուծարքի օր" error={formState.errors.retake1Date?.message}>
              <TextInput
                type="date"
                {...register('retake1Date', {
                  validate: (value) => !value || isRealExamDate(value) || 'Ամսաթիվը անվավեր է',
                })}
              />
            </FormField>
            <FormField label="1-ին լուծարքի ժամ">
              <TextInput type="time" {...register('retake1Time')} />
            </FormField>
            <FormField label="2-րդ լուծարքի օր" error={formState.errors.retake2Date?.message}>
              <TextInput
                type="date"
                {...register('retake2Date', {
                  validate: (value) => !value || isRealExamDate(value) || 'Ամսաթիվը անվավեր է',
                })}
              />
            </FormField>
            <FormField label="2-րդ լուծարքի ժամ">
              <TextInput type="time" {...register('retake2Time')} />
            </FormField>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Ոչ պարտադիր են։ Դատարկ թողնելու դեպքում պաշտոնական ձևում այդ վանդակները դատարկ են մնում։
          </p>
        </div>
        <FormField label="Նշում" hint="Ոչ պարտադիր, օր.՝ «Գրավոր աշխատանք»" className="sm:col-span-2">
          <textarea
            rows={3}
            placeholder="Լրացուցիչ տեղեկություն (ոչ պարտադիր)"
            className={cn(inputClassName, 'h-auto min-h-20 py-2')}
            {...register('note', { maxLength: { value: 300, message: 'Առավելագույնը 300 նիշ' } })}
          />
        </FormField>
      </form>
      {conflicts.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-bold text-red-700 dark:text-red-300">Հնարավոր չէ պահպանել՝ ժամերը համընկնում են</p>
          <ExamConflictList conflicts={conflicts} />
        </div>
      )}
    </Modal>
  )
}
