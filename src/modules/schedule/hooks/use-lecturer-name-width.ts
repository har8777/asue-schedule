import { useLayoutEffect, useState, type RefObject } from 'react'

/**
 * Աղյուսակի ամենաերկար «Ազգանուն Անուն»-ի իրական լայնությունը պիքսելներով
 * (`data-lecturer-name` նշված չտողադարձվող կտորներից)։ Չափվում է էկրանին
 * նկարելուց առաջ, իսկ տառատեսակը բեռնվելուց հետո՝ վերաչափվում։
 */
export const useLecturerNameWidth = (tableRef: RefObject<HTMLTableElement | null>, content: unknown): number => {
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    let isActive = true
    const measure = () => {
      const table = tableRef.current
      // Թաքնված աղյուսակը (display: none) չափ չունի՝ մնում է նախորդը
      if (!isActive || !table || table.offsetWidth === 0) return
      let widest = 0
      table.querySelectorAll<HTMLElement>('[data-lecturer-name]').forEach((node) => {
        widest = Math.max(widest, node.getBoundingClientRect().width)
      })
      setWidth(Math.ceil(widest))
    }
    measure()
    void document.fonts?.ready.then(measure)
    document.fonts?.addEventListener?.('loadingdone', measure)
    return () => {
      isActive = false
      document.fonts?.removeEventListener?.('loadingdone', measure)
    }
  }, [tableRef, content])

  return width
}
