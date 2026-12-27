import { httpClient } from '../common/http/http-client'
import type {
  CatalogImportItemRow,
  CatalogImportOutcome,
  CatalogImportRow,
  CatalogType,
  FacultyCatalog,
} from './catalog.types'

export const catalogRequests = {
  getForFaculty: async (facultyId: string): Promise<FacultyCatalog> =>
    (await httpClient.get<FacultyCatalog>(`/faculties/${facultyId}/catalog`)).data,

  getAllLecturers: async (): Promise<string[]> => (await httpClient.get<string[]>('/catalog/lecturers')).data,

  add: async (facultyId: string, payload: { type: CatalogType; name: string; floor?: string }): Promise<FacultyCatalog> =>
    (await httpClient.post<FacultyCatalog>(`/faculties/${facultyId}/catalog`, payload)).data,

  /** Լսարանի նշանը՝ օգտագործվո՞ւմ է դասերի համար։ */
  setRoomActive: async (itemId: string, isActive: boolean): Promise<FacultyCatalog> =>
    (await httpClient.patch<FacultyCatalog>(`/catalog/${itemId}`, { isActive })).data,

  /** «Նշել բոլորը»՝ ուղարկված լսարանների նշանը միանգամից։ */
  setRoomsActive: async (facultyId: string, itemIds: string[], isActive: boolean): Promise<FacultyCatalog> =>
    (await httpClient.post<FacultyCatalog>('/catalog/rooms/active', { itemIds, isActive, facultyId })).data,

  remove: async (itemId: string): Promise<void> => {
    await httpClient.delete(`/catalog/${itemId}`)
  },

  /**
   * Խմբային ջնջում՝ ջնջվում են միայն բացահայտ նշված id-ները։ `facultyId`-ն այն
   * ֆակուլտետն է, որը բաց է էջում — պատասխանում վերադարձվում է հենց իր տեղեկատուն
   * (դասախոսների ընդհանուր ցանկում տարրերը կարող են ուրիշ ֆակուլտետից լինել)։
   */
  removeMany: async (
    itemIds: string[],
    facultyId?: string,
  ): Promise<{ removed: number; catalog: FacultyCatalog }> =>
    (await httpClient.post<{ removed: number; catalog: FacultyCatalog }>('/catalog/delete', { itemIds, facultyId }))
      .data,

  import: async (rows: CatalogImportRow[]): Promise<{ added: number; skipped: number }> =>
    (await httpClient.post<{ added: number; skipped: number }>('/catalog/import', { rows })).data,

  /** Լսարանը տրամադրում է ուրիշ ֆակուլտետին (միայն գլխավոր ադմին)։ */
  grantRoom: async (roomItemId: string, toFacultyId: string): Promise<FacultyCatalog> =>
    (await httpClient.post<FacultyCatalog>('/catalog/room-grants', { roomItemId, toFacultyId })).data,

  /** Հետ է վերցնում տրամադրումը։ */
  revokeRoom: async (roomItemId: string, toFacultyId: string): Promise<FacultyCatalog> =>
    (await httpClient.post<FacultyCatalog>('/catalog/room-grants/delete', { roomItemId, toFacultyId })).data,

  /** Ֆակուլտետի տեղեկատուի խմբային ներմուծում (ֆակուլտետի ադմին կամ գլխավոր ադմին)։ */
  importForFaculty: async (
    facultyId: string,
    payload: {
      type: CatalogType
      rows: CatalogImportItemRow[]
      /** `replace`՝ հինը ջնջվում է, նորը գրվում։ Նախնականը՝ `merge`։ */
      mode?: 'merge' | 'replace'
      /** `all`՝ կիրառվում է բոլոր ֆակուլտետներում (միայն գլխավոր ադմին)։ */
      scope?: 'faculty' | 'all'
    },
  ): Promise<CatalogImportOutcome> =>
    (await httpClient.post<CatalogImportOutcome>(`/faculties/${facultyId}/catalog/import`, payload)).data,
}
