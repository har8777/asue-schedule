import { CalendarDays, Pencil } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { useAuth } from '../../auth/auth.context'
import { ButtonLink } from '../../common/components/button.component'
import { EmptyState, ErrorState, PageLoader } from '../../common/components/feedback.component'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { localStore, STORAGE_KEYS } from '../../common/storage/local-storage'
import { useFaculty } from '../../faculties/hooks/use-faculties'
import { ScheduleBoard, type ScheduleView } from '../components/schedule-board.component'
import { ScheduleExportMenu } from '../components/schedule-export-menu.component'
import { ScheduleHeader } from '../components/schedule-header.component'
import { ScheduleSectionTabs } from '../components/schedule-section-tabs.component'
import { useCohortSchedule } from '../hooks/use-cohort-schedule'

/** Հանրային դասացուցակ՝ ուսանողների համար (առանց մուտքի)։ */
export const ScheduleViewPage = () => {
  const { cohortId } = useParams<{ cohortId: string }>()
  const { canEditFaculty } = useAuth()
  const { schedule, lessonMap, error, isLoading, reload } = useCohortSchedule(cohortId)
  const { data: faculty } = useFaculty(schedule?.faculty.id)
  // Էկրանին ընթացիկ տեսքը. «Օրերով»-ում PDF-ը չի համապատասխանի տեսածին
  const [activeView, setActiveView] = useState<ScheduleView | null>(null)

  useDocumentTitle(schedule ? `${schedule.cohort.name} — ${schedule.faculty.shortName}` : null)

  useEffect(() => {
    if (cohortId && schedule) localStore.set(STORAGE_KEYS.LAST_COHORT, { cohortId, label: `${schedule.faculty.shortName} • ${schedule.cohort.name}` })
  }, [cohortId, schedule])

  if (isLoading && !schedule) return <PageLoader />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!schedule) return null

  return (
    <>
      <ScheduleSectionTabs scheduleTo={APP_ROUTES.schedule(schedule.cohort.id)} examsTo={APP_ROUTES.exams(schedule.cohort.id)} />
      <ScheduleHeader
        facultyName={schedule.faculty.name}
        cohortName={schedule.cohort.name}
        cohorts={faculty?.cohorts ?? []}
        buildLink={APP_ROUTES.schedule}
        actions={
          <>
            {canEditFaculty(schedule.faculty.id) && (
              <ButtonLink to={APP_ROUTES.admin.editor(schedule.cohort.id)} icon={<Pencil className="size-4" />}>
                Խմբագրել
              </ButtonLink>
            )}
            {schedule.lessons.length > 0 && (
              <ScheduleExportMenu schedule={schedule} pdfDisabled={activeView === 'days'} />
            )}
          </>
        }
      />
      {schedule.lessons.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-10" />}
          title="Դասացուցակը դեռ լրացված չէ"
          description="Այս կուրսի համար դասեր դեռ չեն ավելացվել։ Փորձեք ավելի ուշ։"
        />
      ) : (
        <ScheduleBoard
          cohort={schedule.cohort}
          facultyName={schedule.faculty.name}
          facultyShortName={schedule.faculty.shortName}
          deanName={schedule.faculty.dean}
          deanSignature={schedule.faculty.deanSignature}
          lessons={lessonMap}
          defaultView="official"
          mobileDefaultView="days"
          onViewChange={setActiveView}
          title={`${schedule.faculty.name} — ${schedule.cohort.name}`}
        />
      )}
    </>
  )
}
