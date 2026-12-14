import { APP_ROUTES } from '../../../app/app.routes.ts'

/**
 * Հեռախոսի ներքևի տողի կետերը (MobileTabBar)։ Տողում 4 կետ է և «Ավելին»-ը, որը
 * բացում է լրիվ մենյուն։ Ընտրվում են այս հերթականությամբ՝ միայն այն կետերից,
 * որոնք օգտատերը տեսնում է մենյուում (դերի և թույլտվության ստուգումը
 * ADMIN_NAVIGATION-ինն է)։ Այդպես գլխավոր ադմինի մոտ վերջին երկուսը
 * «Ֆակուլտետներ» և «Կարգավորումներ» են, իսկ ֆակուլտետի ադմինի մոտ՝
 * «Ազատ լսարաններ» և «Խաչվող դասեր»։
 */
export const MOBILE_TAB_ORDER: readonly string[] = [
  APP_ROUTES.admin.dashboard,
  APP_ROUTES.admin.exams,
  APP_ROUTES.admin.faculties,
  APP_ROUTES.admin.settings,
  APP_ROUTES.admin.freeRooms,
  APP_ROUTES.admin.conflicts,
]

export const MOBILE_TAB_COUNT = 4

/**
 * Տողում տեղը քիչ է (360–430 px էկրանին ~75 px կետին), ուստի երկար անունները
 * կարճ են։ Մենյուում անունները նույնն են մնում (ADMIN_NAVIGATION)։
 * «Բախումներ»՝ ինչպես «Խաչվող դասեր» էջում («Հայտնաբերվել է N բախում»)։
 */
export const MOBILE_TAB_LABELS: Readonly<Record<string, string>> = {
  [APP_ROUTES.admin.dashboard]: 'Դասացուցակ',
  [APP_ROUTES.admin.exams]: 'Քննագրաֆիկ',
  [APP_ROUTES.admin.faculties]: 'Ֆակուլտետ',
  [APP_ROUTES.admin.settings]: 'Կարգավորում',
  [APP_ROUTES.admin.freeRooms]: 'Լսարաններ',
  [APP_ROUTES.admin.conflicts]: 'Բախումներ',
}

/** Տեսանելի մենյուի կետերից (`to`) վերադարձնում է ներքևի տողի կետերը։ */
export const pickMobileTabs = (visible: readonly string[]): string[] =>
  MOBILE_TAB_ORDER.filter((to) => visible.includes(to)).slice(0, MOBILE_TAB_COUNT)

/** Կուրսի դասացուցակի և քննագրաֆիկի խմբագրիչները կիսում են /admin/schedule/:id հասցեն։ */
const EDITOR_PREFIX = '/admin/schedule/'
const isExamEditor = (pathname: string): boolean => pathname.startsWith(EDITOR_PREFIX) && pathname.endsWith('/exams')

/** Ընդգծվա՞ծ է կետը տվյալ էջում։ */
export const isMobileTabActive = (to: string, pathname: string): boolean => {
  if (to === APP_ROUTES.admin.dashboard) {
    return pathname === to || (pathname.startsWith(EDITOR_PREFIX) && !isExamEditor(pathname))
  }
  if (to === APP_ROUTES.admin.exams) {
    return pathname.startsWith(to) || isExamEditor(pathname)
  }
  return pathname === to || pathname.startsWith(`${to}/`)
}
