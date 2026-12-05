import { forwardRef, useId, useMemo, useState, type KeyboardEvent } from 'react'
import { cn } from '../utils/classnames'
import {
  DropdownList,
  moveHighlight,
  normalizeOptionText,
  useDropdownPosition,
  type DropdownOption,
} from './dropdown-list.component'
import { inputClassName } from './form-controls.component'

const MAX_VISIBLE_OPTIONS = 60

interface ComboboxInputProps {
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  /** Պարզ անուններ կամ ցուցակի տարրեր՝ ոչ ակտիվ լինելու պատճառով։ */
  options: (string | DropdownOption)[]
  placeholder?: string
  id?: string
  hasError?: boolean
  className?: string
  disabled?: boolean
  /**
   * Խիստ ռեժիմ. ազատ տեքստ գրել չի թույլատրվում — դաշտից դուրս գալիս ցուցակում
   * չեղած արժեքը մաքրվում է։ Գրելը մնում է որպես որոնում։
   */
  strict?: boolean
}

/**
 * Մեկ արժեքով դաշտ՝ առաջարկներով (օր.՝ առարկա)։ Կարելի է ընտրել ցուցակից կամ գրել ազատ։
 */
export const ComboboxInput = forwardRef<HTMLInputElement, ComboboxInputProps>(
  (
    { value: rawValue, onChange, onBlur, options: rawOptions, placeholder, id, hasError, className, disabled, strict },
    ref,
  ) => {
    // Դաշտը կարող է դեռ չլրացված լինել (react-hook-form-ի նոր տող)
    const value = rawValue ?? ''
    const options = rawOptions ?? []
    const [isOpen, setIsOpen] = useState(false)
    const [highlighted, setHighlighted] = useState(0)
    const [anchor, setAnchor] = useState<HTMLInputElement | null>(null)
    const listId = useId()

    const allOptions = useMemo<DropdownOption[]>(
      () => options.map((option) => (typeof option === 'string' ? { value: option } : option)),
      [options],
    )
    const visibleOptions = useMemo(() => {
      const needle = normalizeOptionText(value)
      return allOptions
        .filter((option) => !needle || normalizeOptionText(option.value).includes(needle))
        .filter((option) => normalizeOptionText(option.value) !== needle)
        .slice(0, MAX_VISIBLE_OPTIONS)
    }, [allOptions, value])
    const dropdownStyle = useDropdownPosition(anchor, isOpen && visibleOptions.length > 0)

    const select = (next: string) => {
      onChange(next)
      setIsOpen(false)
      setHighlighted(0)
    }

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setIsOpen(true)
        setHighlighted((current) => moveHighlight(visibleOptions, current, event.key === 'ArrowDown' ? 1 : -1))
      } else if (event.key === 'Enter' && isOpen && visibleOptions[highlighted]) {
        event.preventDefault()
        select(visibleOptions[highlighted].value)
      } else if (event.key === 'Escape' && isOpen) {
        // Փակում է միայն ցուցակը, ոչ թե ամբողջ պատուհանը
        event.stopPropagation()
        setIsOpen(false)
      }
    }

    return (
      <>
        <input
          ref={(node) => {
            setAnchor(node)
            if (typeof ref === 'function') ref(node)
            else if (ref) ref.current = node
          }}
          id={id}
          value={value}
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listId}
          autoComplete="off"
          placeholder={placeholder}
          disabled={disabled}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            onChange(event.target.value)
            setIsOpen(true)
            setHighlighted(0)
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            setIsOpen(false)
            // Խիստ ռեժիմում ցուցակից դուրս գրվածը չի պահվում
            if (strict && value && !allOptions.some((option) => normalizeOptionText(option.value) === normalizeOptionText(value))) {
              onChange('')
            }
            onBlur?.()
          }}
          className={cn(inputClassName, hasError && 'border-red-400', className)}
        />
        {dropdownStyle && (
          <DropdownList
            id={listId}
            style={dropdownStyle}
            options={visibleOptions}
            highlightedValue={visibleOptions[highlighted]?.value}
            onSelect={select}
          />
        )}
      </>
    )
  },
)
ComboboxInput.displayName = 'ComboboxInput'
