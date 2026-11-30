import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../common/components/button.component'
import { FormField } from '../../common/components/form-controls.component'
import { getErrorMessage } from '../../common/http/http-error'
import { catalogRequests } from '../catalog.requests'
import type { CatalogImportItemRow, CatalogType, FacultyCatalog } from '../catalog.types'
import {
  CATALOG_EXCEL_FORMATS,
  downloadCatalogItemsTemplate,
  normalizeCatalogName,
  parseCatalogItemsWorkbook,
  type ParsedCatalogFile,
} from '../services/catalog-excel.service'

interface CatalogImportPanelProps {
  /** Թիրախային ֆակուլտետը, որի տեղեկատուն կլրացվի։ */
  faculty: { id: string; name: string }
  type: CatalogType
  /** Ներմուծումից հետո ծնող էջի տվյալները թարմացնելու համար։ */
  onImported: () => Promise<void> | void
}

const LIST_KEY: Record<CatalogType, 'subjects' | 'lecturers' | 'rooms'> = {
  subject: 'subjects',
  lecturer: 'lecturers',
  room: 'rooms',
}

const TYPE_LABELS: Record<CatalogType, string> = {
  subject: 'Դասընթացներ',
  lecturer: 'Դասախոսներ',
  room: 'Լսարաններ',
}

const TYPE_GENITIVE: Record<CatalogType, string> = {
  subject: 'դասընթացների',
  lecturer: 'դասախոսների',
  room: 'լսարանների',
}

interface ImportResult {
  added: number
  skipped: number
}

/**
 * Տեղեկատուի մեկ կատեգորիայի Excel ներմուծման վահանակ՝ ձևանմուշ, ֆայլի ընտրություն,
 * նախադիտում (տողեր, կրկնություններ, սխալներ) և հաստատված ներմուծում։ Ֆակուլտետը
 * պարտադիր է. անհայտ/անհասանելի ֆակուլտետի դեպքում ցուցադրվում է հստակ սխալ։
 */
