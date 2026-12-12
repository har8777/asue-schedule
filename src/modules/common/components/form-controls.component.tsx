import { ChevronDown } from 'lucide-react'
import {
  Children,
  cloneElement,
  forwardRef,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import { cn } from '../utils/classnames'
import { DropdownList, moveHighlight, normalizeOptionText, useDropdownPosition, type DropdownOption } from './dropdown-list.component'

export const inputClassName = cn(
  'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm transition-colors',
  'placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none',
  'disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400',
  'dark:border-slate-700 dark:bg-slate-900 dark:disabled:bg-slate-800/50',
)

interface FormFieldProps {
  label: ReactNode
  error?: string
  hint?: ReactNode
  htmlFor?: string
  children: ReactNode
  className?: string
}

export const FormField = ({ label, error, hint, htmlFor, children, className }: FormFieldProps) => {
  const generatedId = useId()
  const child = Children.count(children) === 1 && isValidElement(children) ? children : null
  const childId = child ? (child.props as { id?: string }).id : undefined
  const fieldId = htmlFor ?? childId ?? generatedId
  // Եթե դաշտին id չի տրվել, կցում ենք այն, որ <label htmlFor>-ը իրականում կապվի դաշտին
  const content =
    child && !childId && !htmlFor && typeof child.type !== 'symbol'
      ? cloneElement(child as ReactElement<{ id?: string }>, { id: fieldId })
      : children

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={fieldId} className="text-xs font-semibold text-slate-600 dark:text-slate-300">
        {label}
      </label>
      {content}
      {error ? (
        <p className="text-xs font-medium text-red-600" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-slate-400">{hint}</p>
      )}
    </div>
  )
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }>(
  ({ className, hasError, ...props }, ref) => (
    // autoComplete-ը անջատված է. բրաուզերի սեփական հուշումների ցուցակը կտրում է երկար
    // անունները և չի ենթարկվում ձևավորման։ Հարկ եղած դեպքում փոխարինվում է ComboboxInput-ով։
    <input
      ref={ref}
      autoComplete="off"
      className={cn(inputClassName, hasError && 'border-red-400', className)}
      {...props}
    />
  ),
)
TextInput.displayName = 'TextInput'

/** Երբ ցուցակը երկար է, վերևում ավելանում է որոնման դաշտ։ */
const SEARCHABLE_FROM = 10

interface NativeOption extends DropdownOption {
  label: string
}

/** Հավաքում է <option>-ները (ներառյալ <optgroup>-ի ներսինները)՝ ցուցակ կառուցելու համար։ */
const collectOptions = (children: ReactNode): NativeOption[] => {
  const result: NativeOption[] = []
  const walk = (nodes: ReactNode): void => {
    Children.forEach(nodes, (node) => {
      if (!isValidElement(node)) return
      const props = node.props as { value?: string | number; children?: ReactNode; disabled?: boolean; label?: string }
      if (node.type === 'option') {
        // Տեքստը կարող է լինել մի քանի մասից՝ {name} ({count})
        const label = Array.isArray(props.children)
          ? props.children.map((part) => (typeof part === 'object' ? '' : String(part ?? ''))).join('')
          : typeof props.children === 'string'
            ? props.children
            : String(props.children ?? props.value ?? '')
        result.push({
          value: String(props.value ?? label),
          label,
          disabledReason: props.disabled ? ' ' : undefined,
        })
        return
      }
      walk(props.children)
    })
  }
  walk(children)
  return result
}

/** React-ի հետևած արժեքը փոխելու միակ հուսալի ձևը՝ native setter + change իրադարձություն։ */
const setSelectValue = (node: HTMLSelectElement, value: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
  if (setter) setter.call(node, value)
  else node.value = value
  node.dispatchEvent(new Event('change', { bubbles: true }))
}

/**
 * Ընտրացանկ՝ բրաուզերի համակարգային ցուցակի փոխարեն։ Ներսում մնում է իսկական
 * `<select>`-ը (թաքնված), ուստի `react-hook-form`-ի `register`-ը և սովորական
 * `value/onChange`-ը աշխատում են առանց փոփոխության, իսկ երևացող ցուցակը մերն է՝
 * երկար անունները ամբողջությամբ, ստեղնաշարով տեղաշարժ, ✓ ընտրվածի վրա և որոնում։
 */
