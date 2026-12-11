import { Check, Globe, History, LockOpen, Send, Undo2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '../../common/components/button.component'
import { useConfirm } from '../../common/components/confirm.context'
import { FormField, inputClassName } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { Card } from '../../common/components/page-header.component'
import { useToast } from '../../common/components/toast.context'
import { getErrorMessage } from '../../common/http/http-error'
import { cn } from '../../common/utils/classnames'
import { formatDateTime } from '../../common/utils/format'
import { examApprovalRequests } from '../exam-approval.requests'
import {
  EXAM_STATUS_DETAILS,
  EXAM_STATUSES,
  EXAM_STEP_LABELS,
  type ExamApprovalAction,
  type ExamStatus,
  type FacultyExamApproval,
} from '../exam-approval.types'

interface ExamApprovalPanelProps {
  approval: FacultyExamApproval
  facultyName: string
  /** Կուրսի էջում՝ ընթացիկ կուրսը։ Ֆակուլտետի էջում չի տրվում։ */
  cohort?: { id: string; name: string }
  onChanged: (next: FacultyExamApproval) => void
}

const MAX_NOTE = 500

const HISTORY_LABELS: Record<ExamApprovalAction, string> = {
  submit: 'Փոխդեկանը հաստատեց և ուղարկեց ստուգման',
  review: 'Բաժնի պետը հաստատեց',
  approve: 'Պրոռեկտորը հաստատեց',
  publish: 'Հրապարակվեց',
  return: 'Վերադարձվեց լրացման',
  request: 'Խնդրվեց խմբագրման թույլտվություն',
}

/** Առաջ տանող գործողությունների հաստատման հարցը։ */
const FORWARD_CONFIRM: Record<'submit' | 'review' | 'approve' | 'publish', { title: string; message: string; confirmText: string }> = {
  submit: {
    title: 'Հաստատե՞լ և ուղարկել ստուգման',
    message:
      'Քննագրաֆիկը կուղարկվի ակադեմիական կազմի սպասարկման բաժնի պետին։ Դրանից հետո խմբագրումը Ձեզ համար կփակվի. փոփոխության համար պետք կլինի թույլտվություն խնդրել։',
    confirmText: 'Հաստատել',
  },
  review: {
    title: 'Հաստատե՞լ քննագրաֆիկը',
    message: 'Հաստատելուց հետո քննագրաֆիկը կանցնի պրոռեկտորին։',
    confirmText: 'Հաստատել',
  },
  approve: {
    title: 'Հաստատե՞լ քննագրաֆիկը',
    message: 'Հաստատելուց հետո գլխավոր ադմինիստրատորը կկարողանա հրապարակել այն։',
    confirmText: 'Հաստատել',
  },
  publish: {
    title: 'Հրապարակե՞լ քննագրաֆիկը',
    message: 'Հրապարակելուց հետո քննագրաֆիկը կտեսնեն բոլորը՝ առանց մուտքի, ինչպես դասացուցակը։',
    confirmText: 'Հրապարակել',
  },
}

/** Շղթայի քայլերը՝ անցածը նշված, ընթացիկը՝ ընդգծված։ */
const Steps = ({ status }: { status: ExamStatus }) => {
  const current = EXAM_STATUSES.indexOf(status)
  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-xs font-semibold">
      {EXAM_STATUSES.map((step, index) => {
        const isDone = index < current || status === 'published'
        const isCurrent = index === current && status !== 'published'
        return (
          <li key={step} className="flex items-center gap-1">
            {index > 0 && <span className="mx-1 h-px w-4 bg-slate-300 sm:w-6 dark:bg-slate-700" aria-hidden />}
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1',
                isDone && 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
                isCurrent && 'bg-brand-600 text-white',
                !isDone && !isCurrent && 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
              )}
              aria-current={isCurrent ? 'step' : undefined}
            >
              {isDone ? <Check className="size-3.5" /> : <span className="tabular-nums">{index + 1}</span>}
              {EXAM_STEP_LABELS[step]}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

const Notice = ({ tone, children }: { tone: 'amber' | 'slate'; children: ReactNode }) => (
  <p
    className={cn(
      'rounded-xl px-3 py-2 text-sm',
      tone === 'amber'
        ? 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
        : 'bg-slate-50 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300',
    )}
  >
    {children}
  </p>
)

/**
 * Քննագրաֆիկի հաստատման շղթայի վահանակը. ցույց է տալիս, թե ում մոտ է հիմա
 * քննագրաֆիկը, և տալիս է միայն այն կոճակները, որոնք սերվերը թույլ է տալիս
 * այս օգտատիրոջը այս քայլում։
 *
 * Ամբողջ ֆակուլտետով հաստատելիս գործողությունը վերաբերում է բոլոր կուրսերին,
 * իսկ «ամեն կուրս առանձին» ռեժիմում՝ միայն բացված կուրսին։
 */
export const ExamApprovalPanel = ({ approval, facultyName, cohort, onChanged }: ExamApprovalPanelProps) => {
  const toast = useToast()
  const confirm = useConfirm()
  const [busyAction, setBusyAction] = useState<ExamApprovalAction | null>(null)
  const [noteAction, setNoteAction] = useState<'return' | 'request' | null>(null)
  const [note, setNote] = useState('')

  const isPerCohort = approval.mode === 'cohort'
  const cohortState = cohort ? approval.cohorts.find((item) => item.cohortId === cohort.id) : undefined
  // «Ամեն կուրս առանձին» ռեժիմում ֆակուլտետի էջը միայն ցույց է տալիս վիճակը. գործողությունները կուրսի էջում են
  const scope = isPerCohort ? cohortState : approval
  const status = scope?.status ?? approval.status
  const actions = scope?.actions ?? []
  const incomplete = scope?.incomplete ?? 0
  const unlockRequest = scope?.unlockRequest ?? null
  const scopeName = isPerCohort && cohort ? `«${cohort.name}»` : `«${facultyName}»`

  const history = approval.history.filter((event) => !isPerCohort || !cohort || event.cohortId === cohort.id)
  const lastEvent = history[0]

  const perform = async (action: ExamApprovalAction, noteText = '') => {
    setBusyAction(action)
    try {
      const next = await examApprovalRequests.perform(approval.facultyId, action, {
        ...(isPerCohort && cohort ? { cohortId: cohort.id } : {}),
        ...(noteText ? { note: noteText } : {}),
      })
      toast.success(HISTORY_LABELS[action])
      setNoteAction(null)
      setNote('')
      onChanged(next)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setBusyAction(null)
    }
  }

  const forward = async (action: 'submit' | 'review' | 'approve' | 'publish') => {
    const text = FORWARD_CONFIRM[action]
    const isConfirmed = await confirm({ title: text.title, message: `${scopeName}. ${text.message}`, confirmText: text.confirmText })
    if (isConfirmed) await perform(action)
  }

  const has = (action: ExamApprovalAction) => actions.includes(action)

  return (
    <Card className="print-hidden mb-4 p-4">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-sm font-bold">
            Հաստատման ընթացքը
            <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
              {isPerCohort ? 'ամեն կուրս առանձին' : 'ամբողջ ֆակուլտետով'}
            </span>
          </p>
          <Steps status={status} />
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300">{EXAM_STATUS_DETAILS[status]}</p>

        {isPerCohort && !cohort && (
          <Notice tone="slate">
            Այս ֆակուլտետում ամեն կուրսի քննագրաֆիկը հաստատվում և հրապարակվում է առանձին։ Բացեք կուրսը՝ հաստատելու համար։
          </Notice>
        )}
        {status === 'draft' && incomplete > 0 && (
          <Notice tone="amber">
            Լրացված չէ <b>{incomplete}</b> տող (դասախոս, քննության օր կամ ժամ)։ «Հաստատել»-ը բացվում է, երբ բոլոր տողերը լրացված են։
          </Notice>
        )}
        {status === 'draft' && lastEvent?.action === 'return' && (
          <Notice tone="amber">
            Վերադարձվել է լրացման՝ {lastEvent.userName}, {formatDateTime(lastEvent.createdAt)}
            {lastEvent.note && (
              <>
                . <b>{lastEvent.note}</b>
              </>
            )}
          </Notice>
        )}
        {unlockRequest && (
          <Notice tone="amber">
            {unlockRequest.userName}-ը խնդրում է բացել խմբագրումը ({formatDateTime(unlockRequest.at)})
            {unlockRequest.note && (
              <>
                . <b>{unlockRequest.note}</b>
              </>
            )}
          </Notice>
        )}

        {actions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {has('submit') && (
              <Button
                size="sm"
                icon={<Send className="size-3.5" />}
                isLoading={busyAction === 'submit'}
                disabled={incomplete > 0}
                title={incomplete > 0 ? 'Նախ լրացրեք բաց մնացած տողերը' : undefined}
                onClick={() => forward('submit')}
              >
                Հաստատել և ուղարկել ստուգման
              </Button>
            )}
            {has('review') && (
              <Button size="sm" icon={<Check className="size-3.5" />} isLoading={busyAction === 'review'} onClick={() => forward('review')}>
                Հաստատել
              </Button>
            )}
            {has('approve') && (
              <Button size="sm" icon={<Check className="size-3.5" />} isLoading={busyAction === 'approve'} onClick={() => forward('approve')}>
                Հաստատել
              </Button>
            )}
            {has('publish') && (
              <Button
                variant="success"
                size="sm"
                icon={<Globe className="size-3.5" />}
                isLoading={busyAction === 'publish'}
                onClick={() => forward('publish')}
              >
                Հրապարակել
              </Button>
            )}
            {has('return') && (
              <Button variant="secondary" size="sm" icon={<Undo2 className="size-3.5" />} onClick={() => setNoteAction('return')}>
                {status === 'published' ? 'Հետ բերել հրապարակումից' : 'Վերադարձնել փոխդեկանին'}
              </Button>
            )}
            {has('request') && (
              <Button variant="secondary" size="sm" icon={<LockOpen className="size-3.5" />} onClick={() => setNoteAction('request')}>
                Խնդրել խմբագրման թույլտվություն
              </Button>
            )}
          </div>
        )}

        {history.length > 0 && (
          <details className="text-sm">
            <summary className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200">
              <History className="size-3.5" />
              Պատմություն ({history.length})
            </summary>
            <ul className="mt-2 flex flex-col gap-1.5">
              {history.map((event) => (
                <li key={event.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                  <span className="font-semibold">{HISTORY_LABELS[event.action]}</span>
                  {event.cohortName && <span> · {event.cohortName}</span>}
                  <span className="text-slate-500 dark:text-slate-400">
                    {' '}
                    — {event.userName}, {formatDateTime(event.createdAt)}
                  </span>
                  {event.note && <p className="mt-0.5 text-slate-700 dark:text-slate-300">{event.note}</p>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <Modal
        isOpen={noteAction !== null}
        onClose={() => setNoteAction(null)}
        size="sm"
        align="center"
        closeOnBackdrop={false}
        title={
          noteAction === 'request'
            ? 'Խնդրել խմբագրման թույլտվություն'
            : status === 'published'
              ? 'Հետ բերել հրապարակումից'
              : 'Վերադարձնել փոխդեկանին'
        }
        description={scopeName}
        footer={
          <>
            <Button variant="secondary" onClick={() => setNoteAction(null)}>
              Չեղարկել
            </Button>
            <Button isLoading={busyAction === noteAction} onClick={() => noteAction && perform(noteAction, note.trim())}>
              {noteAction === 'request' ? 'Ուղարկել' : 'Վերադարձնել'}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
          {noteAction === 'request'
            ? 'Խնդրանքը կտեսնեն ակադեմիական կազմի սպասարկման բաժնի պետը և գլխավոր ադմինիստրատորը։ Թույլտվությունից հետո կկարողանաք փոխել քննագրաֆիկը և նորից հաստատել։'
            : status === 'published'
              ? 'Քննագրաֆիկը նորից կփակվի դրսի դիտողների համար և կվերադառնա փոխդեկանին։ Տվյալները չեն կորչում։'
              : 'Քննագրաֆիկը կվերադառնա փոխդեկանին՝ ուղղելու։ Տվյալները չեն կորչում. ուղղելուց հետո նա նորից կհաստատի։'}
        </p>
        <FormField label={noteAction === 'request' ? 'Ի՞նչ պետք է փոխել' : 'Պատճառը'} hint="Ոչ պարտադիր">
          <textarea
            rows={3}
            maxLength={MAX_NOTE}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className={cn(inputClassName, 'h-auto min-h-20 py-2')}
          />
        </FormField>
      </Modal>
    </Card>
  )
}
