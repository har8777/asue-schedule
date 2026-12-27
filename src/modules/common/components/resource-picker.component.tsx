import { Plus, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { ComboboxInput } from './combobox-input.component'
import { normalizeOptionText, type DropdownOption } from './dropdown-list.component'
import { Button } from './button.component'

/** Լրացնում է ցուցակը դատարկ տողերով մինչև նվազագույն քանակը։ */
const padRows = (items: string[], minFields: number): string[] => {
  const rows = [...items]
  while (rows.length < minFields) rows.push('')
  return rows
}

/** Դաշտերի արժեքները՝ դատարկները իրենց տեղում. հանվում են միայն վերջի դատարկները։ */
const toValue = (rows: string[]): string[] => {
  const next = rows.map((item) => (item.trim() === '' ? '' : item))
  while (next.length > 0 && next[next.length - 1] === '') next.pop()
  return next
}

interface ResourcePickerProps {
  value: string[]
  onChange: (value: string[]) => void
  options: DropdownOption[]
  placeholder?: string
  disabled?: boolean
  /** Քանի դաշտ ցույց տալ միշտ, նույնիսկ դատարկ լինելիս։ */
  minFields?: number
  maxFields?: number
  addLabel?: string
  /**
   * Դաշտի սխալի տեքստը (օր.՝ լսարանը ցուցակում չկա)։ Գրվածը **չի ջնջվում**.
   * դաշտը կարմրում է, և տակը երևում է պատճառը։ Մինչ գրելն ավարտվի՝ չի երևում։
   */
  getError?: (value: string) => string | undefined
  /** Գործողություն սխալի կողքին (օր.՝ «Ավելացնել ցուցակում»)։ */
  renderErrorAction?: (value: string) => ReactNode
}

/**
 * Մի քանի արժեք՝ **առանձին դաշտերով**, ոչ թե մեկ վանդակում։ Նախնականում երևում է
 * երկու դաշտ, մնացածը ավելանում են «+»-ով։ Մեջտեղի դատարկ դաշտը դուրս է տրվում
 * որպես `''`, որ մյուսները պահեն իրենց տողը։
 */
export const ResourcePicker = ({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  minFields = 2,
  maxFields = 10,
  addLabel = 'Ավելացնել',
  getError,
  renderErrorAction,
}: ResourcePickerProps) => {
  // Այն դաշտը, որտեղ հիմա գրում են. սխալը ցույց է տրվում դաշտից դուրս գալուց հետո
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  // Ներսում պահվում են բոլոր դաշտերը, դուրս տրվում են առանց վերջի դատարկների
  const [rows, setRows] = useState<string[]>(() => padRows(value ?? [], minFields))

  useEffect(() => {
    const filled = toValue(rows)
    const next = value ?? []
    if (filled.length !== next.length || filled.some((item, index) => item !== next[index])) {
      setRows(padRows(next, minFields))
    }
    // Կախվածությունը միայն դրսից եկած արժեքն է. ներքին փոփոխությունը ինքն է հաղորդում
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, minFields])

  /**
   * Արժեքը դուրս է տրվում **այնպես, ինչպես գրված է**։ Մինչ այս այստեղ կար
   * `trim()`, որի պատճառով «Հարությունյան » գրելիս վերջին բացատը անմիջապես
   * ջնջվում էր, և բառերը կպչում էին իրար։ Ավելորդ բացատները հանվում են դաշտից
   * դուրս գալիս։
   */
  const apply = (next: string[]) => {
    setRows(next)
    onChange(toValue(next))
  }

  /** Դաշտից դուրս գալիս մաքրվում են միայն սկզբի/վերջի բացատները։ */
  const trimAt = (index: number) => {
    const copy = [...rows]
    const current = copy[index] ?? ''
    if (current === current.trim()) return
    copy[index] = current.trim()
    apply(copy)
  }

  const setAt = (index: number, next: string) => {
    setEditingIndex(index)
    const copy = [...rows]
    copy[index] = next
    apply(copy)
  }

  const removeAt = (index: number) => {
    const copy = [...rows]
    copy.splice(index, 1)
    apply(padRows(copy, minFields))
  }

  const errorAt = (index: number): string | undefined => {
    const current = (rows[index] ?? '').trim()
    if (!getError || !current || index === editingIndex) return undefined
    const isRepeated = rows.slice(0, index).some((item) => normalizeOptionText(item) === normalizeOptionText(current))
    return isRepeated ? `«${current}»-ն արդեն ընտրված է` : getError(current)
  }

  // Արդեն ընտրվածը մյուս դաշտերի ցուցակում չի կրկնվում
  const takenAt = (index: number): DropdownOption[] => {
    const others = new Set(rows.filter((_, position) => position !== index).map((item) => item.trim()).filter(Boolean))
    return options.filter((option) => !others.has(option.value))
  }

  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, index) => (
        <div key={index} className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <ComboboxInput
              value={row}
              onChange={(next) => setAt(index, next)}
              onBlur={() => {
                setEditingIndex(null)
                trimAt(index)
              }}
              options={takenAt(index)}
              placeholder={placeholder}
              disabled={disabled}
              hasError={Boolean(errorAt(index))}
            />
            {rows.length > minFields && (
              <button
                type="button"
                onClick={() => removeAt(index)}
                disabled={disabled}
                className="shrink-0 cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed dark:hover:bg-rose-900/30"
                aria-label="Հեռացնել դաշտը"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          {errorAt(index) && (
            <p className="text-xs font-medium text-red-600" role="alert">
              {errorAt(index)}
            </p>
          )}
          {errorAt(index) && getError?.(row.trim()) && renderErrorAction?.(row.trim())}
        </div>
      ))}
      {rows.length < maxFields && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          disabled={disabled}
          icon={<Plus className="size-4" />}
          onClick={() => setRows([...rows, ''])}
        >
          {addLabel}
        </Button>
      )}
    </div>
  )
}
