export const USER_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  /**
   * Ակադեմիական կազմի սպասարկման բաժինը։ Տեսնում է ամբողջ համալսարանը, բայց
   * փոփոխություն անում է միայն այն բաժիններում, որոնք գլխավոր ադմինը բացել է
   * նրա համար։ Թույլտվությունը ցանկացած պահի կարելի է փակել։
   */
  ACADEMIC_STAFF: 'ACADEMIC_STAFF',
  ADMIN: 'ADMIN',
} as const

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES]

export const ADMIN_ROLES: UserRole[] = [USER_ROLES.SUPER_ADMIN, USER_ROLES.ACADEMIC_STAFF, USER_ROLES.ADMIN]

/** Համալսարանական մակարդակի դերերը՝ տեսնում են բոլոր ֆակուլտետները և սևագրերը։ */
export const FULL_SCOPE_ROLES: UserRole[] = [USER_ROLES.SUPER_ADMIN, USER_ROLES.ACADEMIC_STAFF]

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Գլխավոր ադմինիստրատոր',
  ACADEMIC_STAFF: 'Ակադեմիական կազմի սպասարկման բաժին',
  ADMIN: 'Ֆակուլտետի ադմինիստրատոր',
}

/** Առանձին թույլտվություններ։ Տե՛ս server/src/modules/auth/auth.constants.ts։ */
export const PERMISSIONS = {
  PUBLISH: 'PUBLISH',
  CONFIRM_PLAN: 'CONFIRM_PLAN',
  EDIT_PLAN: 'EDIT_PLAN',
  EDIT_SCHEDULES: 'EDIT_SCHEDULES',
  MANAGE_FACULTIES: 'MANAGE_FACULTIES',
  MANAGE_CATALOG: 'MANAGE_CATALOG',
  GRANT_ROOMS: 'GRANT_ROOMS',
  MANAGE_USERS: 'MANAGE_USERS',
  MANAGE_SETTINGS: 'MANAGE_SETTINGS',
  MANAGE_BACKUP: 'MANAGE_BACKUP',
  CLEAR_LESSONS: 'CLEAR_LESSONS',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

export const PERMISSION_VALUES: Permission[] = Object.values(PERMISSIONS)

/** Ինչ է գրված նշատուփի կողքին՝ օգտատիրոջ ձևում։ */
export const PERMISSION_LABELS: Record<Permission, string> = {
  PUBLISH: 'Հրապարակել և թաքցնել',
  CONFIRM_PLAN: 'Ուսումնական պլանը հաստատել',
  EDIT_PLAN: 'Ուսումնական պլանը խմբագրել',
  EDIT_SCHEDULES: 'Բոլոր ֆակուլտետների դասացուցակը խմբագրել',
  MANAGE_FACULTIES: 'Ֆակուլտետներ և բաժիններ',
  MANAGE_CATALOG: 'Տեղեկատու և ներմուծում',
  GRANT_ROOMS: 'Լսարանների տրամադրում',
  MANAGE_USERS: 'Օգտատերեր և գաղտնաբառեր',
  MANAGE_SETTINGS: 'Կարգավորումներ',
  MANAGE_BACKUP: 'Պահուստավորում',
  CLEAR_LESSONS: 'Դասերի զանգվածային ջնջում',
}

/** Կարճ բացատրություն՝ ի՞նչ է բացում այդ նշատուփը։ */
export const PERMISSION_HINTS: Record<Permission, string> = {
  PUBLISH: 'Ֆակուլտետ, բաժին կամ կուրս հրապարակել և հետ բերել սևագրի',
  CONFIRM_PLAN: 'Պլանի վերջնական հաստատումը և չեղարկումը',
  EDIT_PLAN: 'Առարկաներ և ժամաքանակ՝ առանց հաստատելու',
  EDIT_SCHEDULES: 'Դասեր և քննություններ՝ ցանկացած ֆակուլտետում',
  MANAGE_FACULTIES: 'Ստեղծել, խմբագրել և ջնջել',
  MANAGE_CATALOG: 'Դասախոս, առարկա, լսարան՝ ներմուծում բոլոր ֆակուլտետներում',
  GRANT_ROOMS: 'Մի ֆակուլտետի լսարանը տալ մյուսին և հետ վերցնել',
  MANAGE_USERS: 'Գաղտնաբառի վերականգնում, ակտիվացում։ Դեր և թույլտվություն տալ՝ ոչ',
  MANAGE_SETTINGS: 'Համալսարանի ընդհանուր կարգավորումները',
  MANAGE_BACKUP: 'Պահուստ ներբեռնել և վերականգնել',
  CLEAR_LESSONS: 'Ֆակուլտետի կամ ամբողջ համալսարանի դասերը ջնջել',
}

export const AUTH_CONSTANTS = {
  MIN_PASSWORD_LENGTH: 8,
} as const
