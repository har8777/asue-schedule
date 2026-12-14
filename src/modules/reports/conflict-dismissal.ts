import type { ScheduleConflict } from '../schedule/schedule.types.ts'

/**
 * «Խաչվող դասեր» էջի ծանուցումների մաքրումը։ Դասերին չի դիպչում. պարզապես
 * հիշվում է, թե որ բախումներն են արդեն տեսել, և դրանք այլևս չեն ցուցադրվում։
 * Եթե բախմանը նոր տեղ (կուրս, հոսք) է ավելանում, այն համարվում է նոր և նորից երևում է։
 */
export const conflictKey = (conflict: ScheduleConflict): string => {
  const places = conflict.locations
    .map((location) => `${location.cohortId}/${location.streamId}/${location.partIndex}`)
    .sort()
    .join(',')
  return `${conflict.kind}|${conflict.name.trim().toLocaleLowerCase('hy')}|${conflict.day}|${conflict.slot}|${places}`
}

export interface DismissedSplit {
  visible: ScheduleConflict[]
  hiddenCount: number
  /** Պահվածներից միայն դեռ գոյություն ունեցողները. ուղղվածները դուրս են գալիս, որ ցուցակը չաճի։ */
  activeDismissedKeys: string[]
}

export const splitDismissed = (conflicts: ScheduleConflict[], dismissedKeys: string[]): DismissedSplit => {
  const dismissed = new Set(dismissedKeys)
  const visible: ScheduleConflict[] = []
  const active: string[] = []
  for (const conflict of conflicts) {
    const key = conflictKey(conflict)
    if (dismissed.has(key)) active.push(key)
    else visible.push(conflict)
  }
  return { visible, hiddenCount: active.length, activeDismissedKeys: active }
}
