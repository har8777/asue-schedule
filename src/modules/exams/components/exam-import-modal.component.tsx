import { FileSpreadsheet, TriangleAlert, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../common/components/button.component'
import { SelectInput } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { useToast } from '../../common/components/toast.context'
import { getErrorMessage } from '../../common/http/http-error'
import { cn } from '../../common/utils/classnames'
import type { FacultyWithCohorts } from '../../faculties/faculties.types'
import { examsRequests } from '../exams.requests'
import type { ExamImportResult } from '../exams.types'
import { sortExamCohorts } from '../exams.utils'
import { parseExamWorkbook, toImportRow, type ParsedExamWorkbook } from '../services/exam-excel.import'

interface ExamImportModalProps {
  isOpen: boolean
  faculty: FacultyWithCohorts
  onClose: () => void
  onImported: (result: ExamImportResult) => void
}

/**
 * Պաշտոնական քննագրաֆիկի ներմուծումը։ Մեկ ֆայլ՝ մեկ ֆակուլտետի բոլոր կուրսերով,
 * ամեն թերթը՝ մեկ կուրս։
 *
 * Ոչինչ չի գրվում, քանի դեռ նախադիտումը չի հաստատվել. երևում է ամեն թերթի տողերի
 * քանակը, որ կուրսին է կապվել և որ տողերը չեն կարդացվել։
 */
export const ExamImportModal = ({ isOpen, faculty, onClose, onImported }: ExamImportModalProps) => {
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [workbook, setWorkbook] = useState<ParsedExamWorkbook | null>(null)
  const [mode, setMode] = useState<'append' | 'replace'>('replace')
  const [isReading, setIsReading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const divisionNames = new Map(faculty.divisions.map((division) => [division.id, division.name]))

  const reset = () => {
    setWorkbook(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setIsReading(true)
    try {
      setWorkbook(await parseExamWorkbook(file, faculty.cohorts, divisionNames))
    } catch (error) {
      toast.error(getErrorMessage(error))
      reset()
    } finally {
      setIsReading(false)
    }
  }

  const setCohort = (sheetName: string, cohortId: string) => {
    setWorkbook((current) =>
      current
        ? {
            ...current,
            sheets: current.sheets.map((sheet) => (sheet.sheetName === sheetName ? { ...sheet, cohortId } : sheet)),
          }
        : current,
    )
  }

  const ready = workbook?.sheets.filter((sheet) => sheet.cohortId && sheet.rows.length > 0) ?? []
  const readyRows = ready.reduce((sum, sheet) => sum + sheet.rows.length, 0)

  const save = async () => {
    if (ready.length === 0) return
    setIsSaving(true)
    try {
      const result = await examsRequests.import(faculty.id, {
        mode,
        sheets: ready.map((sheet) => ({ cohortId: sheet.cohortId, rows: sheet.rows.map(toImportRow) })),
      })
      onImported(result)
      reset()
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      title="Ներմուծել քննագրաֆիկ"
      size="lg"
      onClose={() => {
        reset()
        onClose()
      }}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              reset()
              onClose()
            }}
          >
            Չեղարկել
          </Button>
          <Button onClick={save} isLoading={isSaving} disabled={ready.length === 0}>
            Ներմուծել {readyRows > 0 ? `(${readyRows} տող)` : ''}
          </Button>
        </>
      }
    >
      {!workbook ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 px-6 py-10 text-center dark:border-slate-700">
          <FileSpreadsheet className="size-10 text-slate-400" />
          <div>
            <p className="font-semibold">Ընտրեք ֆակուլտետի Excel ֆայլը</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Օր.՝ «Քննագրաֆիկ_տպելու_{faculty.shortName || 'Կառավարում'}.xlsx»։ Ամեն թերթը մեկ կուրս է։
            </p>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(event) => onFile(event.target.files?.[0])}
          />
          <Button icon={<Upload className="size-4" />} isLoading={isReading} onClick={() => fileRef.current?.click()}>
            Ընտրել ֆայլը
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
            <p className="text-sm font-semibold">
              {workbook.fileName} — {workbook.sheets.length} թերթ, {workbook.totalRows} տող
            </p>
            <Button variant="ghost" size="sm" onClick={reset}>
              Ընտրել այլ ֆայլ
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold">Ռեժիմ</p>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="radio"
                className="mt-1 accent-brand-600"
                checked={mode === 'replace'}
                onChange={() => setMode('replace')}
              />
              <span>
                <span className="font-medium">Փոխարինել</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  Այս կուրսերի եղած քննությունները ջնջվում են, տեղը գալիս է ֆայլինը
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="radio"
                className="mt-1 accent-brand-600"
                checked={mode === 'append'}
                onChange={() => setMode('append')}
              />
              <span>
                <span className="font-medium">Ավելացնել եղածին</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">Եղածը մնում է, ֆայլինը ավելանում է</span>
              </span>
            </label>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-left text-xs dark:bg-slate-800">
                <tr>
                  <th className="px-3 py-2 font-semibold">Թերթ ֆայլում</th>
                  <th className="px-3 py-2 font-semibold">Տող</th>
                  <th className="px-3 py-2 font-semibold">Ո՞ր էջի մեջ</th>
                </tr>
              </thead>
              <tbody>
                {workbook.sheets.map((sheet) => (
                  <tr
                    key={sheet.sheetName}
                    className={cn(
                      'border-t border-slate-200 dark:border-slate-800',
                      !sheet.cohortId && 'bg-slate-50/80 dark:bg-slate-800/40',
                    )}
                  >
                    <td className="px-3 py-2">
                      <span className={cn('font-medium', !sheet.cohortId && 'text-slate-400 dark:text-slate-500')}>
                        {sheet.sheetName}
                      </span>
                      {sheet.problems.length > 0 && (
                        <span className="mt-0.5 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                          <TriangleAlert className="size-3 shrink-0" />
                          {sheet.problems.length} տող չի կարդացվել
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={cn('tabular-nums', (!sheet.cohortId || sheet.rows.length === 0) && 'text-slate-400')}
                      >
                        {sheet.rows.length}
                      </span>
                      {!sheet.cohortId && sheet.rows.length > 0 && (
                        <span className="block text-xs text-slate-400">չի ներմուծվի</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <SelectInput
                        aria-label={`${sheet.sheetName}՝ կուրսը`}
                        value={sheet.cohortId}
                        onChange={(event) => setCohort(sheet.sheetName, event.target.value)}
                      >
                        <option value="">— Բաց թողնել —</option>
                        {sortExamCohorts(faculty.cohorts).map((cohort) => (
                          <option key={cohort.id} value={cohort.id}>
                            {cohort.name}
                            {cohort.studyForm === 'part_time' ? ' (հեռակա)' : ''}
                          </option>
                        ))}
                      </SelectInput>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {workbook.totalProblems > 0 && (
            <details className="rounded-xl bg-amber-50 px-4 py-3 text-xs dark:bg-amber-950/40">
              <summary className="cursor-pointer font-semibold text-amber-900 dark:text-amber-200">
                {workbook.totalProblems} տող չի կարդացվել — տեսնել պատճառները
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-amber-900 dark:text-amber-200">
                {workbook.sheets.flatMap((sheet) =>
                  sheet.problems.map((problem) => (
                    <li key={`${sheet.sheetName}-${problem.row}`}>
                      {sheet.sheetName} · տող {problem.row}՝ {problem.reason}
                    </li>
                  )),
                )}
              </ul>
            </details>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ձախ սյունակը ֆայլի թերթերն են, ոչ թե կայքի էջերը։ Թերթը, որի դիմաց «Բաց թողնել» է, կայքում
            համապատասխան էջ չունի և չի ներմուծվի — ընտրեք էջը ցանկից, եթե ուզում եք ներմուծել։ Ֆայլում հանդիպող,
            բայց կայքում չգոյություն ունեցող հոսքերն ու խմբերը կստեղծվեն ինքնաշխատ։
          </p>
        </div>
      )}
    </Modal>
  )
}
