import { useSettings } from '../../settings/settings.context'
import { ApprovalBlock } from './approval-block.component'

interface AsueLetterheadProps {
  /** Վերնագրի տակի տողը՝ ֆակուլտետ, ուսումնական տարի, կուրս և հոսք։ */
  subtitle: string
}

/**
 * Պաշտոնական դասացուցակի վերնագիրը՝ ՀՊՏՀ-ի ձևաթղթի տեսքով։ Ձախում՝ լոգոն (եթե
 * միացված է), աջում՝ «ՀԱՍՏԱՏՈՒՄ ԵՄ» դաշտը, կենտրոնում՝ «ԴԱՍԱՑՈՒՑԱԿ»։
 *
 * Ձախ անկյունում տեքստ չկա. այնտեղ լոգոն է, որը գլխավոր ադմինը վերբեռնում է
 * «Կարգավորումներ»-ից և միացնում «Ցուցադրել լոգոն» վանդակով։
 */
export const AsueLetterhead = ({ subtitle }: AsueLetterheadProps) => {
  const { settings } = useSettings()
  const showLogo = settings.showLogo && Boolean(settings.logo)

  return (
    <header className="mb-2">
      <div className="flex items-start justify-between gap-4">
        <div className="flex h-12 min-w-24 items-center">
          {showLogo && <img src={settings.logo} alt="Լոգո" className="h-12 w-auto object-contain" />}
        </div>

        <ApprovalBlock />
      </div>

      <h2 className="mt-1 text-center text-lg font-extrabold tracking-[0.35em]">ԴԱՍԱՑՈՒՑԱԿ</h2>
      <p className="mt-0.5 text-center text-[11px] font-bold">{subtitle}</p>
    </header>
  )
}