export const CatalogImportPanel = ({ faculty, type, onImported }: CatalogImportPanelProps) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [catalog, setCatalog] = useState<FacultyCatalog | null>(null)
  const [loadError, setLoadError] = useState('')
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState<ParsedCatalogFile | null>(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  useEffect(() => {
    let isActive = true
    if (!faculty.id) {
      return () => {
        isActive = false
      }
    }

    const load = async () => {
      try {
        const data = await catalogRequests.getForFaculty(faculty.id)
        if (isActive) {
          setCatalog(data)
          setLoadError('')
        }
      } catch (loadFailure) {
        if (isActive) {
          setCatalog(null)
          setLoadError(
            getErrorMessage(
              loadFailure,
              `«${faculty.name || faculty.id}» ֆակուլտետը չի գտնվել կամ հասանելի չէ։ Ընտրեք գործող ֆակուլտետ։`,
            ),
          )
        }
      }
    }
    void load()
    return () => {
      isActive = false
    }
  }, [faculty.id, faculty.name])

  const facultyError = !faculty.id
    ? 'Ֆակուլտետը որոշված չէ։ Փակեք պատուհանը և ընտրեք գործող ֆակուլտետ։'
    : loadError
  const isLoadingCatalog = Boolean(faculty.id) && !catalog && !loadError
  const format = CATALOG_EXCEL_FORMATS[type]
  const existingKeys = useMemo(
    () => new Set((catalog?.[LIST_KEY[type]] ?? []).map((item) => normalizeCatalogName(item.name))),
    [catalog, type],
  )
  const existingDuplicateRows = parsed
    ? parsed.rows.filter((row) => existingKeys.has(normalizeCatalogName(row.name)))
    : []
  const importableRows = parsed ? parsed.rows.filter((row) => !existingKeys.has(normalizeCatalogName(row.name))) : []

  const resetFile = () => {
    setFileName('')
    setParsed(null)
    setError('')
    setResult(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const onPickFile = async (file: File | undefined) => {
    if (!file) return
    setFileName(file.name)
    setError('')
    setResult(null)
    setParsed(null)
    setIsBusy(true)
    try {
      const next = await parseCatalogItemsWorkbook(file, type)
      if (next.totalRows === 0) {
        setError('Ֆայլում լրացված տողեր չկան։')
        return
      }
      setParsed(next)
    } catch (parseFailure) {
      setError(parseFailure instanceof Error ? parseFailure.message : 'Ֆայլը կարդալ չհաջողվեց')
    } finally {
      setIsBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const onImport = async () => {
    if (!parsed || importableRows.length === 0) return
    setIsBusy(true)
    setError('')
    try {
      const outcome = await catalogRequests.importForFaculty(faculty.id, {
        type,
        rows: importableRows.map(({ name, floor }): CatalogImportItemRow => ({ name, floor })),
      })
      setResult({ added: outcome.added, skipped: outcome.skipped })
      setCatalog(outcome.catalog)
      await onImported()
    } catch (importFailure) {
      setError(getErrorMessage(importFailure, 'Ներմուծումը չհաջողվեց։ Փորձեք կրկին։'))
    } finally {
      setIsBusy(false)
    }
  }

  const onTemplate = async () => {
    try {
      await downloadCatalogItemsTemplate(type)
    } catch {
      setError('Ձևանմուշը ներբեռնել չհաջողվեց')
    }
  }

  if (facultyError) {
    return (
      <div className="space-y-2 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
        <p className="flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0" />
          {facultyError}
        </p>
        <p className="font-normal">Ներմուծումը հասանելի չէ, քանի դեռ ֆակուլտետը հայտնի և հասանելի չէ։</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        Ֆակուլտետ՝ «{faculty.name || faculty.id}» · Բաժին՝ {TYPE_LABELS[type]}
      </p>

      {!result && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" icon={<Download className="size-4" />} onClick={onTemplate} disabled={isBusy}>
            Ներբեռնել ձևանմուշը
          </Button>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {format.hint} · Օրինակ՝ «{Object.values(format.example).filter(Boolean).join(' · ')}»
          </span>
        </div>
      )}

      {!result && (
        <FormField
          label="Excel ֆայլ"
          hint={`Սյունակը գտնվում է վերնագրի բառով — վերնագրի տողը պարտադիր չէ առաջինը լինի, ավելորդ սյունակները անտեսվում են։ Կրկնությունները և դատարկ տողերը բաց կթողնվեն։${
            isLoadingCatalog ? ' Տեղեկատուն բեռնվում է…' : ''
          }`}
        >
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm hover:border-brand-500 dark:border-slate-700">
            <FileSpreadsheet className="size-5 text-emerald-600" />
            <span className="truncate">{fileName || 'Ընտրեք .xlsx ֆայլը'}</span>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              disabled={isBusy || isLoadingCatalog}
              onChange={(event) => void onPickFile(event.target.files?.[0])}
            />
          </label>
        </FormField>
      )}

      {error && (
        <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      {parsed && !result && (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800">
          <p className="font-semibold">
            Կարդացվեց {parsed.totalRows} տող · կներմուծվի {importableRows.length}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Ճանաչվեց սյունակը՝ «{parsed.nameHeader}» ({parsed.headerLine}-րդ տողի վերնագիր)
          </p>
          <ul className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
            <li>Կրկնություն հենց ֆայլում՝ {parsed.duplicates.length}</li>
            <li>
              Արդեն կա տեղեկատուում՝ {isLoadingCatalog ? '…' : existingDuplicateRows.length}
            </li>
            <li>Սխալ տող՝ {parsed.problems.length}</li>
          </ul>
          {parsed.problems.length > 0 && (
            <ul className="max-h-28 space-y-0.5 overflow-y-auto text-xs text-amber-700 dark:text-amber-200">
              {parsed.problems.slice(0, 8).map((problem) => (
                <li key={`${problem.line}-${problem.reason}`}>
                  {problem.line}-րդ տող՝ {problem.reason}
                </li>
              ))}
              {parsed.problems.length > 8 && <li>… և ևս {parsed.problems.length - 8}</li>}
            </ul>
          )}
          {parsed.duplicates.length > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Կրկնվող տողեր՝{' '}
              {parsed.duplicates
                .slice(0, 6)
                .map((item) => item.name)
                .join(', ')}
              {parsed.duplicates.length > 6 ? '…' : ''}
            </p>
          )}
          {importableRows.length > 0 && (
            <ul className="max-h-24 space-y-0.5 overflow-y-auto text-xs text-slate-500 dark:text-slate-400">
              {importableRows.slice(0, 8).map((row) => (
                <li key={`${row.line}-${row.name}`}>
                  • {row.name}
                  {row.floor ? ` — ${row.floor}` : ''}
                </li>
              ))}
              {importableRows.length > 8 && <li>… և ևս {importableRows.length - 8}</li>}
            </ul>
          )}
          {importableRows.length === 0 && (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-200">
              Նոր տող չկա՝ բոլորն արդեն կան տեղեկատուում կամ կրկնվում են։
            </p>
          )}
        </div>
      )}

      {result && (
        <div className="space-y-3 text-sm">
          <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="size-4" />
            Ավելացվեց {result.added}, բաց թողնվեց {result.skipped}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            «{faculty.name || faculty.id}» ֆակուլտետի {TYPE_GENITIVE[type]} ցանկը թարմացվեց։ Բաց թողնվածները
            արդեն կային տեղեկատուում կամ կրկնվում էին։
          </p>
        </div>
      )}

      {result ? (
        <Button variant="secondary" size="sm" onClick={resetFile}>
          Ներմուծել ևս մեկ ֆայլ
        </Button>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Կուղարկվի {importableRows.length} նոր տող (առավելագույնը՝ 2000)։
          </p>
          <Button
            icon={<Upload className="size-4" />}
            onClick={onImport}
            isLoading={isBusy}
            disabled={!parsed || importableRows.length === 0 || isLoadingCatalog}
          >
            Ներմուծել{importableRows.length > 0 ? ` (${importableRows.length})` : ''}
          </Button>
        </div>
      )}
    </div>
  )
}
