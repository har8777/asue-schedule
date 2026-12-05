import { Check } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../utils/classnames'
import type { ReactNode } from 'react'

/** Ընտրության տարբերակ։ Եթե disabledReason կա, տարբերակը ցուցադրվում է ոչ ակտիվ՝ պատճառով։ */
export interface DropdownOption {
  value: string
  /** Ցուցադրվող տեքստը, եթե տարբերվում է արժեքից (ընտրացանկի համար)։ */
  label?: string
  disabledReason?: string
}

const DROPDOWN_MAX_HEIGHT = 320
const DROPDOWN_GAP = 6
/** Էկրանի եզրից նվազագույն հեռավորությունը, որ ցուցակը չկպչի։ */
const SCREEN_PADDING = 12

/**
 * Ցուցակի դիրքը էկրանի նկատմամբ (fixed)։ Ցուցակը ցուցադրվում է portal-ով՝ պատուհանի
 * վրայով, որ չկտրվի scroll ունեցող բլոկում և չտեղաշարժի մյուս տարրերը։
 * Ցուցակը մնում է մոտակա [data-dropdown-boundary] տարրի (օր.՝ modal-ի բովանդակության)
 * սահմաններում, որ չծածկի «Պահպանել»/«Չեղարկել» կոճակները։ Եթե ներքևում տեղ չկա,
 * բացվում է դաշտից վերև։
 */
export const DROPDOWN_BOUNDARY_ATTRIBUTE = 'data-dropdown-boundary'

export const useDropdownPosition = (anchor: HTMLElement | null, isOpen: boolean): CSSProperties | null => {
  const [style, setStyle] = useState<CSSProperties | null>(null)

  useLayoutEffect(() => {
    if (!isOpen || !anchor) return
    const update = () => {
      const rect = anchor.getBoundingClientRect()
      const boundary = anchor.closest(`[${DROPDOWN_BOUNDARY_ATTRIBUTE}]`)?.getBoundingClientRect()
      const boundaryTop = Math.max(boundary?.top ?? 0, 0)
      const boundaryBottom = Math.min(boundary?.bottom ?? window.innerHeight, window.innerHeight)
      const spaceBelow = boundaryBottom - rect.bottom - DROPDOWN_GAP * 2
      const spaceAbove = rect.top - boundaryTop - DROPDOWN_GAP * 2
      const opensUp = spaceBelow < Math.min(DROPDOWN_MAX_HEIGHT, 160) && spaceAbove > spaceBelow
      // Ցուցակը դաշտից նեղ չի լինում, բայց կարող է լայնանալ՝ երկար անունն ամբողջությամբ
      // ցույց տալու համար։ Եթե աջում տեղ չկա, հավասարեցվում է աջ եզրով։
      const roomRight = window.innerWidth - rect.left - SCREEN_PADDING
      const maxWidth = Math.max(rect.width, Math.min(640, Math.max(roomRight, rect.width)))
      const left = Math.min(rect.left, Math.max(SCREEN_PADDING, window.innerWidth - maxWidth - SCREEN_PADDING))
      setStyle({
        position: 'fixed',
        left,
        minWidth: rect.width,
        maxWidth,
        maxHeight: Math.max(Math.min(DROPDOWN_MAX_HEIGHT, opensUp ? spaceAbove : spaceBelow), 120),
        ...(opensUp ? { bottom: window.innerHeight - rect.top + DROPDOWN_GAP } : { top: rect.bottom + DROPDOWN_GAP }),
      })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [anchor, isOpen])

  return isOpen ? style : null
}

interface DropdownListProps {
  id: string
  style: CSSProperties
  options: DropdownOption[]
  highlightedValue?: string
  /** Ընթացիկ ընտրվածը՝ նշվում է ✓-ով (ընտրացանկի համար)։ */
  selectedValue?: string
  /** Ցուցակի վերևում ցուցադրվող տարր (օր.՝ որոնման դաշտ)։ */
  header?: ReactNode
  emptyText?: string
  onSelect: (value: string) => void
}

/**
 * Տարբերակների ցուցակ։ Սա փոխարինում է բրաուզերի <datalist>-ին, որը չի կարող ցույց տալ
 * ոչ ակտիվ տարբերակներ և որոշ բրաուզերներում «կախվում» է էկրանին պատուհանը փակելուց հետո։
 * Այստեղ ցուցակը React-ի մաս է և անհետանում է դաշտի հետ միասին։
 */
export const DropdownList = ({
  id,
  style,
  options,
  highlightedValue,
  selectedValue,
  header,
  emptyText,
  onSelect,
}: DropdownListProps) => {
  const listRef = useRef<HTMLDivElement | null>(null)

  // Ստեղնաշարով տեղաշարժվելիս ակտիվ տողը միշտ երևում է
  useEffect(() => {
    if (!highlightedValue) return
    listRef.current?.querySelector('[data-highlighted="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [highlightedValue])

  return createPortal(
    <div
      ref={listRef}
      style={style}
      data-dropdown-list=""
      className="scrollbar-thin z-[70] flex flex-col overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl ring-1 ring-black/5 dark:border-slate-700 dark:bg-slate-900 dark:ring-white/10"
    >
      {header}
      <ul id={id} role="listbox" className="flex flex-col gap-0.5">
        {options.map((option) => {
          const isDisabled = Boolean(option.disabledReason)
          const isHighlighted = !isDisabled && option.value === highlightedValue
          const isSelected = selectedValue !== undefined && option.value === selectedValue
          return (
            <li
              key={option.value}
              role="option"
              aria-selected={isSelected || isHighlighted}
              aria-disabled={isDisabled}
              data-highlighted={isHighlighted}
              // mousedown-ը, որ դաշտը չկորցնի ֆոկուսը մինչև ընտրությունը
              onMouseDown={(event) => {
                event.preventDefault()
                if (!isDisabled) onSelect(option.value)
              }}
              className={cn(
                'flex items-start gap-2 rounded-lg px-3 py-2 text-sm leading-snug transition-colors',
                isDisabled
                  ? 'cursor-not-allowed text-slate-400 dark:text-slate-500'
                  : 'cursor-pointer hover:bg-brand-50 dark:hover:bg-slate-800',
                isHighlighted && 'bg-brand-50 dark:bg-slate-800',
                isSelected && 'font-semibold text-brand-800 dark:text-brand-200',
              )}
            >
              {selectedValue !== undefined && (
                <Check className={cn('mt-0.5 size-4 shrink-0', isSelected ? 'opacity-100' : 'opacity-0')} />
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                {/* Երկար անունը չի կտրվում — փաթաթվում է, որ ամբողջությամբ երևա */}
                <span className={cn('break-words', isDisabled && 'line-through')}>{option.label ?? option.value}</span>
                {isDisabled && <span className="text-[11px] leading-tight">{option.disabledReason}</span>}
              </span>
            </li>
          )
        })}
        {options.length === 0 && (
          <li className="px-3 py-3 text-center text-sm text-slate-400">{emptyText ?? 'Համընկնում չկա'}</li>
        )}
      </ul>
    </div>,
    document.body,
  )
}

/** Ստեղնաշարով տեղաշարժ ակտիվ տարբերակների միջև։ */
export const moveHighlight = (enabled: DropdownOption[], current: number, delta: number): number =>
  enabled.length ? (current + delta + enabled.length) % enabled.length : 0

/** Համեմատման բանալի։ Դաշտը կարող է դեռ լրացված չլինել, ուստի `undefined`-ը դատարկ տող է։ */
export const normalizeOptionText = (text: string | null | undefined): string =>
  String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('hy')
