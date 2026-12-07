import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { getErrorMessage } from '../common/http/http-error'
import { DEFAULT_SLOT_TIMES } from '../schedule/schedule.constants'
import { settingsRequests } from './settings.requests'
import type { PublicSettings } from './settings.types'

const DEFAULT_SETTINGS: PublicSettings = {
  universityName: 'ՀՊՏՀ',
  semesterLabel: '',
  activeSemester: 1,
  semesterStartDate: null,
  weeksCount: 16,
  academicYear: '',
  approverTitle: 'ՊՐՈՌԵԿՏՈՐ',
  approverName: '',
  approvalDate: '',
  partTimeHeadLabel: 'Ակադեմիական կազմի սպասարկման բաժնի պետ',
  partTimeHeadName: '',
  logo: '',
  approverSignature: '',
  partTimeHeadSignature: '',
  seal: '',
  showLogo: false,
  showSignatures: false,
  showApproverSignature: false,
  showPartTimeHeadSignature: false,
  showDeanSignature: false,
  slotTimes: DEFAULT_SLOT_TIMES,
  officials: [],
}

interface SettingsContextValue {
  settings: PublicSettings
  setSettings: (settings: PublicSettings) => void
  /** Սերվերից բեռնելու սխալը, կամ null։ Ցուցադրվում է ադմինի էջում՝ ոչ արգելափակող։ */
  error: string | null
  reload: () => Promise<void>
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

/** Համալսարանի ընդհանուր կարգավորումները (դասաժամերի ժամեր, կիսամյակ)՝ բեռնված մեկ անգամ։ */
export const SettingsProvider = ({ children }: { children: ReactNode }) => {
  const [settings, setSettingsState] = useState<PublicSettings>(DEFAULT_SETTINGS)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const next = await settingsRequests.get()
      setSettingsState(next)
      setError(null)
    } catch (loadError) {
      // Ցուցադրումը շարունակվում է նախնական արժեքներով, բայց ադմինը պետք է իմանա
      setError(getErrorMessage(loadError))
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const setSettings = useCallback((next: PublicSettings) => {
    setSettingsState(next)
    setError(null)
  }, [])

  return <SettingsContext.Provider value={{ settings, setSettings, error, reload }}>{children}</SettingsContext.Provider>
}

export const useSettings = (): SettingsContextValue => {
  const context = useContext(SettingsContext)
  if (!context) throw new Error('useSettings-ը պետք է օգտագործվի SettingsProvider-ի ներսում')
  return context
}
