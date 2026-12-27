export const USER_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  /**
   * Ակադեմիական կազմի սպասարկման բաժինը։ Տեսնում է ամբողջ համալսարանը՝ ինչպես
   * գլխավոր ադմինը, բայց **ոչ մի փոփոխություն չի կարող անել**, քանի դեռ գլխավոր
   * ադմինը չի բացել համապատասխան թույլտվությունը։ Թույլտվությունը ցանկացած պահի
   * կարելի է փակել՝ առանց հաշիվը ջնջելու։
   */
  ACADEMIC_STAFF: 'ACADEMIC_STAFF',
  /**
   * Պրոռեկտորը։ Տեսնում է ամբողջ համալսարանը, ինչպես ակադեմիական կազմի բաժինը,
   * բայց միակ գործողությունը քննագրաֆիկի հաստատումն է (կամ վերադարձնելը)՝
   * բաժնի պետի հաստատումից հետո։ Թույլտվությունների ցանկ չունի։
   */
  PRORECTOR: 'PRORECTOR',
  ADMIN: 'ADMIN',
} as const

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES]

export const USER_ROLE_VALUES: UserRole[] = [
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.ACADEMIC_STAFF,
  USER_ROLES.PRORECTOR,
  USER_ROLES.ADMIN,
]

/**
 * Առանձին թույլտվություններ։ Գլխավոր ադմինը միշտ ունի բոլորը, ֆակուլտետի
 * ադմինը՝ միայն `FACULTY_ADMIN_PERMISSIONS`-ից տրվածները։ Ակադեմիական կազմի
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
  /**
   * Քննագրաֆիկի ստուգում և հաստատում՝ ակադեմիական կազմի սպասարկման բաժնի պետի
   * քայլը (փոխդեկանից հետո, պրոռեկտորից առաջ)։ Տալիս է նաև փոխդեկանին
   * խմբագրման թույլտվություն վերադարձնելու իրավունքը։
   */
  REVIEW_EXAMS: 'REVIEW_EXAMS',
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
  /**
   * Դասացուցակի «Ժամ» վանդակի գրվածքը փոխել (օր.՝ «1-2»-ի տեղը «16:00–17:20»)։
   * Կարող է տրվել նաև ֆակուլտետի ադմինին՝ միայն իր ֆակուլտետի կուրսերի համար
   * (օր.՝ երեկոյան մագիստրատուրայի ադմինին)։
   */
  EDIT_SLOT_LABELS: 'EDIT_SLOT_LABELS',
  /**
   * Դասը լրացնելիս նոր լսարան ավելացնել ֆակուլտետի ցուցակում (միայն ավելացնել,
   * ջնջել՝ ոչ)։ Կարող է տրվել նաև ֆակուլտետի ադմինին՝ միայն իր ֆակուլտետի համար։
   */
  ADD_ROOMS: 'ADD_ROOMS',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

export const PERMISSION_VALUES: Permission[] = Object.values(PERMISSIONS)

/** Թույլտվությունները, որոնք գլխավոր ադմինը կարող է տալ ֆակուլտետի ադմինին (միայն իր ֆակուլտետում)։ */
export const FACULTY_ADMIN_PERMISSIONS: Permission[] = [PERMISSIONS.EDIT_SLOT_LABELS, PERMISSIONS.ADD_ROOMS]

export const AUTH_CONSTANTS = {
  LOGIN_ATTEMPTS_LIMIT: 10,
  LOGIN_WINDOW_MS: 15 * 60 * 1000,
  /**
   * Մեկ IP-ից անհաջող մուտքերի սահմանը՝ անկախ մուտքանունից։ Առանց դրա մեկ
   * հասցեից կարելի էր փորձել անվերջ տարբեր մուտքանուններ (և ծանրաբեռնել
   * սերվերը գաղտնաբառի հեշավորմամբ)։
   */
  LOGIN_IP_FAILURES_LIMIT: 50,
  MIN_PASSWORD_LENGTH: 8,
  SETTINGS_SECRET_KEY: 'jwt_secret',
} as const
