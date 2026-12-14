import { CalendarDays } from 'lucide-react'
import { APP_ROUTES } from '../../../app/app.routes'
import { PageHeader } from '../../common/components/page-header.component'
import { ErrorState, PageLoader } from '../../common/components/feedback.component'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { CohortLinkGrid } from '../components/cohort-link-grid.component'
import { useFaculties } from '../hooks/use-faculties'

/**
 * «Դասացուցակներ» բաժինը. ուսանողներն ու դասախոսները առանց մուտքի ընտրում են
 * ֆակուլտետը և կուրսը՝ շաբաթվա դասացուցակը դիտելու համար։
 */
export const FacultiesPage = () => {
  useDocumentTitle('Դասացուցակներ')
  const { data: faculties, error, isLoading, reload } = useFaculties()

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <CalendarDays className="size-6 text-brand-600" />
            Դասացուցակներ
          </span>
        }
        description="Ընտրեք ֆակուլտետը և կուրսը՝ դասացուցակը դիտելու համար։ Մուտք պետք չէ։"
      />

      {isLoading && !faculties && <PageLoader />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {faculties && (
        <CohortLinkGrid faculties={faculties} buildLink={APP_ROUTES.schedule} buildFacultyLink={APP_ROUTES.scheduleFaculty} />
      )}
    </>
  )
}
