import { useEffect, useState, type DragEvent } from 'react'

/**
 * Ցանկի ձեռքով դասավորում՝ քաշելով կամ ↑ ↓ սլաքներով։ Փոփոխությունը մնում է
 * տեղում, մինչև էջը այն պահպանի. `saved`-ը պահպանված կարգն է և պետք է լինի
 * կայուն հղում (`useMemo`), որ ամեն նկարման ժամանակ ցանկը չզրոյանա։
 */
export const useReorderList = <T extends { id: string }>(saved: T[]) => {
  const [order, setOrder] = useState<T[]>(saved)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  // Պահպանված կարգը փոխվել է (պահպանում, նոր կամ ջնջված տարր)՝ սկսում ենք դրանից
  useEffect(() => {
    setOrder(saved)
  }, [saved])

  const endDrag = () => {
    setDragIndex(null)
    setDropIndex(null)
  }

  /** Տարրը մեկ քայլ վեր կամ վար։ */
  const move = (index: number, step: -1 | 1) => {
    setOrder((current) => {
      const target = index + step
      const moved = current[index]
      const swapped = current[target]
      if (!moved || !swapped) return current
      const next = [...current]
      next[index] = swapped
      next[target] = moved
      return next
    })
  }

  /** Քաշված տարրը դրվում է նոր տեղը, մնացածը սահում են։ */
  const dropAt = (target: number) => {
    setOrder((current) => {
      if (dragIndex === null || dragIndex === target) return current
      const next = [...current]
      const [moved] = next.splice(dragIndex, 1)
      if (moved) next.splice(target, 0, moved)
      return next
    })
    endDrag()
  }

  /** Չպահպանված փոփոխությունները չեղարկվում են։ */
  const reset = () => {
    setOrder(saved)
    endDrag()
  }

  /** Տողի քաշելու հատկությունները. `enabled`-ը կողպում է ցանկը պատահական շարժումից։ */
  const rowProps = (index: number, enabled = true) => ({
    draggable: enabled,
    onDragStart: () => setDragIndex(index),
    onDragEnd: endDrag,
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!enabled || dragIndex === null) return
      event.preventDefault()
      setDropIndex(index)
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (!enabled) return
      event.preventDefault()
      dropAt(index)
    },
  })

  return {
    order,
    isChanged: order.some((item, index) => item.id !== saved[index]?.id),
    /** Տողը, որը հենց հիմա քաշվում է։ */
    isDragged: (index: number) => dragIndex === index,
    /** Տողը, որի վրա կդրվի քաշվողը։ */
    isDropTarget: (index: number) => dropIndex === index && dragIndex !== index,
    move,
    reset,
    rowProps,
  }
}
