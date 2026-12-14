import { BellOff, CircleCheck, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { useAuth } from '../../auth/auth.context'
import { Button } from '../../common/components/button.component'
import { EmptyState, ErrorState, PageLoader } from '../../common/components/feedback.component'
import { PageHeader } from '../../common/components/page-header.component'
import { useAsyncData } from '../../common/hooks/use-async-data'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { useToast } from '../../common/components/toast.context'
import { localStore, STORAGE_KEYS } from '../../common/storage/local-storage'
import { conflictKey, splitDismissed } from '../conflict-dismissal'
import { ConflictList } from '../../schedule/components/conflict-list.component'
import { reportsRequests } from '../reports.requests'

/** Համալսարանի խաչվող դասերի հաշվետվություն (նույն դասախոսը/լսարանը նույն ժամին)։ */
export const ConflictsPage = () => {
  useDocumentTitle('Խաչվող դասեր')
  const { user, hasFullScope } = useAuth()
  // Ֆակուլտետի ադմինը տեսնում է միայն իր ֆակուլտետի բախումները, գլխավոր ադմինը՝ ամբողջ համալսարանը
  const facultyId = hasFullScope ? undefined : (user?.facultyId ?? undefined)
  const canLoad = hasFullScope || Boolean(user?.facultyId)
  const { data, error, isLoading, reload } = useAsyncData(
    () => (canLoad ? reportsRequests.conflicts(facultyId) : Promise.resolve([])),
    [facultyId, canLoad],
  )
  const toast = useToast()

  // «Մաքրել ցուցակը»՝ ծանուցումները թաքցվում են միայն այս օգտատիրոջ համար, դասերը չեն փոխվում
  const storageKey = `${STORAGE_KEYS.CONFLICTS_DISMISSED_PREFIX}${user?.id ?? ''}`
  const [dismissedKeys, setDismissedKeys] = useState<string[]>(() => localStore.get<string[]>(storageKey, []))
  const { visible, hiddenCount, activeDismissedKeys } = useMemo(
    () => splitDismissed(data ?? [], dismissedKeys),
    [data, dismissedKeys],
  )
  // Արդեն ուղղված բախումների բանալիները դուրս են գալիս, որ պահվածը անվերջ չաճի
  useEffect(() => {
    if (!data || activeDismissedKeys.length === dismissedKeys.length) return
    setDismissedKeys(activeDismissedKeys)
    localStore.set(storageKey, activeDismissedKeys)
  }, [data, activeDismissedKeys, dismissedKeys.length, storageKey])

  const saveDismissed = (keys: string[]) => {
    setDismissedKeys(keys)
    localStore.set(storageKey, keys)
  }
  const clearList = () => {
    saveDismissed([...activeDismissedKeys, ...visible.map(conflictKey)])
    toast.success('Ցուցակը մաքրվեց։ Կերևան միայն նոր բախումները։')
  }

  return (
    <>
      <PageHeader
        title="Խաչվող դասեր"
        description="Դեպքեր, երբ նույն դասախոսը կամ լսարանը նույն ժամին նշանակված է մի քանի տեղում"
        actions={
          <>
            {visible.length > 0 && (
              <Button variant="secondary" size="sm" icon={<BellOff className="size-4" />} onClick={clearList}>
                Մաքրել ցուցակը
              </Button>
            )}
            <Button variant="secondary" size="sm" icon={<RefreshCw className="size-4" />} onClick={reload} isLoading={isLoading}>
              Թարմացնել
            </Button>
          </>
        }
      />

      {isLoading && !data && <PageLoader />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {data && visible.length === 0 && (
        <EmptyState
          icon={<CircleCheck className="size-10 text-emerald-500" />}
          title={hiddenCount > 0 ? 'Նոր բախումներ չկան' : 'Խաչվող դասեր չկան'}
          description={hiddenCount > 0 ? 'Նախկինում մաքրված բախումները թաքցված են։' : 'Հիանալի է, բախումներ չեն հայտնաբերվել։'}
        />
      )}
      {hiddenCount > 0 && (
        <p className="mb-3 text-xs text-slate-500">
          Թաքցված է {hiddenCount} նախկինում մաքրված բախում (դասերը չեն փոխվել)։{' '}
          <button type="button" onClick={() => saveDismissed([])} className="cursor-pointer font-semibold text-brand-600 hover:underline">
            Ցույց տալ բոլորը
          </button>
        </p>
      )}
      {visible.length > 0 && (
        <>
          <p className="mb-3 text-sm font-bold text-amber-700 dark:text-amber-300">Հայտնաբերվել է {visible.length} բախում</p>
          <ConflictList conflicts={visible} showTime />
          <p className="mt-4 text-xs text-slate-500">
            Ուղղելու համար բացեք համապատասխան կուրսը{' '}
            <Link to={APP_ROUTES.admin.dashboard} className="font-semibold text-brand-600 hover:underline">
              «Դասացուցակ» էջից
            </Link>
            ։
          </p>
        </>
      )}
    </>
  )
}
