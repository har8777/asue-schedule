/** Հավելվածի բոլոր ճանապարհները մեկ տեղում (կոդում հարդկոդ ճանապարհներ չլինելու համար)։ */
export const APP_ROUTES = {
  home: '/',
  /** Ուսանողների համար. ֆակուլտետների և կուրսերի ցանկը (առանց մուտքի)։ */
  schedules: '/schedule',
  schedule: (cohortId: string) => `/schedule/${cohortId}`,
  /** Մեկ ֆակուլտետի դասացուցակների էջը՝ իր կուրսերով։ */
  scheduleFaculty: (facultyId: string) => `/schedule/faculty/${facultyId}`,
  /** Քննագրաֆիկը առանձին բաժին է, ոչ թե դասացուցակի ներդիր։ */
  examsList: '/exams',
  /** Մեկ ֆակուլտետի քննագրաֆիկների էջը՝ իր կուրսերով։ */
  examsFaculty: (facultyId: string) => `/exams/faculty/${facultyId}`,
  exams: (cohortId: string) => `/exams/${cohortId}`,
  lecturers: '/lecturers',
  login: '/login',
  forbidden: '/403',
  admin: {
    dashboard: '/admin',
    editor: (cohortId: string) => `/admin/schedule/${cohortId}`,
    exams: '/admin/exams',
    examsFaculty: (facultyId: string) => `/admin/exams/faculty/${facultyId}`,
    examsEditor: (cohortId: string) => `/admin/schedule/${cohortId}/exams`,
    curriculum: '/admin/curriculum',
    conflicts: '/admin/conflicts',
    freeRooms: '/admin/free-rooms',
    changeLog: '/admin/change-log',
    catalog: '/admin/catalog',
    faculties: '/admin/faculties',
    users: '/admin/users',
    backup: '/admin/backup',
    settings: '/admin/settings',
  },
} as const
