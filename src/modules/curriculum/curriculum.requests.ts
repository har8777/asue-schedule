import { httpClient } from '../common/http/http-client'
import type { PlanSemester } from './curriculum.constants'
import type { FacultyPlanStatus } from './curriculum.types'
import type {
  CohortPlanView,
  PlanExamImpact,
  PlanContent,
  PlanImportMode,
  PlanImportResult,
  PlanImportRow,
  PublishPlanResult,
} from './curriculum.types'

export const curriculumRequests = {
  get: async (cohortId: string): Promise<CohortPlanView> =>
    (await httpClient.get<CohortPlanView>(`/cohorts/${cohortId}/plan`)).data,

  updateDraft: async (cohortId: string, payload: Partial<PlanContent>): Promise<CohortPlanView> =>
    (await httpClient.patch<CohortPlanView>(`/cohorts/${cohortId}/plan`, payload)).data,

  setSubject: async (
    cohortId: string,
    payload: { subject: string; hours: number; semester: PlanSemester },
  ): Promise<CohortPlanView> =>
    (await httpClient.post<CohortPlanView>(`/cohorts/${cohortId}/plan/subjects`, payload)).data,

  /**
   * Նոր առարկա՝ ավելացման ձևից։ Ընտրովի խմբում արդեն եղած անունը ստանում է
   * համար՝ «… (1-ին հոսք)», «… (2-րդ հոսք)»։
   */
  addSubject: async (
    cohortId: string,
    payload: { subject: string; hours: number; semester: PlanSemester },
  ): Promise<CohortPlanView> =>
    (await httpClient.post<CohortPlanView>(`/cohorts/${cohortId}/plan/subjects/add`, payload)).data,

  /** Ընտրովի առարկայի անվան փոփոխություն. փոխվում է նաև դրված դասերում։ */
  renameSubject: async (cohortId: string, subject: string, semester: PlanSemester, name: string): Promise<CohortPlanView> =>
    (await httpClient.post<CohortPlanView>(`/cohorts/${cohortId}/plan/subjects/rename`, { subject, semester, name })).data,

  removeSubject: async (cohortId: string, subject: string, semester: PlanSemester): Promise<CohortPlanView> =>
    (await httpClient.post<CohortPlanView>(`/cohorts/${cohortId}/plan/subjects/delete`, { subject, semester })).data,

  /** Հաստատումից առաջ. պլանից հանված առարկաների տողերը քննագրաֆիկում։ */
  publishPreview: async (cohortId: string): Promise<PlanExamImpact> =>
    (await httpClient.get<PlanExamImpact>(`/cohorts/${cohortId}/plan/publish-preview`)).data,

  /** `removedExams` — ի՞նչ անել պլանից հանված առարկաների տողերի հետ քննագրաֆիկում։ */
  publish: async (cohortId: string, removedExams: 'delete' | 'keep' = 'keep'): Promise<PublishPlanResult> =>
    (await httpClient.post<PublishPlanResult>(`/cohorts/${cohortId}/plan/publish`, { removedExams })).data,

  discard: async (cohortId: string): Promise<CohortPlanView> =>
    (await httpClient.post<CohortPlanView>(`/cohorts/${cohortId}/plan/discard`)).data,

  /** Excel-ից ներմուծում՝ տողերը գրվում են սևագրում, մինչև «Հաստատել» չեն երևում։ */
  import: async (rows: PlanImportRow[], mode: PlanImportMode): Promise<PlanImportResult> =>
    (
      await httpClient.post<PlanImportResult>('/curriculum/import', {
        mode,
        rows: rows.map(({ line: _line, ...row }) => row),
      })
    ).data,

  /** Բոլոր կուրսերի պլանների վիճակը՝ հաստատված / չհաստատված։ */
  status: async (): Promise<FacultyPlanStatus[]> =>
    (await httpClient.get<FacultyPlanStatus[]>('/curriculum/status')).data,
}
