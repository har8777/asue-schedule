import { useLayoutEffect, useState, type RefObject } from 'react'

/** Էկրանի եզրից նվազագույն հեռավորությունը (px)։ */
const EDGE_GAP = 8

/**
 * Բացվող մենյուի կողմը։ Նախընտրելին աջն է (մենյուն բացվում է կոճակի աջ եզրից
 * դեպի ձախ), բայց եթե այդպես դուրս կգա էկրանից (հեռախոսում կոճակը հաճախ ձախ
 * եզրին է), մենյուն բացվում է կոճակի ձախ եզրից դեպի աջ։ Չափվում է բացվելու
 * պահին՝ նկարվելուց առաջ, ուստի մենյուն չի «ցատկում»։
 */
export const useDropdownAlign = (anchorRef: RefObject<HTMLElement | null>, isOpen: boolean, menuWidth: number) => {
  const [align, setAlign] = useState<'left' | 'right'>('right')

  useLayoutEffect(() => {
    if (!isOpen || !anchorRef.current) return
    const rect = anchorRef.current.getBoundingClientRect()
    const viewportWidth = document.documentElement.clientWidth
    const fitsRight = rect.right - menuWidth >= EDGE_GAP
    const fitsLeft = rect.left + menuWidth <= viewportWidth - EDGE_GAP
    setAlign(!fitsRight && fitsLeft ? 'left' : 'right')
  }, [anchorRef, isOpen, menuWidth])

  return align === 'left' ? 'left-0' : 'right-0'
}
