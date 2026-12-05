import { Check, CheckSquare, RefreshCw, Square, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '../../common/components/button.component'
import { Card } from '../../common/components/page-header.component'
import { DangerConfirmModal } from '../../common/components/danger-confirm-modal.component'
import { TextInput } from '../../common/components/form-controls.component'
import { CATALOG_TYPE_LABELS, type CatalogType } from '../catalog.types'
import { normalizeCatalogName, type ParsedCatalogFile } from '../services/catalog-excel.service'

export interface CatalogImportSelection {
  name: string
  floor?: string
}

interface CatalogImportReviewProps {
  type: CatalogType
  facultyName: string
  sheet: ParsedCatalogFile
  /** Արդեն տեղեկատուում եղած անունները՝ նոր տողերը առանձնացնելու համար։ */
  existingNames: string[]
  isBusy: boolean
  /** Գլխավոր ադմինը կարող է ներմուծել բոլոր ֆակուլտետների համար։ */
  canImportAll?: boolean
  onCancel: () => void
  onConfirm: (rows: CatalogImportSelection[], options: { mode: 'merge' | 'replace'; scope: 'faculty' | 'all' }) => void
}

interface StagedRow {
  key: string
  line: number
  name: string
  floor?: string
  isExisting: boolean
}

/**
 * Ներմուծման **հաստատման էջը**։ Excel-ից կարդացած տողերը ոչինչ չեն գրում բազայում,
 * մինչև «Հաստատել»-ը չսեղմվի։ Այստեղ կարելի է՝
 *
 * - նշել/հանել ամբողջ ցուցակը կամ առանձին տողեր,
 * - ջնջել ավելորդ տողերը ցուցակից,
 * - զտել որոնմամբ և նշել միայն գտնվածները,
 * - հաստատել **միայն նշվածները**։
 *
 * Արդեն տեղեկատուում եղած անունները նախապես նշված չեն՝ կրկնություն չառաջանա։
 */
export const CatalogImportReview = ({
  type,
  facultyName,
  sheet,
  existingNames,
  isBusy,
  canImportAll,
  onCancel,
  onConfirm,
}: CatalogImportReviewProps) => {
  const known = useMemo(() => new Set(existingNames.map(normalizeCatalogName)), [existingNames])
  const initial = useMemo(
    () =>
      sheet.rows.map((row) => ({
        key: `${row.line}-${normalizeCatalogName(row.name)}`,
        line: row.line,
        name: row.name,
        floor: row.floor,
        isExisting: known.has(normalizeCatalogName(row.name)),
      })),
    [sheet.rows, known],
  )

  const [rows, setRows] = useState<StagedRow[]>(initial)
  const [scope, setScope] = useState<'faculty' | 'all'>('faculty')
  const [isReplaceOpen, setIsReplaceOpen] = useState(false)
  const [checked, setChecked] = useState<Set<string>>(
    () => new Set(initial.filter((row) => !row.isExisting).map((row) => row.key)),
  )
  const [filter, setFilter] = useState('')

  const query = filter.trim().toLocaleLowerCase('hy')
  const visible = query ? rows.filter((row) => row.name.toLocaleLowerCase('hy').includes(query)) : rows
  const selected = rows.filter((row) => checked.has(row.key))
  const newCount = rows.filter((row) => !row.isExisting).length

  const toggle = (key: string) => {
    setChecked((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  /** «Նշել»/«Հանել»-ը գործում են **երևացող** տողերի վրա՝ զտումից հետո էլ հարմար լինի։ */
  const setAllVisible = (isChecked: boolean) => {
    setChecked((current) => {
      const next = new Set(current)
      visible.forEach((row) => (isChecked ? next.add(row.key) : next.delete(row.key)))
      return next
    })
  }

  const removeRow = (key: string) => {
    setRows((current) => current.filter((row) => row.key !== key))
    setChecked((current) => {
      const next = new Set(current)
      next.delete(key)
      return next
    })
  }

  const removeVisible = () => {
    const keys = new Set(visible.map((row) => row.key))
    setRows((current) => current.filter((row) => !keys.has(row.key)))
    setChecked((current) => new Set([...current].filter((key) => !keys.has(key))))
    setFilter('')
  }

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            {CATALOG_TYPE_LABELS[type]}՝ ներմուծման հաստատում
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            «{sheet.fileName}» · ճանաչվեց սյունակը՝ «{sheet.nameHeader}» ({sheet.headerLine}-րդ տողի վերնագիր)
            {facultyName && ` · ${facultyName}`}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Կարդացվեց {sheet.totalRows} տող · {newCount} նոր
            {sheet.duplicates.length > 0 && ` · ${sheet.duplicates.length} կրկնություն ֆայլում`}
            {sheet.problems.length > 0 && ` · ${sheet.problems.length} չկարդացված`}
          </p>
        </div>
        <Button variant="ghost" size="sm" icon={<X className="size-4" />} onClick={onCancel}>
          Չեղարկել
        </Button>
      </div>

      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
        Ոչինչ դեռ պահպանված չէ։ Նշեք այն տողերը, որոնք պետք է ավելանան, և սեղմեք «Հաստատել ներմուծումը»։
      </p>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <TextInput
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Զտել ցուցակը..."
          aria-label="Զտել ներմուծվող տողերը"
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" icon={<CheckSquare className="size-4" />} onClick={() => setAllVisible(true)}>
            Նշել {query ? `գտնվածները (${visible.length})` : 'բոլորը'}
          </Button>
          <Button variant="ghost" size="sm" icon={<Square className="size-4" />} onClick={() => setAllVisible(false)}>
            Հանել նշումները
          </Button>
          {query && visible.length > 0 && (
            <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" />} onClick={removeVisible}>
              Ջնջել գտնվածները ({visible.length})
            </Button>
          )}
        </div>
      </div>

      <div className="max-h-[60vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {visible.map((row) => {
            const isChecked = checked.has(row.key)
            return (
              <li key={row.key} className="flex items-center gap-3 px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggle(row.key)}
                  className="size-4 shrink-0 accent-brand-600"
                  aria-label={`Նշել «${row.name}»`}
                />
                <span className="w-10 shrink-0 text-right text-xs text-slate-400">{row.line}</span>
                <span className={`flex-1 ${isChecked ? '' : 'text-slate-400 line-through'}`}>{row.name}</span>
                {row.floor && <span className="shrink-0 text-xs text-slate-500">{row.floor}</span>}
                {row.isExisting && (
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    արդեն կա
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removeRow(row.key)}
                  className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/30"
                  aria-label={`Ջնջել «${row.name}» ցուցակից`}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            )
          })}
          {visible.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-slate-500">
              {rows.length === 0 ? 'Ցուցակը դատարկ է' : 'Զտման արդյունքը դատարկ է'}
            </li>
          )}
        </ul>
      </div>

      {sheet.problems.length > 0 && (
        <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-900/60">
          <p className="font-semibold text-slate-700 dark:text-slate-200">Չկարդացված տողեր</p>
          <ul className="mt-1 max-h-24 space-y-0.5 overflow-y-auto text-slate-600 dark:text-slate-300">
            {sheet.problems.slice(0, 10).map((problem) => (
              <li key={problem.line}>
                • {problem.line}-րդ տող՝ {problem.reason}
              </li>
            ))}
            {sheet.problems.length > 10 && <li>• … և ևս {sheet.problems.length - 10}</li>}
          </ul>
        </div>
      )}

      {/* Ներմուծման ընդգրկույթը՝ միայն այս ֆակուլտետո՞ւմ, թե՞ բոլորում */}
      {canImportAll && (
        <label className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/60">
          <input
            type="checkbox"
            checked={scope === 'all'}
            onChange={(event) => setScope(event.target.checked ? 'all' : 'faculty')}
            className="mt-0.5 size-4 cursor-pointer accent-brand-600"
          />
          <span>
            <b>Բոլոր ֆակուլտետներում</b>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              {type === 'lecturer'
                ? 'Դասախոսների ցանկը համալսարանական է՝ արդեն երևում է բոլոր ֆակուլտետներում'
                : 'Նույն ցանկը կգրվի բոլոր ֆակուլտետների տեղեկատուում'}
            </span>
          </span>
        </label>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
        <p className="text-sm font-semibold">
          Նշված է {selected.length} / {rows.length}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={isBusy}>
            Չեղարկել
          </Button>
          {/* Հինը մնում է, նորերը ավելանում են */}
          <Button
            icon={<Check className="size-4" />}
            isLoading={isBusy}
            disabled={selected.length === 0}
            onClick={() => onConfirm(selected.map((row) => ({ name: row.name, floor: row.floor })), { mode: 'merge', scope })}
          >
            Ավելացնել եղածին ({selected.length})
          </Button>
          {/* Հինը ամբողջովին ջնջվում է՝ բազայում կրկնություն չի կուտակվում */}
          <Button
            variant="danger"
            icon={<RefreshCw className="size-4" />}
            isLoading={isBusy}
            disabled={selected.length === 0}
            onClick={() => setIsReplaceOpen(true)}
          >
            Փոխարինել ցուցակը ({selected.length})
          </Button>
        </div>
      </div>

      <DangerConfirmModal
        isOpen={isReplaceOpen}
        onClose={() => setIsReplaceOpen(false)}
        onConfirm={() => {
          setIsReplaceOpen(false)
          onConfirm(selected.map((row) => ({ name: row.name, floor: row.floor })), { mode: 'replace', scope })
        }}
        title="Փոխարինե՞լ ամբողջ ցուցակը"
        phrase="ՓՈԽԱՐԻՆԵԼ"
        confirmText={`Փոխարինել (${selected.length})`}
        message={
          <>
            {scope === 'all' ? (
              <>
                <b>Բոլոր ֆակուլտետների</b> {CATALOG_TYPE_LABELS[type].toLowerCase()}ի ցուցակը կջնջվի
              </>
            ) : (
              <>
                «{facultyName}»-ի {CATALOG_TYPE_LABELS[type].toLowerCase()}ի ցուցակը կջնջվի
              </>
            )}{' '}
            և կփոխարինվի այս <b>{selected.length}</b> տողով։ Արդեն կազմված դասացուցակի դասերը չեն փոխվում, բայց
            ջնջված անունները ցուցակում այլևս չեն լինի։
          </>
        }
      />
    </Card>
  )
}
