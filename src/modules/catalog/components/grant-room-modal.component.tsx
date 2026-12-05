import { Share2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../common/components/button.component'
import { SelectInput } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { useToast } from '../../common/components/toast.context'
import { getErrorMessage } from '../../common/http/http-error'
import type { Faculty } from '../../faculties/faculties.types'
import { catalogRequests } from '../catalog.requests'
import type { CatalogItem } from '../catalog.types'

interface GrantRoomModalProps {
  /** Տրամադրվող լսարանը. `null`՝ պատուհանը փակ է։ */
  room: CatalogItem | null
  /** Ֆակուլտետները, որոնց կարելի է տրամադրել (առանց տիրոջ)։ */
  faculties: Faculty[]
  /** Լսարանի **տիրոջ** ֆակուլտետի կարճ անունը՝ ցուցադրվող տառի համար։ */
  ownerShortName: string
  onClose: () => void
  onGranted: () => void
}

/**
 * Լսարանը տրամադրում է ուրիշ ֆակուլտետին։ Ստացողի ցուցակում այն երևում է տիրոջ
 * ֆակուլտետի առաջին տառով (օր.՝ Կառավարման 205-ը՝ «Կ205»), իսկ բախումների
 * ստուգումը այն համարում է **նույն ֆիզիկական սենյակը**։
 */
export const GrantRoomModal = ({ room, faculties, ownerShortName, onClose, onGranted }: GrantRoomModalProps) => {
  const toast = useToast()
  const [facultyId, setFacultyId] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  if (!room) return null

  const target = faculties.find((item) => item.id === facultyId) ?? faculties[0]
  // Տառը **տիրոջ** ֆակուլտետինն է, ոչ թե ստացողի
  const preview = `${ownerShortName.slice(0, 1)}${room.name}`

  const submit = async (): Promise<void> => {
    if (!target) return
    setIsSaving(true)
    try {
      await catalogRequests.grantRoom(room.id, target.id)
      toast.success(`«${room.name}» լսարանը տրամադրվեց «${target.name}»-ին`)
      onGranted()
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="sm"
      closeOnBackdrop={false}
      title={`Տրամադրել «${room.name}» լսարանը`}
      description="Ստացող ֆակուլտետի դասացուցակում այն կերևա տիրոջ առաջին տառով"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>
            Չեղարկել
          </Button>
          <Button icon={<Share2 className="size-4" />} isLoading={isSaving} onClick={() => void submit()}>
            Տրամադրել
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Ո՞ր ֆակուլտետին
          <SelectInput value={target?.id ?? ''} onChange={(event) => setFacultyId(event.target.value)}>
            {faculties.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </SelectInput>
        </label>
        <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
          Նրա ցուցակում կերևա որպես <span className="font-mono text-sm">{preview}</span>։ Նույն ժամին երկու
          ֆակուլտետը այս լսարանը զբաղեցնել չեն կարողանա։
        </p>
      </div>
    </Modal>
  )
}
