import { ApprovalBlock } from '../../schedule/components/approval-block.component'
import { useSettings } from '../../settings/settings.context'

interface ExamLetterheadProps {
  /** Վերնագրի տակի տողը՝ ֆակուլտետ, ուսուցման ձև, կուրս, ուստարի։ */
  subtitle: string
}

/**
 * Քննագրաֆիկի վերնագիրը՝ ՀՊՏՀ-ի ձևաթղթի տեսքով։ Ձախում՝ լոգոն, աջում՝
 * «ՀԱՍՏԱՏՈՒՄ ԵՄ» դաշտը, կենտրոնում՝ «ՔՆՆԱԳՐԱՖԻԿ»։
 *
 * Դասացուցակի ձևաթուղթը առանձին կոմպոնենտ է (`AsueLetterhead`) և չի փոխվում —
 * այնտեղ վերնագիրը «ԴԱՍԱՑՈՒՑԱԿ» է և մնում է այդպես։
 */
export const ExamLetterhead = ({ subtitle }: ExamLetterheadProps) => {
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

      <h2 className="mt-1 text-center text-lg font-extrabold tracking-[0.35em]">ՔՆՆԱԳՐԱՖԻԿ</h2>
      <p className="mt-0.5 text-center text-[11px] font-bold">{subtitle}</p>
    </header>
  )
}
