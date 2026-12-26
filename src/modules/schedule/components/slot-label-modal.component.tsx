import { useEffect, useState } from 'react'
import { Button } from '../../common/components/button.component'
import { FormField, TextInput } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { useToast } from '../../common/components/toast.context'
import { getErrorMessage } from '../../common/http/http-error'
import type { SlotKey } from '../schedule.constants'
import { formatSheetDay } from '../schedule.official'
import { scheduleRequests } from '../schedule.requests'
import type { Cohort } from '../schedule.types'
import { resolveSlotLabel } from '../schedule.utils'

/** Որ օրվա «Ժամ» վանդակն է խմբագրվում։ */
export interface SlotLabelTarget {
  day: string
  /** Սեղմված դասաժամը՝ նրա դաշտը բացվում է ակտիվ։ */
  slot: SlotKey
  /** Այդ օրվա բոլոր դասաժամերը՝ աղյուսակի հերթականությամբ։ */
  daySlots: SlotKey[]
}

/** Սերվերի սահմանը՝ տե՛ս cohorts.service.ts (MAX_SLOT_LABEL_LENGTH)։ */
const MAX_LABEL_LENGTH = 30

/**
 * 3-րդ հերթ (միայն մագիստրատուրա). դասերը 16:00–22:00, մեկ դասաժամը՝ 80 րոպե,
 * դասաժամերի միջև՝ 10 րոպե ընդմիջում. 16:00–17:20, 17:30–18:50, 19:00–20:20,
 * 20:30–21:50։
 */
const THIRD_SHIFT = { startMinutes: 16 * 60, endMinutes: 22 * 60, lessonMinutes: 80, breakMinutes: 10 }

const formatTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** Օրվա դասաժամերի ժամերը՝ 3-րդ հերթի համար։ 22:00-ից հետո ավարտվողը չի լրացվում։ */
export const buildThirdShiftLabels = (slots: SlotKey[]): Partial<Record<SlotKey, string>> => {
  const labels: Partial<Record<SlotKey, string>> = {}
  slots.forEach((slot, index) => {
    const start = THIRD_SHIFT.startMinutes + index * (THIRD_SHIFT.lessonMinutes + THIRD_SHIFT.breakMinutes)
    const end = start + THIRD_SHIFT.lessonMinutes
    if (end <= THIRD_SHIFT.endMinutes) labels[slot] = `${formatTime(start)}–${formatTime(end)}`
  })
  return labels
}

interface SlotLabelModalProps {
  cohort: Cohort
  target: SlotLabelTarget | null
  onClose: () => void
  onSaved: (cohort: Cohort) => void
}

/**
 * «Ժամ» վանդակի խմբագրում մեկ օրվա համար։ Փոխվում է միայն գրվածքը. դասերը,
 * դասաժամերը և աղյուսակի ձևը մնում են նույնը։
 */
export const SlotLabelModal = ({ cohort, target, onClose, onSaved }: SlotLabelModalProps) => {
  const toast = useToast()
  const [drafts, setDrafts] = useState<Partial<Record<SlotKey, string>>>({})
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (!target) return
    setDrafts(
      Object.fromEntries(target.daySlots.map((slot) => [slot, resolveSlotLabel(cohort.settings, target.day, slot)])),
    )
  }, [target, cohort.settings])

  const fillThirdShift = () => {
    if (!target) return
    setDrafts((current) => ({ ...current, ...buildThirdShiftLabels(target.daySlots) }))
  }

  const resetToNumbers = () => {
    if (!target) return
    setDrafts(Object.fromEntries(target.daySlots.map((slot) => [slot, slot])))
  }

  const save = async () => {
    if (!target) return
    setIsSaving(true)
    try {
      const labels = Object.fromEntries(
        target.daySlots.map((slot) => {
          const value = (drafts[slot] ?? '').trim()
          return [slot, value && value !== slot ? value : null]
        }),
      )
      const updated = await scheduleRequests.setSlotLabels(cohort.id, target.day, labels)
      onSaved(updated)
      toast.success('Ժամերը պահպանվեցին')
      onClose()
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen={target !== null}
      onClose={onClose}
      size="sm"
      align="center"
      title={target ? `Ժամեր՝ ${formatSheetDay(target.day)}` : 'Ժամեր'}
      description="Փոփոխությունը վերաբերում է միայն այս օրվան՝ կուրսի բոլոր հոսքերում։ Դատարկ թողնված դաշտում կերևա դասաժամի համարը։"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Չեղարկել
          </Button>
          <Button isLoading={isSaving} onClick={() => void save()}>
            Պահպանել
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        noValidate
      >
        {target?.daySlots.map((slot) => (
          <FormField key={slot} label={`${slot} դասաժամ`}>
            <TextInput
              value={drafts[slot] ?? ''}
              maxLength={MAX_LABEL_LENGTH}
              placeholder={slot}
              autoFocus={slot === target.slot}
              onChange={(event) => setDrafts((current) => ({ ...current, [slot]: event.target.value }))}
            />
          </FormField>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={fillThirdShift}>
            3-րդ հերթ (16:00–22:00)
          </Button>
          <Button variant="ghost" size="sm" onClick={resetToNumbers}>
            Վերադարձնել համարները
          </Button>
        </div>
        {/* Enter-ով պահպանելու համար */}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  )
}