export const SelectInput = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, id, disabled, 'aria-label': ariaLabel, ...props }, ref) => {
    const nativeRef = useRef<HTMLSelectElement | null>(null)
    const [isOpen, setIsOpen] = useState(false)
    const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
    const [current, setCurrent] = useState('')
    const [highlighted, setHighlighted] = useState(0)
    const [query, setQuery] = useState('')
    const listId = useId()

    const options = useMemo(() => collectOptions(children), [children])
    const isSearchable = options.length >= SEARCHABLE_FROM
    const visible = useMemo(() => {
      const needle = normalizeOptionText(query)
      return needle ? options.filter((option) => normalizeOptionText(option.label).includes(needle)) : options
    }, [options, query])

    // Արժեքը կարող է փոխվել նաև դրսից (form.reset, controlled value), ուստի
    // ամեն render-ից հետո համաժամեցվում է իսկական <select>-ի հետ
    useEffect(() => {
      const node = nativeRef.current
      if (node && node.value !== current) setCurrent(node.value)
    })

    const dropdownStyle = useDropdownPosition(anchor, isOpen)

    // Փակվում է դրսում սեղմելիս. blur-ով փակելը խանգարում է որոնման դաշտին
    useEffect(() => {
      if (!isOpen) return
      const onPointerDown = (event: MouseEvent | TouchEvent) => {
        const target = event.target as HTMLElement | null
        if (!target) return
        if (anchor?.contains(target) || target.closest('[data-dropdown-list]')) return
        setIsOpen(false)
      }
      document.addEventListener('mousedown', onPointerDown)
      document.addEventListener('touchstart', onPointerDown)
      return () => {
        document.removeEventListener('mousedown', onPointerDown)
        document.removeEventListener('touchstart', onPointerDown)
      }
    }, [isOpen, anchor])
    const selectedLabel = options.find((option) => option.value === current)?.label ?? ''

    const open = () => {
      setQuery('')
      setHighlighted(Math.max(options.findIndex((option) => option.value === current), 0))
      setIsOpen(true)
    }

    const choose = (value: string) => {
      const node = nativeRef.current
      if (node) setSelectValue(node, value)
      setCurrent(value)
      setIsOpen(false)
    }

    const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Tab' && isOpen) {
        setIsOpen(false)
        return
      }
      if (event.key === 'Escape' && isOpen) {
        event.stopPropagation()
        setIsOpen(false)
        return
      }
      if (!isOpen && (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault()
        open()
        return
      }
      if (!isOpen) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setHighlighted((index) => moveHighlight(visible, index, event.key === 'ArrowDown' ? 1 : -1))
      } else if (event.key === 'Enter' && visible[highlighted]) {
        event.preventDefault()
        choose(visible[highlighted].value)
      }
    }

    return (
      <div className={cn('relative', className)}>
        <select
          ref={(node) => {
            nativeRef.current = node
            if (typeof ref === 'function') ref(node)
            else if (ref) ref.current = node
          }}
          tabIndex={-1}
          aria-hidden
          className="sr-only"
          disabled={disabled}
          {...props}
        >
          {children}
        </select>
        <button
          type="button"
          id={id}
          ref={setAnchor}
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-label={ariaLabel}
          title={selectedLabel}
          disabled={disabled}
          onClick={() => (isOpen ? setIsOpen(false) : open())}
          onKeyDown={onKeyDown}
          className={cn(
            inputClassName,
            'flex cursor-pointer items-center gap-2 pr-3 text-left',
            isOpen && 'border-brand-500 ring-2 ring-brand-500/20',
            className,
          )}
        >
          <span className={cn('min-w-0 flex-1 truncate', !selectedLabel && 'text-slate-400')}>{selectedLabel}</span>
          <ChevronDown className={cn('size-4 shrink-0 text-slate-400 transition-transform', isOpen && 'rotate-180')} />
        </button>
        {dropdownStyle && (
          <DropdownList
            id={listId}
            style={dropdownStyle}
            options={visible}
            selectedValue={current}
            highlightedValue={visible[highlighted]?.value}
            onSelect={choose}
            header={
              isSearchable && (
                <input
                  autoFocus
                  value={query}
                  autoComplete="off"
                  placeholder="Որոնել..."
                  aria-label="Որոնել ցուցակում"
                  onChange={(event) => {
                    setQuery(event.target.value)
                    setHighlighted(0)
                  }}
                  onKeyDown={onKeyDown}
                  // Ֆոկուսը որոնման դաշտում է, ուստի կոճակի blur-ը չպետք է փակի ցուցակը
                  onMouseDown={(event) => event.stopPropagation()}
                  className="mb-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-900"
                />
              )
            }
          />
        )}
      </div>
    )
  },
)
SelectInput.displayName = 'SelectInput'

interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
}

interface SegmentedControlProps<T extends string> {
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
  className?: string
}

/**
 * Մի քանի տարբերակից մեկի ընտրություն (tab-երի տեսքով)։ Հեռախոսում, երբ
 * ներդիրները էկրանից լայն են, շարքը ոլորվում է իր ներսում և էջը չի լայնացնում։
 */
export const SegmentedControl = <T extends string>({ value, options, onChange, className }: SegmentedControlProps<T>) => (
  <div
    className={cn('inline-flex rounded-lg bg-slate-100 p-1 max-sm:max-w-full max-sm:overflow-x-auto dark:bg-slate-800', className)}
    role="tablist"
  >
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        role="tab"
        aria-selected={value === option.value}
        onClick={() => onChange(option.value)}
        className={cn(
          'flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors',
          value === option.value
            ? 'bg-white text-brand-700 shadow-sm dark:bg-slate-700 dark:text-white'
            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
        )}
      >
        {option.label}
      </button>
    ))}
  </div>
)
