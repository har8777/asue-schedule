export const USER_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  /**
   * Ակադեմիական կազմի սպասարկման բաժինը։ Տեսնում է ամբողջ համալսարանը, բայց
   * փոփոխություն անում է միայն այն բաժիններում, որոնք գլխավոր ադմինը բացել է
   * նրա համար։ Թույլտվությունը ցանկացած պահի կարելի է փակել։
   */
  ACADEMIC_STAFF: 'ACADEMIC_STAFF',
  /**
   * Պրոռեկտորը։ Տեսնում է ամբողջ համալսարանը, բայց միակ գործողությունը
   * քննագրաֆիկի հաստատումն է՝ բաժնի պետի հաստատումից հետո։
   */
  PRORECTOR: 'PRORECTOR',
  ADMIN: 'ADMIN',
} as const

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES]

export const ADMIN_ROLES: UserRole[] = [
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.ACADEMIC_STAFF,
  USER_ROLES.PRORECTOR,
  USER_ROLES.ADMIN,
]

/** Համալսարանական մակարդակի դերերը՝ տեսնում են բոլոր ֆակուլտետները և սևագրերը։ */
export const FULL_SCOPE_ROLES: UserRole[] = [USER_ROLES.SUPER_ADMIN, USER_ROLES.ACADEMIC_STAFF, USER_ROLES.PRORECTOR]

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Գլխավոր ադմինիստրատոր',
  ACADEMIC_STAFF: 'Ակադեմիական կազմի սպասարկման բաժին',
  PRORECTOR: 'Պրոռեկտոր',
  ADMIN: 'Ֆակուլտետի ադմինիստրատոր',
}

/** Առանձին թույլտվություններ։ Տե՛ս server/src/modules/auth/auth.constants.ts։ */
export const PERMISSIONS = {
  PUBLISH: 'PUBLISH',
  CONFIRM_PLAN: 'CONFIRM_PLAN',
  EDIT_PLAN: 'EDIT_PLAN',
  EDIT_SCHEDULES: 'EDIT_SCHEDULES',
  REVIEW_EXAMS: 'REVIEW_EXAMS',
  MANAGE_FACULTIES: 'MANAGE_FACULTIES',
  MANAGE_CATALOG: 'MANAGE_CATALOG',
  GRANT_ROOMS: 'GRANT_ROOMS',
  MANAGE_USERS: 'MANAGE_USERS',
  MANAGE_SETTINGS: 'MANAGE_SETTINGS',
  MANAGE_BACKUP: 'MANAGE_BACKUP',
  CLEAR_LESSONS: 'CLEAR_LESSONS',
  EDIT_SLOT_LABELS: 'EDIT_SLOT_LABELS',
  ADD_ROOMS: 'ADD_ROOMS',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

export const PERMISSION_VALUES: Permission[] = Object.values(PERMISSIONS)

/** Թույլտվությունները, որոնք գլխավոր ադմինը կարող է տալ ֆակուլտետի ադմինին (միայն իր ֆակուլտետում)։ */
export const FACULTY_ADMIN_PERMISSIONS: Permission[] = [PERMISSIONS.EDIT_SLOT_LABELS, PERMISSIONS.ADD_ROOMS]

/** Ինչ է գրված նշատուփի կողքին՝ օգտատիրոջ ձևում։ */
export const PERMISSION_LABELS: Record<Permission, string> = {
  PUBLISH: 'Հրապարակել և թաքցնել',
  CONFIRM_PLAN: 'Ուսումնական պլանը հաստատել',
  EDIT_PLAN: 'Ուսումնական պլանը խմբագրել',
  EDIT_SCHEDULES: 'Բոլոր ֆակուլտետների դասացուցակը խմբագրել',
  REVIEW_EXAMS: 'Քննագրաֆիկը հաստատել (բաժնի պետ)',
  MANAGE_FACULTIES: 'Ֆակուլտետներ և բաժիններ',
  MANAGE_CATALOG: 'Տեղեկատու և ներմուծում',
  GRANT_ROOMS: 'Լսարանների տրամադրում',
  MANAGE_USERS: 'Օգտատերեր և գաղտնաբառեր',
  MANAGE_SETTINGS: 'Կարգավորումներ',
  MANAGE_BACKUP: 'Պահուստավորում',
  CLEAR_LESSONS: 'Դասերի զանգվածային ջնջում',
  EDIT_SLOT_LABELS: 'Դասաժամերի ժամերի փոփոխում',
  ADD_ROOMS: 'Լսարանի ավելացում',
}

/** Կարճ բացատրություն՝ ի՞նչ է բացում այդ նշատուփը։ */
export const PERMISSION_HINTS: Record<Permission, string> = {
  PUBLISH: 'Ֆակուլտետ, բաժին կամ կուրս հրապարակել և հետ բերել սևագրի',
  CONFIRM_PLAN: 'Պլանի վերջնական հաստատումը և չեղարկումը',
  EDIT_PLAN: 'Առարկաներ և ժամաքանակ՝ առանց հաստատելու',
  EDIT_SCHEDULES: 'Դասեր և քննություններ՝ ցանկացած ֆակուլտետում',
  REVIEW_EXAMS: 'Փոխդեկանի հաստատումից հետո ստուգել, ուղղել, հաստատել կամ վերադարձնել քննագրաֆիկը',
  MANAGE_FACULTIES: 'Ստեղծել, խմբագրել և ջնջել',
  MANAGE_CATALOG: 'Դասախոս, առարկա, լսարան՝ ներմուծում բոլոր ֆակուլտետներում',
  GRANT_ROOMS: 'Մի ֆակուլտետի լսարանը տալ մյուսին և հետ վերցնել',
  MANAGE_USERS: 'Գաղտնաբառի վերականգնում, ակտիվացում։ Դեր և թույլտվություն տալ՝ ոչ',
  MANAGE_SETTINGS: 'Համալսարանի ընդհանուր կարգավորումները',
  MANAGE_BACKUP: 'Պահուստ ներբեռնել և վերականգնել',
  CLEAR_LESSONS: 'Ֆակուլտետի կամ ամբողջ համալսարանի դասերը ջնջել',
  EDIT_SLOT_LABELS: 'Դասացուցակի «Ժամ» վանդակը փոխել, օր.՝ «1-2»-ի տեղը «16:00–17:20»',
  ADD_ROOMS: 'Դասը լրացնելիս ցուցակում չեղած լսարանն ավելացնել մեկ սեղմումով։ Ջնջել՝ ոչ',
}

export const AUTH_CONSTANTS = {
  MIN_PASSWORD_LENGTH: 8,
} as const
