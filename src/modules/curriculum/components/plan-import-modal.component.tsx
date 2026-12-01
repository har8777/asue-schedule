import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../common/components/button.component'
import { FormField, SegmentedControl } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { getErrorMessage } from '../../common/http/http-error'
import { Link } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { CATALOG_TYPE_LABELS } from '../../catalog/catalog.types'
import type { CatalogType } from '../../catalog/catalog.types'
import { curriculumRequests } from '../curriculum.requests'
import { describeHours, PLAN_SEMESTERS, semesterName } from '../curriculum.constants'
import type { PlanImportMode, PlanImportResult } from '../curriculum.types'
import { downloadPlanTemplate, parsePlanWorkbook, type ParsedPlanFile } from '../services/plan-excel.service'

/** Ներմուծման պատուհանի բաժինները՝ ուսումնական պլանը միշտ առաջինն է։ */
type ImportCategory = 'plan' | CatalogType

const IMPORT_CATEGORIES: { value: ImportCategory; label: string }[] = [
  { value: 'plan', label: 'Ուսումնական պլան' },
  { value: 'lecturer', label: 'Դասախոսներ' },
  { value: 'subject', label: 'Դասընթացներ' },
  { value: 'room', label: 'Լսարաններ' },
]

const CATALOG_TITLES: Record<CatalogType, string> = {
  lecturer: 'Ներմուծել դասախոսներին Excel-ից',
  subject: 'Ներմուծել դասընթացների ցանկը Excel-ից',
  room: 'Ներմուծել լսարանները Excel-ից',
}

interface PlanImportModalProps {
  isOpen: boolean
  onClose: () => void
  /** Ընթացիկ ընտրված կուրսը՝ առանց «Ֆակուլտետ»/«Կուրս» սյունակների ֖այլերի համար։ */
  fallback?: { cohortId: string; label: string }
  templateDefaults: { facultyName: string; cohortNames: string[]; subjects: string[] }
  /** «ֆակուլտետ::կուրս» → կուրսի id՝ ֆայլի կուրսերը նախապես ստուգելու համար։ */
  knownCohortKeys: Map<string, string>
  /** Կատեգորիաների ներմուծման թիրախ ֆակուլտետը (տես «Դասախոսներ», «Դասընթացներ», «Լսարաններ»)։ */
  onImported: () => Promise<void> | void
}

/** Նույն նորմալացումը, ինչ սերվերում՝ բացատներ և մեծատառեր նշանակություն չունեն։ */
export const cohortKey = (facultyName: string, cohortName: string): string =>
  `${facultyName.trim().replace(/\s+/g, ' ').toLocaleLowerCase('hy')}::${cohortName
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('hy')}`

/**
 * Excel-ից ներմուծման պատուհան՝ չորս բաժինով. ուսումնական պլան (առաջինը, գործում է
 * ինչպես նախկինում), դասախոսներ, դասընթացներ և լսարաններ։ Վերջին երեքը լրացնում են
 * ֆակուլտետի տեղեկատուն և ֆայլը նախ ցույց են տալիս նախադիտմամբ։ Պլանի ներմուծվածը
 * մնում է **սևագրում**, տեղեկատուինը՝ անմիջապես հասանելի է։
 */
