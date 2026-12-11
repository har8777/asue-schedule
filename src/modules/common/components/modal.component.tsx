import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../utils/classnames'
import { DROPDOWN_BOUNDARY_ATTRIBUTE } from './dropdown-list.component'

type ModalSize = 'sm' | 'md' | 'lg' | 'xl'

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
}

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  size?: ModalSize
  footer?: ReactNode
  /**
   * Ֆոնին սեղմելը փակո՞ւմ է պատուհանը։ Լրացվող ձևերում անջատվում է՝ պատահական
   * սեղմումը չկորցնի մուտքագրածը (մնում են ✕-ը, «Չեղարկել»-ը և Escape-ը)։
   */
  closeOnBackdrop?: boolean
  /**
   * Դիրքը համակարգչում. `top`՝ վերևից ամրացված (երկար ձևերի համար, որ
   * պարունակության աճից դիրքը չցատկի), `center`՝ էկրանի մեջտեղում (կարճ
   * պատուհանների համար)։ Հեռախոսում պատուհանը միշտ բացվում է ներքևից։
   */
  align?: 'top' | 'center'
  children: ReactNode
}

/** Բաց պատուհանների կարգը. Escape-ը փակում է միայն ամենավերինը։ */
const openModals: string[] = []

/**
 * Պատուհան, որը հեռախոսում բացվում է ներքևից (bottom sheet), իսկ համակարգչում՝ կենտրոնում։
 * Փակվում է Escape-ով կամ ֆոնին սեղմելով։
 */
export const Modal = ({
  isOpen,
  onClose,
  title,
  description,
  size = 'md',
  footer,
  closeOnBackdrop = true,
  align = 'top',
  children,
}: ModalProps) => {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!isOpen) return
    openModals.push(titleId)
    // Էջի ոլորումը կողպվում է միայն առաջին պատուհանի բացվելիս և բացվում՝
    // վերջինի փակվելիս։ Նախկինում ամեն պատուհան պահում էր «նախորդ արժեքը».
    // ներդրված պատուհանի դեպքում այդ արժեքը արդեն 'hidden' էր, ու եթե
    // մայր պատուհանը փակվեր առաջինը (օր.՝ նավիգացիայի պատճառով), վերջում
    // վերականգնվում էր 'hidden'-ը և էջն ընդմիշտ մնում էր առանց ոլորման։
    if (openModals.length === 1) document.body.style.overflow = 'hidden'
    const previouslyFocused = document.activeElement as HTMLElement | null
    const focusable = panelRef.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])')
    focusable?.focus()

    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || openModals[openModals.length - 1] !== titleId) return
      onCloseRef.current()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      const index = openModals.lastIndexOf(titleId)
      if (index >= 0) openModals.splice(index, 1)
      if (openModals.length === 0) document.body.style.overflow = ''
      window.removeEventListener('keydown', handleKey)
      previouslyFocused?.focus?.()
    }
  }, [isOpen, titleId])

  if (!isOpen) return null

  return createPortal(
    // Համակարգչում պատուհանը լռելյայն ամրացված է վերևից. պարունակության աճից դիրքը չի ցատկում
    <div
      className={cn(
        'fixed inset-0 z-50 flex items-end justify-center overflow-y-auto sm:py-[6vh]',
        align === 'center' ? 'sm:items-center' : 'sm:items-start',
      )}
    >
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-[2px]"
        onClick={closeOnBackdrop ? onClose : undefined}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'animate-sheet-in relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:max-h-[88dvh] sm:rounded-2xl',
          'dark:bg-slate-900 dark:ring-1 dark:ring-slate-800',
          SIZE_CLASSES[size],
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-bold">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>}
          </div>
          <button
            type="button"
            data-close
            onClick={onClose}
            className="-mr-1 cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="Փակել"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4" {...{ [DROPDOWN_BOUNDARY_ATTRIBUTE]: '' }}>
          {children}
        </div>
        {footer && (
          <div className="safe-bottom flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
