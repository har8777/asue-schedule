import { httpClient } from '../common/http/http-client'

export interface RestoreResult {
  mode: 'full' | 'legacy'
  faculties: number
  cohorts: number
  lessons: number
  /** v2 պահուստում՝ վերականգնված բաժինների, պլանների և քննությունների քանակը։ */
  divisions?: number
  plans?: number
  exams?: number
}

/** Կայքի ամբողջական պատճենի ֆայլի նշանը (տե՛ս սերվերի `database-copy.service.ts`)։ */
export const DATABASE_COPY_FORMAT = 'asue-schedule-database'
/** Ամբողջական պատճենի ֆայլի ընդլայնումը. առանձին է, որ չշփոթվի սովորական `.json` պահուստի հետ։ */
export const DATABASE_COPY_EXTENSION = 'asuedb'

/** Ֆայլի բովանդակությունը կայքի ամբողջական պատճե՞ն է։ */
export const isDatabaseCopy = (data: unknown): boolean =>
  typeof data === 'object' && data !== null && (data as { format?: unknown }).format === DATABASE_COPY_FORMAT

export interface DatabaseRestoreResult {
  faculties: number
  cohorts: number
  lessons: number
  exams: number
  users: number
}

export const backupRequests = {
  download: async (): Promise<Blob> => (await httpClient.get<Blob>('/backup', { responseType: 'blob' })).data,

  restore: async (data: unknown): Promise<RestoreResult> => (await httpClient.post<RestoreResult>('/backup/restore', data)).data,

  /** Կայքի ամբողջական պատճենը՝ ամբողջ բազան մեկ ֆայլով (նաև օգտատերերը և պատմությունները)։ */
  downloadDatabase: async (): Promise<Blob> => (await httpClient.get<Blob>('/backup/database', { responseType: 'blob' })).data,

  restoreDatabase: async (data: unknown): Promise<DatabaseRestoreResult> =>
    (await httpClient.post<DatabaseRestoreResult>('/backup/database/restore', data)).data,
}