export const PlanImportModal = ({
  isOpen,
  onClose,
  fallback,
  templateDefaults,
  knownCohortKeys,
  onImported,
}: PlanImportModalProps) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [category, setCategory] = useState<ImportCategory>('plan')
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState<ParsedPlanFile | null>(null)
  const [mode, setMode] = useState<PlanImportMode>('merge')
  const [error, setError] = useState('')
  const [result, setResult] = useState<PlanImportResult | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  const reset = () => {
    setCategory('plan')
    setFileName('')
    setParsed(null)
    setError('')
    setResult(null)
    setMode('merge')
    if (inputRef.current) inputRef.current.value = ''
  }

  const close = () => {
    reset()
    onClose()
  }

  const readFile = async (next: File) => {
    setError('')
    setResult(null)
    setParsed(null)
    setIsBusy(true)
    try {
      const sheet = await parsePlanWorkbook(next, fallback)
      if (sheet.rows.length === 0 && sheet.problems.length === 0) {
        setError('Ֆայլում լրացված տողեր չկան։')
        return
      }
      setParsed(sheet)
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : 'Ֆայլը կարդալ չհաջողվեց')
    } finally {
      setIsBusy(false)
    }
  }

  const onPickFile = async (next: File | undefined) => {
    if (!next) return
    setFileName(next.name)
    await readFile(next)
  }

  const onApply = async () => {
    if (!parsed || parsed.rowsForImport.length === 0) return
    setIsBusy(true)
    setError('')
    try {
      const next = await curriculumRequests.import(parsed.rowsForImport, mode)
      setResult(next)
      await onImported()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setIsBusy(false)
    }
  }

  const onTemplate = async () => {
    try {
      await downloadPlanTemplate(templateDefaults)
    } catch {
      setError('Ձևանմուշը ներբեռնել չհաջողվեց')
    }
  }

  const problems = parsed?.problems ?? []
  // Ֆայլում նշված կուրսերը բաժանվում են՝ ճանաչվածների և չգտնվածների
  const recognizedByKey = new Map<string, string>()
  const unknown: string[] = []
  if (parsed?.hasCohortColumns) {
    for (const row of parsed.rowsForImport) {
      const key = cohortKey(row.facultyName ?? '', row.cohortName ?? '')
      const label = `${row.facultyName} — ${row.cohortName}`
      if (!knownCohortKeys.has(key)) {
        if (!unknown.includes(label)) unknown.push(label)
        continue
      }
      // Նույն կուրսը ֆայլում կարող է գրված լինել լրիվ և կարճ անունով — մեկ անգամ է հաշվվում
      const id = knownCohortKeys.get(key) ?? key
      if (!recognizedByKey.has(id)) recognizedByKey.set(id, label)
    }
  } else if (parsed && fallback) {
    recognizedByKey.set(fallback.cohortId, fallback.label)
  }
  const recognized = [...recognizedByKey.values()]
  const importableCount = parsed
    ? parsed.rowsForImport.filter(
        (row) => !parsed.hasCohortColumns || knownCohortKeys.has(cohortKey(row.facultyName ?? '', row.cohortName ?? '')),
      ).length
    : 0
  // Նախադիտումը ցույց է տալիս երկու կիսամյակը առանձին
  const bySemester = PLAN_SEMESTERS.map((semester) => {
    const rows = parsed?.rows.filter((row) => row.semester === semester) ?? []
    return {
      semester,
      count: rows.length,
      hours: rows.reduce((sum, row) => sum + row.hours, 0),
      zero: rows.filter((row) => row.status === 'zero').length,
      rows,
    }
  })
  const warnings = parsed?.warnings ?? []

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      size="lg"
      title={category === 'plan' ? 'Ներմուծել դասընթացները Excel-ից' : CATALOG_TITLES[category]}
      description={
        category === 'plan'
          ? 'Ներմուծվածը մնում է սևագրում՝ մինչև «Հաստատել» սեղմելը ոչ ոք չի տեսնում։'
          : 'Տեղեկատուի ներմուծումն անցնում է հաստատման էջով՝ «Տեղեկատու» բաժնում։'
      }
      footer={
        category !== 'plan' ? (
          <Button variant="secondary" onClick={close}>
            Փակել
          </Button>
        ) : result ? (
          <Button onClick={close}>Փակել</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={close} disabled={isBusy}>
              Չեղարկել
            </Button>
            <Button
              icon={<Upload className="size-4" />}
              onClick={onApply}
              isLoading={isBusy}
              disabled={!parsed || parsed.rowsForImport.length === 0}
            >
              Ներմուծել{importableCount > 0 ? ` (${importableCount})` : ''}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <SegmentedControl<ImportCategory>
            value={category}
            onChange={setCategory}
            className="min-w-max"
            options={IMPORT_CATEGORIES}
          />
        </div>

        {category === 'plan' ? (
          <>
        {!result && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" icon={<Download className="size-4" />} onClick={onTemplate}>
                Ներբեռնել ձևանմուշը
              </Button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Երկու կիսամյակն էլ կարդացվում են միանգամից՝ ըստ ժամերի սյունակների
              </span>
            </div>

            <FormField
              label="Excel ֆայլ"
              hint={
                fallback
                  ? `Ֆակուլտետն ու կուրսը ֆայլից չեն կարդացվում — տողերը կգրվեն «${fallback.label}»-ին։`
                  : 'Ֆայլը պետք է ունենա «Ֆակուլտետ» և «Կուրս» սյունակները։'
              }

            >
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm hover:border-brand-500 dark:border-slate-700">
                <FileSpreadsheet className="size-5 text-emerald-600" />
                <span className="truncate">{fileName || 'Ընտրեք .xlsx ֆայլը'}</span>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(event) => void onPickFile(event.target.files?.[0])}
                />
              </label>
            </FormField>

            {parsed && parsed.rowsForImport.length > 0 && (
              <FormField
                label="Ռեժիմ"
                hint={
                  mode === 'merge'
                    ? 'Նոր դասընթացները ավելանում են, եղածների ժամաքանակը թարմացվում է։'
                    : 'Կուրսի դասընթացների ցուցակը փոխարինվում է ֆայլի պարունակությամբ։'
                }
              >
                <SegmentedControl<PlanImportMode>
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'merge', label: 'Ավելացնել եղածին' },
                    { value: 'replace', label: 'Փոխարինել ցուցակը' },
                  ]}
                />
              </FormField>
            )}
          </>
        )}

        {error && (
          <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}

        {parsed && !result && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800">
            <p className="font-semibold">
              Կարդացվեց {parsed.rows.length} տող
              {recognized.length > 0 && ` · ${recognized.length} կուրս`}
            </p>
            {bySemester.map((group) => (
              <div key={group.semester}>
                <p className="font-semibold text-slate-700 dark:text-slate-200">
                  {semesterName(group.semester)}՝ {group.count} դասընթաց · {group.hours} ժամ
                  {group.zero > 0 && ` (${group.zero}-ը՝ առանց ժամերի)`}
                </p>
                <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto text-xs text-slate-500 dark:text-slate-400">
                  {group.rows.slice(0, 6).map((row) => (
                    <li
                      key={`${row.line}-${row.semester}`}
                      className={row.status === 'zero' ? 'text-amber-600 dark:text-amber-400' : undefined}
                    >
                      {row.subject} — {row.hours} ժամ{row.hours > 0 ? ` (${describeHours(row.hours)})` : ''}
                    </li>
                  ))}
                  {group.rows.length > 6 && <li>… և ևս {group.rows.length - 6}</li>}
                </ul>
              </div>
            ))}
            {problems.length > 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400">{problems.length} տող չկարդացվեց</p>
            )}
          </div>
        )}

        {warnings.length > 0 && !result && (
          <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-900/60">
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              {warnings.length} զգուշացում — ներմուծմանը չեն խանգարում
            </p>
            <ul className="mt-1 max-h-28 space-y-0.5 overflow-y-auto text-slate-600 dark:text-slate-300">
              {warnings.slice(0, 8).map((text) => (
                <li key={text}>• {text}</li>
              ))}
              {warnings.length > 8 && <li>• … և ևս {warnings.length - 8}</li>}
            </ul>
          </div>
        )}

        {unknown.length > 0 && !result && (
          <div className="rounded-xl bg-amber-50 p-3 text-xs dark:bg-amber-950/40">
            <p className="font-semibold text-amber-800 dark:text-amber-300">
              {unknown.length} կուրս չի գտնվել — այդ տողերը բաց կթողնվեն
            </p>
            <ul className="mt-1 max-h-24 space-y-0.5 overflow-y-auto text-amber-700 dark:text-amber-200">
              {unknown.slice(0, 8).map((label) => (
                <li key={label}>• {label}</li>
              ))}
              {unknown.length > 8 && <li>• … և ևս {unknown.length - 8}</li>}
            </ul>
            <p className="mt-1 text-amber-700 dark:text-amber-200">
              Ստուգեք՝ ֆակուլտետի և կուրսի անունները ճի՞շտ են գրված, ինչպես կայքում են։
            </p>
          </div>
        )}

        {problems.length > 0 && !result && (
          <div className="rounded-xl bg-amber-50 p-3 text-xs dark:bg-amber-950/40">
            <p className="font-semibold text-amber-800 dark:text-amber-300">
              {problems.length} տող բաց կթողնվի
            </p>
            <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto text-amber-700 dark:text-amber-200">
              {problems.slice(0, 10).map((item) => (
                <li key={item.row}>
                  {item.row}-րդ տող՝ {item.reason}
                </li>
              ))}
              {problems.length > 10 && <li>… և ևս {problems.length - 10}</li>}
            </ul>
          </div>
        )}

        {result && (
          <div className="space-y-3 text-sm">
            <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="size-4" />
              Ավելացվեց {result.totalAdded}, թարմացվեց {result.totalUpdated} դասընթաց
            </p>
            {result.cohorts.length > 0 && (
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                {result.cohorts.map((item) => (
                  <li key={item.cohortId}>
                    <span className="font-semibold">
                      {item.facultyName} — {item.cohortName}
                    </span>
                    ՝ +{item.added} նոր, {item.updated} թարմացված
                    {item.unchanged > 0 && `, ${item.unchanged} անփոփոխ`}
                    {item.removed > 0 && `, ${item.removed} հանված`}
                  </li>
                ))}
              </ul>
            )}
            {result.skipped.length > 0 && (
              <div className="rounded-xl bg-amber-50 p-3 text-xs dark:bg-amber-950/40">
                <p className="font-semibold text-amber-800 dark:text-amber-300">
                  {result.skipped.length} տող բաց թողնվեց
                </p>
                <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-amber-700 dark:text-amber-200">
                  {result.skipped.slice(0, 15).map((item) => (
                    <li key={item.row}>
                      {item.row}-րդ տող՝ {item.reason}
                    </li>
                  ))}
                  {result.skipped.length > 15 && <li>… և ևս {result.skipped.length - 15}</li>}
                </ul>
              </div>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Դասընթացները գրվեցին սևագրում։ Տեսանելի դարձնելու համար սեղմեք «Հաստատել»։
            </p>
          </div>
        )}
          </>
        ) : (
          <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-800">
            <p className="font-semibold">{CATALOG_TYPE_LABELS[category]}ի ներմուծումը տեղափոխվել է «Տեղեկատու» էջ</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Այնտեղ ֆայլը նախ բացվում է հաստատման էջով՝ կարող եք նշել, ջնջել ավելորդ տողերը և ավելացնել միայն
              ընտրվածները։
            </p>
            <Link
              to={APP_ROUTES.admin.catalog}
              onClick={onClose}
              className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-300"
            >
              Անցնել «Տեղեկատու» էջ
            </Link>
          </div>
        )}
      </div>
    </Modal>
  )
}
