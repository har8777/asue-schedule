import { FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../common/components/button.component'
import { useToast } from '../../common/components/toast.context'
import { getErrorMessage } from '../../common/http/http-error'
import type { FacultyWithCohorts } from '../../faculties/faculties.types'
import { useSettings } from '../../settings/settings.context'
import { downloadAllFacultiesExcel, type BulkExcelResult } from '../services/bulk-excel.service'

/** Ընդհանուր հաղորդագրություններ զանգվածային Excel արտահանման արդյունքի համար։ */
export const notifyBulkExcelResult = (
  toast: ReturnType<typeof useToast>,
  result: BulkExcelResult,
  successPrefix: string,
): void => {
  if (result.failed > 0) {
    const reason = result.firstError ? ` (${result.firstError})` : ''
    toast.error(`${result.failed} կուրսի դասացուցակը չհաջողվեց ներբեռնել${reason}։`)
  }
  if (result.sheets > 0) {
    toast.success(`${successPrefix} ${result.sheets} թերթ։`)
  } else if (result.failed === 0) {
    toast.info('Դասեր դեռ չկան՝ արտահանելու համար։')
  }
}

/**
 * «Ներբեռնել ամբողջ դասացուցակը (Excel)»՝ տրված ֆակուլտետների բոլոր կուրսերը մեկ
 * ֆայլով։ Տեղափոխվել է «Դասացուցակ» էջից «Տեղեկատու» էջ. աշխատանքը նույնն է։
 */
export const DownloadAllSchedulesButton = ({ faculties }: { faculties: FacultyWithCohorts[] }) => {
  const { settings } = useSettings()
  const toast = useToast()
  const [isExporting, setIsExporting] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)

  const exportAll = async () => {
    setIsExporting(true)
    setProgress(null)
    try {
      const result = await downloadAllFacultiesExcel(faculties, {
        settings,
        onProgress: (done, total) => setProgress({ done, total }),
      })
      notifyBulkExcelResult(toast, result, 'Ամբողջ դասացուցակը ներբեռնվեց՝')
    } catch (exportError) {
      toast.error(getErrorMessage(exportError, 'Excel ֆայլը ստեղծել չհաջողվեց։'))
    } finally {
      setIsExporting(false)
      setProgress(null)
    }
  }

  return (
    <Button
      variant="secondary"
      size="sm"
      // Նեղ հեռախոսում երկար անվանումը տեղափոխվում է հաջորդ տող
      className="max-sm:h-auto max-sm:min-h-9 max-sm:shrink max-sm:py-2 max-sm:text-left max-sm:whitespace-normal"
      icon={<FileSpreadsheet className="size-4 shrink-0" />}
      isLoading={isExporting}
      disabled={faculties.length === 0}
      onClick={exportAll}
      title={faculties.length === 0 ? 'Արտահանելու ֆակուլտետներ չկան' : undefined}
    >
      {isExporting
        ? progress && progress.total > 0
          ? `Ներբեռնվում է… (${progress.done}/${progress.total})`
          : 'Ներբեռնվում է…'
        : 'Ներբեռնել ամբողջ դասացուցակը (Excel)'}
    </Button>
  )
}
