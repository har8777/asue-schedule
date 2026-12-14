import { Database, Download, TriangleAlert, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useAuth } from '../../auth/auth.context'
import { Button } from '../../common/components/button.component'
import { useConfirm } from '../../common/components/confirm.context'
import { Card, PageHeader } from '../../common/components/page-header.component'
import { useToast } from '../../common/components/toast.context'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { getErrorMessage } from '../../common/http/http-error'
import { downloadBlob } from '../../common/utils/download'
import { facultiesRequests } from '../../faculties/faculties.requests'
import { backupRequests, DATABASE_COPY_EXTENSION, isDatabaseCopy } from '../backup.requests'

/** Պահուստային պատճեններ և ամբողջական մաքրում (միայն գլխավոր ադմինիստրատոր)։ */
export const BackupPage = () => {
  useDocumentTitle('Պահուստավորում')
  const toast = useToast()
  const confirm = useConfirm()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const databaseInputRef = useRef<HTMLInputElement>(null)
  const { isSuperAdmin, logout } = useAuth()
  const [isDownloading, setIsDownloading] = useState(false)
  const [isDownloadingDatabase, setIsDownloadingDatabase] = useState(false)
  const [isRestoring, setIsRestoring] = useState(false)
  const [isRestoringDatabase, setIsRestoringDatabase] = useState(false)

  const download = async () => {
    setIsDownloading(true)
    try {
      downloadBlob(await backupRequests.download(), `asue-schedule-backup-${new Date().toISOString().slice(0, 10)}.json`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsDownloading(false)
    }
  }

  const downloadDatabase = async () => {
    setIsDownloadingDatabase(true)
    try {
      downloadBlob(
        await backupRequests.downloadDatabase(),
        `asue-schedule-full-copy-${new Date().toISOString().slice(0, 10)}.${DATABASE_COPY_EXTENSION}`,
      )
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setIsDownloadingDatabase(false)
    }
  }

  /**
   * Կայքի ամբողջական պատճեն՝ իր առանձին բաժնով և իր ֆայլով (`.asuedb`)։
   * Փոխարինվում է ամբողջ բազան՝ նաև օգտատերերը, ուստի հետո պետք է նորից մտնել։
   */
  const restoreDatabase = async (file: File) => {
    try {
      const data: unknown = JSON.parse(await file.text())
      if (!isDatabaseCopy(data)) {
        toast.error('Սա կայքի ամբողջական պատճենի ֆայլ չէ։ Սովորական պահուստը վերականգնվում է վերևի «Վերականգնել / ներմուծել» բաժնում։')
        return
      }
      const isConfirmed = await confirm({
        title: 'Վերականգնե՞լ կայքի ամբողջական պատճենը',
        isDanger: true,
        confirmText: 'Վերականգնել ամբողջը',
        message:
          'Այս կայքի ԱՄԲՈՂՋ բազան կփոխարինվի ֆայլի բազայով՝ դասացուցակներ, պլաններ, քննագրաֆիկ, տեղեկատու, կարգավորումներ, օգտատերեր և պատմություն։ Դրանից հետո կայք մտնելու եք այն կայքի մուտքանունով և գաղտնաբառով, որտեղից ֆայլը ներբեռնվել է։ Ներկա բազայի պատճենը կպահվի սերվերում։',
      })
      if (!isConfirmed) return
      setIsRestoringDatabase(true)
      const result = await backupRequests.restoreDatabase(data)
      toast.success(
        `Պատրաստ է. ${result.lessons} դաս, ${result.cohorts} կուրս, ${result.exams} քննություն, ${result.users} օգտատեր։ Մուտք գործեք նորից։`,
      )
      // Օգտատերերը փոխարինվել են. ներկա նիստը այլևս չի գործում
      logout()
    } catch (error) {
      toast.error(error instanceof SyntaxError ? 'Ֆայլը վնասված է կամ կայքի ամբողջական պատճեն չէ' : getErrorMessage(error))
    } finally {
      setIsRestoringDatabase(false)
      if (databaseInputRef.current) databaseInputRef.current.value = ''
    }
  }

  const restore = async (file: File) => {
    try {
      const data: unknown = JSON.parse(await file.text())
      if (isDatabaseCopy(data)) {
        toast.error('Սա կայքի ամբողջական պատճենն է։ Այն վերականգնվում է ներքևի «Կայքի տեղափոխում» բաժնում։')
        return
      }
      const isLegacy = typeof data === 'object' && data !== null && 'allSchedules' in data
      const isConfirmed = await confirm({
        title: isLegacy ? 'Ներմուծե՞լ հին տարբերակի տվյալները' : 'Վերականգնե՞լ պահուստից',
        isDanger: !isLegacy,
        confirmText: isLegacy ? 'Ներմուծել' : 'Վերականգնել',
        message: isLegacy
          ? 'Հին տարբերակի դասերը կավելացվեն ընթացիկ դասացուցակին։ Նույն վանդակներում առկա դասերը կփոխարինվեն։'
          : 'Ընթացիկ բոլոր ֆակուլտետները, բաժինները, կուրսերը, պլանները, քննությունները, դասերը և տեղեկատուն կփոխարինվեն ֆայլի տվյալներով։ Օգտատերերը չեն փոխվի։',
      })
      if (!isConfirmed) return
      setIsRestoring(true)
      const result = await backupRequests.restore(data)
      const examsPart = result.mode === 'full' && result.exams !== undefined ? `, ${result.exams} քննություն` : ''
      toast.success(`Պատրաստ է. ${result.lessons} դաս, ${result.cohorts} կուրս${examsPart}${result.mode === 'legacy' ? ' (հին ձևաչափ)' : ''}`)
    } catch (error) {
      toast.error(error instanceof SyntaxError ? 'Ֆայլը վավեր JSON չէ' : getErrorMessage(error))
    } finally {
      setIsRestoring(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const clearAll = async () => {
    const isConfirmed = await confirm({
      title: 'Ջնջե՞լ ԲՈԼՈՐ դասերը',
      isDanger: true,
      confirmText: 'Այո, ջնջել ամեն ինչ',
      message: 'Ամբողջ համալսարանի դասացուցակը կջնջվի։ Ֆակուլտետները, կուրսերը և տեղեկատուն կմնան։ Նախապես ներբեռնեք պահուստային պատճենը։',
    })
    if (!isConfirmed) return
    try {
      const result = await facultiesRequests.clearAllLessons()
      toast.success(`Ջնջվեց ${result.deleted} դաս`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <>
      <PageHeader title="Պահուստավորում" description="Պարբերաբար ներբեռնեք պահուստային պատճենը" />
      {/* grid-cols-1՝ նեղ էկրանում քարտը չի լայնանում կոճակի երկար անվան չափով */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="font-bold">Ներբեռնել պատճենը</h2>
          <p className="text-sm text-slate-500">JSON ֆայլ՝ ֆակուլտետներ, բաժիններ, կուրսեր, ուսումնական պլաններ, քննագրաֆիկ, դասեր, տեղեկատու և կարգավորումներ (առանց օգտատերերի գաղտնաբառերի)։</p>
          <Button className="self-start" icon={<Download className="size-4" />} isLoading={isDownloading} onClick={download}>
            Ներբեռնել
          </Button>
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="font-bold">Վերականգնել / ներմուծել</h2>
          <p className="text-sm text-slate-500">
            Ընդունում է այս համակարգի պատճենը, ինչպես նաև <strong>հին տարբերակի «Backup JSON»</strong> ֆայլը, որպեսզի արդեն լրացված դասացուցակները տեղափոխվեն։
          </p>
          <Button variant="secondary" className="self-start" icon={<Upload className="size-4" />} isLoading={isRestoring} onClick={() => fileInputRef.current?.click()}>
            Ընտրել ֆայլը
          </Button>
          <input ref={fileInputRef} type="file" accept=".json,application/json" className="hidden" onChange={(event) => event.target.files?.[0] && restore(event.target.files[0])} />
        </Card>
        {isSuperAdmin && (
          <Card className="flex flex-col gap-3 p-5 lg:col-span-2">
            <h2 className="font-bold">Կայքի տեղափոխում՝ ամբողջական պատճեն</h2>
            <p className="text-sm text-slate-500">
              Առանձին ֆայլ (<strong>.{DATABASE_COPY_EXTENSION}</strong>), որի մեջ <strong>ամբողջ բազան</strong> է. վերևի պատճենի ամեն ինչը, և նաև
              օգտատերերը՝ իրենց գաղտնաբառերով ու թույլտվություններով, և փոփոխությունների պատմությունը։ Հին համակարգչում ներբեռնեք ֆայլը, նոր
              համակարգչում վերականգնեք այստեղ, և կայքը կլինի նույնը։ Ֆայլը պահեք ապահով տեղում՝ այն պարունակում է օգտատերերի տվյալները։
            </p>
            <div className="flex flex-wrap gap-2">
              {/* Երկար անունները հեռախոսում անցնում են երկրորդ տող՝ էկրանից դուրս չգալով */}
              <Button className="max-w-full max-sm:h-auto max-sm:min-h-10 max-sm:py-2 max-sm:text-left max-sm:whitespace-normal" icon={<Database className="size-4" />} isLoading={isDownloadingDatabase} onClick={downloadDatabase}>
                Ներբեռնել ամբողջական պատճենը
              </Button>
              <Button
                variant="secondary"
                className="max-w-full max-sm:h-auto max-sm:min-h-10 max-sm:py-2 max-sm:text-left max-sm:whitespace-normal"
                icon={<Upload className="size-4" />}
                isLoading={isRestoringDatabase}
                onClick={() => databaseInputRef.current?.click()}
              >
                Վերականգնել ամբողջական պատճենից
              </Button>
            </div>
            <input
              ref={databaseInputRef}
              type="file"
              accept={`.${DATABASE_COPY_EXTENSION}`}
              className="hidden"
              onChange={(event) => event.target.files?.[0] && restoreDatabase(event.target.files[0])}
            />
          </Card>
        )}
        <Card className="flex flex-col gap-3 border-red-200 p-5 lg:col-span-2 dark:border-red-900/60">
          <h2 className="flex items-center gap-2 font-bold text-red-700 dark:text-red-300">
            <TriangleAlert className="size-5" /> Վտանգավոր գոտի
          </h2>
          <p className="text-sm text-slate-500">Ջնջում է ամբողջ համալսարանի բոլոր դասերը։ Ֆակուլտետի դասացուցակը մաքրելու համար օգտվեք «Ֆակուլտետներ» բաժնից։</p>
          <Button variant="danger" className="self-start" onClick={clearAll}>
            Ջնջել բոլոր դասերը
          </Button>
        </Card>
      </div>
    </>
  )
}
