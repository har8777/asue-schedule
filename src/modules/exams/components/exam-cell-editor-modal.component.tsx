import { Check, Rows3 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '../../common/components/button.component'
import { ComboboxInput } from '../../common/components/combobox-input.component'
import { FormField, TextInput } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { getApiError, getErrorMessage } from '../../common/http/http-error'
import { cn } from '../../common/utils/classnames'
import type { Cohort } from '../../schedule/schedule.types'
import {
  EXAM_CELL_LABELS,
  examCellValue,
  examDaysOfSameStudents,
  isExamDateField,
  isExamStaffField,
  isExamTimeField,
  lecturerSuggestions,
  toExamPayload,
  type ExamCellField,
} from '../exams.cells'
import { EXAM_FORMS, EXAM_FORM_LABELS, EXAM_KINDS, EXAM_KIND_LABELS, type ExamForm, type ExamKind } from '../exams.constants'
import { formatOfficialDate } from '../exams.official'
import { examsRequests } from '../exams.requests'
import type { Exam, ExamConflict, ExamConflictDetails, ExamPayload, ExamRules, SubjectLecturers } from '../exams.types'
import { isRealExamDate } from '../exams.utils'
import { ExamConflictList } from './exam-conflict-list.component'

/** Ո՞ր վանդակն է խմբագրվում։ */
export interface ExamCellTarget {
  exam: Exam
  field: ExamCellField
}

interface ExamCellEditorModalProps {
  cohort: Cohort
  /** null՝ պատուհանը փակ է։ */
  target: ExamCellTarget | null
  /** Կուրսի բոլոր տողերը՝ նույն ուսանողների մյուս քննությունների օրերը ցույց տալու համար։ */
  exams: Exam[]
  subjectLecturers: SubjectLecturers[]
  /** Կուրսի կանոնները (առկա բակալավրիատ՝ մեկ օր հանգիստ քննությունների միջև)։ */
  rules?: ExamRules
  onClose: () => void
  onSaved: (exam: Exam) => void
  /** Բացում է ամբողջ տողի ձևը (բոլոր դաշտերը և ջնջելը)։ */
  onOpenRow: (exam: Exam) => void
}

interface Choice {
  value: string
  label: string
}

/** Տարբերակների ցանկ՝ մեկի ընտրությամբ։ */
const ChoiceList = ({ choices, value, onChange }: { choices: Choice[]; value: string; onChange: (value: string) => void }) => (
  <div role="radiogroup" className="flex flex-col gap-1.5">
    {choices.map((choice) => {
      const isSelected = choice.value === value
      return (
        <button
          key={choice.value}
          type="button"
          role="radio"
          aria-checked={isSelected}
          onClick={() => onChange(choice.value)}
          className={cn(
            'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
            isSelected
              ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800 dark:bg-brand-950/40 dark:text-brand-100'
              : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800',
          )}
        >
          <span>{choice.label}</span>
          {isSelected && <Check className="size-4 shrink-0" />}
        </button>
      )
    })}
  </div>
)

/** Տեքստային վանդակները՝ անուններ, ամսաթվեր և ժամեր։ */
type TextCellField = Exclude<ExamCellField, 'streamId' | 'groupId' | 'kind' | 'form'>

/** Վանդակի նոր արժեքից՝ սերվերին ուղարկվող փոփոխությունը։ */
const toChanges = (field: ExamCellField, value: string): Partial<ExamPayload> => {
  switch (field) {
    // Հոսքը փոխելիս խումբը զրոյացվում է, որ օտար խումբ չմնա
    case 'streamId':
      return { streamId: value || null, groupId: null }
    case 'groupId':
      return { groupId: value || null }
    case 'kind':
      return { kind: value as ExamKind }
    case 'form':
      return { form: value as ExamForm }
    default: {
      const changes: Partial<Record<TextCellField, string>> = {}
      changes[field] = value.trim()
      return changes
    }
  }
}

const validate = (field: ExamCellField, value: string): string | null => {
  if (field === 'subject') {
    if (!value.trim()) return 'Մուտքագրեք առարկան'
    if (value.trim().length > 150) return 'Առավելագույնը 150 նիշ'
  }
  if (isExamStaffField(field) && value.trim().length > 100) return 'Առավելագույնը 100 նիշ'
  if (isExamDateField(field) && value && !isRealExamDate(value)) return 'Ամսաթիվը անվավեր է'
  return null
}

/**
 * Պաշտոնական աղյուսակի **մեկ վանդակի** փոքր պատուհանը. ցույց է տալիս միայն
 * այդ սյունակին վերաբերող տվյալները և փոխում է միայն այդ վանդակը։ Ամբողջ
 * տողի ձևը մնում է հասանելի «Ամբողջ տողը» կոճակով։
 *
 * Էջը պատուհանին տալիս է `key`՝ ըստ վանդակի, ուստի ամեն բացում սկսվում է
 * վանդակի ընթացիկ արժեքից։
 */
export const ExamCellEditorModal = ({
  cohort,
  target,
  exams,
  subjectLecturers,
  rules,
  onClose,
  onSaved,
  onOpenRow,
}: ExamCellEditorModalProps) => {
  const [value, setValue] = useState(() => (target ? examCellValue(target.exam, target.field) : ''))
  const [error, setError] = useState('')
  const [conflicts, setConflicts] = useState<ExamConflict[]>([])
  const [isSaving, setIsSaving] = useState(false)

  if (!target) return null
  const { exam, field } = target

  const stream = cohort.settings.streams.find((item) => item.id === exam.streamId)
  const group = stream?.groups?.find((item) => item.id === exam.groupId)
  const rowLabel = [exam.subject, stream?.name, group && `${group.name} խումբ`].filter(Boolean).join(' • ')

  const save = async (event?: FormEvent) => {
    event?.preventDefault()
    const problem = validate(field, value)
    if (problem) {
      setError(problem)
      return
    }
    // Ոչինչ չի փոխվել՝ հարցում ուղարկելու կարիք չկա
    if (value.trim() === examCellValue(exam, field)) {
      onClose()
      return
    }
    setError('')
    setConflicts([])
    setIsSaving(true)
    try {
      onSaved(await examsRequests.update(cohort.id, exam.id, toExamPayload(exam, toChanges(field, value))))
    } catch (saveError) {
      const apiError = getApiError<ExamConflictDetails>(saveError)
      if (apiError?.details?.conflicts?.length) setConflicts(apiError.details.conflicts)
      setError(getErrorMessage(saveError))
    } finally {
      setIsSaving(false)
    }
  }

  const renderField = () => {
    if (field === 'streamId') {
      return (
        <ChoiceList
          value={value}
          onChange={setValue}
          choices={[
            { value: '', label: '— Ամբողջ կուրսը —' },
            ...cohort.settings.streams.map((item) => ({ value: item.id, label: item.name })),
          ]}
        />
      )
    }
    if (field === 'groupId') {
      const groups = stream?.groups ?? []
      return (
        <>
          <ChoiceList
            value={value}
            onChange={setValue}
            choices={[
              { value: '', label: '— Ամբողջ հոսքը —' },
              ...groups.map((item) => ({ value: item.id, label: `${item.name} խումբ` })),
            ]}
          />
          {groups.length === 0 && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Այս հոսքը խմբերի բաժանված չէ։</p>
          )}
        </>
      )
    }
    if (field === 'kind') {
      return (
        <ChoiceList
          value={value}
          onChange={setValue}
          choices={EXAM_KINDS.map((kind) => ({ value: kind, label: EXAM_KIND_LABELS[kind] }))}
        />
      )
    }
    if (field === 'form') {
      return (
        <ChoiceList
          value={value}
          onChange={setValue}
          choices={EXAM_FORMS.map((form) => ({ value: form, label: EXAM_FORM_LABELS[form] }))}
        />
      )
    }
    if (field === 'subject') {
      const subjects = [...new Set([...subjectLecturers.map((item) => item.subject), ...exams.map((item) => item.subject)])].sort(
        (a, b) => a.localeCompare(b, 'hy'),
      )
      return (
        <FormField label="Առարկա" hint="Ընտրեք ցուցակից կամ գրեք անվանումը">
          <ComboboxInput value={value} onChange={setValue} options={subjects} hasError={Boolean(error)} />
        </FormField>
      )
    }
    if (isExamStaffField(field)) {
      const { own, all } = lecturerSuggestions(subjectLecturers, exam.subject)
      return (
        <div className="flex flex-col gap-3">
          {own.length > 0 ? (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Այս առարկան դասացուցակում դասավանդում են
              </p>
              <ChoiceList value={value} onChange={setValue} choices={own.map((name) => ({ value: name, label: name }))} />
            </div>
          ) : (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
              Այս առարկան կուրսի դասացուցակում դեռ չկա, ուստի դասախոսների ցանկ չկա։ Ընտրեք կուրսի դասախոսներից կամ գրեք անունը։
            </p>
          )}
          <FormField label={own.length > 0 ? 'Կամ ուրիշ դասախոս' : EXAM_CELL_LABELS[field]} hint="Դատարկ թողնելիս վանդակը մաքրվում է">
            <ComboboxInput
              value={value}
              onChange={setValue}
              options={all}
              hasError={Boolean(error)}
              placeholder="Ընտրեք ցուցակից կամ գրեք անունը"
            />
          </FormField>
        </div>
      )
    }
    if (isExamDateField(field)) {
      const taken = examDaysOfSameStudents(exams, exam, field, rules)
      return (
        <div className="flex flex-col gap-3">
          <FormField label={EXAM_CELL_LABELS[field]} hint="Դատարկ թողնելիս վանդակը մաքրվում է">
            <TextInput type="date" value={value} hasError={Boolean(error)} onChange={(event) => setValue(event.target.value)} />
          </FormField>
          {taken.length > 0 && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
              Այս ուսանողները արդեն քննություն ունեն՝ <b>{taken.map(formatOfficialDate).join(', ')}</b>։ Այդ օրերը և դրանց
              նախորդ ու հաջորդ օրերը փակ են՝ քննությունների միջև պետք է լինի առնվազն մեկ օր հանգիստ։
            </p>
          )}
        </div>
      )
    }
    if (isExamTimeField(field)) {
      return (
        <FormField label={EXAM_CELL_LABELS[field]} hint="Դատարկ թողնելիս վանդակը մաքրվում է">
          <TextInput type="time" value={value} hasError={Boolean(error)} onChange={(event) => setValue(event.target.value)} />
        </FormField>
      )
    }
    return null
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="sm"
      // Կարճ պատուհան է՝ բացվում է էկրանի մեջտեղում
      align="center"
      // Կողքը սեղմելը չի փակում՝ կիսատ լրացրածը չկորչի
      closeOnBackdrop={false}
      title={EXAM_CELL_LABELS[field]}
      description={rowLabel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Չեղարկել
          </Button>
          <Button type="submit" form="exam-cell-form" isLoading={isSaving}>
            Պահպանել
          </Button>
        </>
      }
    >
      <form id="exam-cell-form" onSubmit={save} noValidate>
        {renderField()}
      </form>
      {error && <p className="mt-3 text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>}
      {conflicts.length > 0 && (
        <div className="mt-3">
          <ExamConflictList conflicts={conflicts} />
        </div>
      )}
      {/* Նեղ պատուհանի ստորին տողում երեք կոճակ չի տեղավորվում, ուստի սա այստեղ է */}
      <Button
        variant="ghost"
        size="sm"
        className="mt-3 -ml-2"
        icon={<Rows3 className="size-4" />}
        onClick={() => onOpenRow(exam)}
      >
        Ամբողջ տողը
      </Button>
    </Modal>
  )
}
