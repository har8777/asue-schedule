export const USER_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  /**
   * Ակադեմիական կազմի սպասարկման բաժինը։ Տեսնում է ամբողջ համալսարանը՝ ինչպես
   * գլխավոր ադմինը, բայց **ոչ մի փոփոխություն չի կարող անել**, քանի դեռ գլխավոր
   * ադմինը չի բացել համապատասխան թույլտվությունը։ Թույլտվությունը ցանկացած պահի
   * կարելի է փակել՝ առանց հաշիվը ջնջելու։
   */
  ACADEMIC_STAFF: 'ACADEMIC_STAFF',
  ADMIN: 'ADMIN',
} as const

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES]

export const USER_ROLE_VALUES: UserRole[] = [USER_ROLES.SUPER_ADMIN, USER_ROLES.ACADEMIC_STAFF, USER_ROLES.ADMIN]

/**
 * Առանձին թույլտվություններ։ Գլխավոր ադմինը միշտ ունի բոլորը, ֆակուլտետի
 * ադմինը՝ ոչ մեկը (նա աշխատում է միայն իր ֆակուլտետով)։ Ակադեմիական կազմի
 * բաժնի հաշվին դրանք տրվում են մեկ առ մեկ։
 */
export const PERMISSIONS = {
  /** Ֆակուլտետ, բաժին կամ կուրս հրապարակել և հետ բերել սևագրի։ */
  PUBLISH: 'PUBLISH',
  /** Ուսումնական պլանի վերջնական հաստատում և չեղարկում։ */
  CONFIRM_PLAN: 'CONFIRM_PLAN',
  /** Ուսումնական պլանի խմբագրում՝ առանց հաստատելու։ */
  EDIT_PLAN: 'EDIT_PLAN',
  /** Բոլոր ֆակուլտետների դասացուցակն ու քննագրաֆիկը խմբագրել։ */
  EDIT_SCHEDULES: 'EDIT_SCHEDULES',
  /** Ֆակուլտետներ և բաժիններ ստեղծել, խմբագրել, ջնջել։ */
  MANAGE_FACULTIES: 'MANAGE_FACULTIES',
  /** Տեղեկատուի ներմուծում (դասախոս, առարկա, լսարան)։ */
  MANAGE_CATALOG: 'MANAGE_CATALOG',
  /** Լսարանների տրամադրում ուրիշ ֆակուլտետին և հետ վերցնելը։ */
  GRANT_ROOMS: 'GRANT_ROOMS',
  /** Օգտատերերի ցուցակ, գաղտնաբառի վերականգնում, ակտիվացում։ */
  MANAGE_USERS: 'MANAGE_USERS',
  /** Համալսարանի կարգավորումներ։ */
  MANAGE_SETTINGS: 'MANAGE_SETTINGS',
  /** Պահուստավորում և վերականգնում։ */
  MANAGE_BACKUP: 'MANAGE_BACKUP',
  /** Դասերի զանգվածային ջնջում։ */
  CLEAR_LESSONS: 'CLEAR_LESSONS',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

export const PERMISSION_VALUES: Permission[] = Object.values(PERMISSIONS)

export const AUTH_CONSTANTS = {
  LOGIN_ATTEMPTS_LIMIT: 10,
  LOGIN_WINDOW_MS: 15 * 60 * 1000,
  MIN_PASSWORD_LENGTH: 8,
  SETTINGS_SECRET_KEY: 'jwt_secret',
} as const
