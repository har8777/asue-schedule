import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '../../common/components/button.component'
import { FormField, inputClassName, SelectInput, TextInput } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { useToast } from '../../common/components/toast.context'
import { getApiError, getErrorMessage } from '../../common/http/http-error'
import { cn } from '../../common/utils/classnames'
import type { Cohort } from '../../schedule/schedule.types'
import { EXAM_KINDS, EXAM_KIND_LABELS, MAX_EXAMS_PER_COHORT, type ExamKind } from '../exams.constants'
import { examsRequests } from '../exams.requests'
import type { Exam, ExamConflict, ExamConflictDetails, ExamPayload } from '../exams.types'
import { isRealExamDate } from '../exams.utils'
import { ExamConflictList } from './exam-conflict-list.component'

interface ExamFormValues {
  subject: string
  lecturer: string
  room: string
  date: string
  startTime: string
  endTime: string
  kind: ExamKind
  streamId: string
  note: string
}

const toFormValues = (exam: Exam | null): ExamFormValues => ({
  subject: exam?.subject ?? '',
  lecturer: exam?.lecturer ?? '',
  room: exam?.room ?? '',
  date: exam?.date ?? '',
  startTime: exam?.startTime ?? '09:00',
  endTime: exam?.endTime ?? '10:30',
  kind: exam?.kind ?? 'exam',
  streamId: exam?.streamId ?? '',
  note: exam?.note ?? '',
})

interface ExamFormModalProps {
  isOpen: boolean
  cohort: Cohort
  /** null՝ նոր գրառում, հակառակ դեպքում՝ խմբագրվողը։ */
  exam: Exam | null
  examCount: number
  onClose: () => void
  onSaved: (exam: Exam, isNew: boolean) => void
}

/**
 * Քննագրաֆիկի գրառման ձևը։ Պահպանումից առաջ ամսաթիվը, ժամերը և տեսակը
 * ստուգվում են այստեղ, իսկ դասախոսի/լսարանի բախումը վերադարձնում է սերվերը
 * (409)՝ ցուցադրվելով ձևի ներսում։
 */
export const ExamFormModal = ({ isOpen, cohort, exam, examCount, onClose, onSaved }: ExamFormModalProps) => {
  const toast = useToast()
  const [conflicts, setConflicts] = useState<ExamConflict[]>([])
  const { register, handleSubmit, reset, getValues, formState } = useForm<ExamFormValues>({
    defaultValues: toFormValues(exam),
  })
  const isEdit = exam !== null

  useEffect(() => {
    if (!isOpen) return
    reset(toFormValues(exam))
    setConflicts([])
  }, [isOpen, exam, reset])

  const onSubmit = async (values: ExamFormValues) => {
    setConflicts([])
    const payload: ExamPayload = {
      streamId: values.streamId || null,
      // Պաշտոնական ձևի դաշտերը խմբագրվում են նոր աղյուսակում. այստեղ
      // պահպանվում են եղածը, որպեսզի հին ձևը ոչինչ չջնջի։
      groupId: exam?.groupId ?? null,
      subject: values.subject.trim(),
      lecturer: values.lecturer.trim(),
      assistant: exam?.assistant ?? '',
      assistant2: exam?.assistant2 ?? '',
      room: values.room.trim(),
      date: values.date,
      startTime: values.startTime,
      endTime: values.endTime,
      kind: values.kind,
      form: exam?.form ?? 'oral',
      retake1Date: exam?.retake1Date ?? '',
      retake1Time: exam?.retake1Time ?? '',
      retake2Date: exam?.retake2Date ?? '',
      retake2Time: exam?.retake2Time ?? '',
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
          <TextInput
            placeholder="Օր.՝ Ա. Ադամյան"
            {...register('lecturer', {
              required: 'Մուտքագրեք դասախոսին',
              maxLength: { value: 100, message: 'Առավելագույնը 100 նիշ' },
            })}
          />
        </FormField>
        <FormField label="Լսարան" error={formState.errors.room?.message}>
          <TextInput
            placeholder="Օր.՝ 201"
            {...register('room', {
              required: 'Մուտքագրեք լսարանը',
              maxLength: { value: 50, message: 'Առավելագույնը 50 նիշ' },
            })}
          />
        </FormField>
        <FormField label="Ամսաթիվ" error={formState.errors.date?.message}>
          <TextInput
            type="date"
            {...register('date', {
              required: 'Ընտրեք ամսաթիվը',
              validate: (value) => isRealExamDate(value) || 'Ամսաթիվը անվավեր է',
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
          <TextInput type="time" {...register('startTime', { required: 'Նշեք սկիզբը' })} />
        </FormField>
        <FormField label="Ավարտ" error={formState.errors.endTime?.message}>
          <TextInput
            type="time"
            {...register('endTime', {
              required: 'Նշեք ավարտը',
              validate: (value) => value > (getValues('startTime') ?? '') || 'Ավարտը պետք է լինի սկզբից ուշ',
            })}
          />
        </FormField>
        <FormField label="Հոսք" hint="Դատարկ՝ քննությունը ընդհանուր է կուրսի բոլոր հոսքերի համար">
          <SelectInput {...register('streamId')}>
            <option value="">— Ամբողջ կուրսը —</option>
            {cohort.settings.streams.map((stream) => (
              <option key={stream.id} value={stream.id}>
                {stream.name}
              </option>
            ))}
          </SelectInput>
        </FormField>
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
