/**
 * Կայքի ավտոմատ թարմացում՝ առանց պատկերակը ջնջել-ավելացնելու և առանց
 * հավելվածը երկու անգամ բացելու։
 *
 * Service worker-ը (vite-plugin-pwa, `registerType: 'autoUpdate'`) նոր
 * տարբերակը ներբեռնում է ֆոնում և անմիջապես սկսում սպասարկել էջը, բայց արդեն
 * բացված էջը մնում է հին կոդով, մինչև վերաբեռնվի։ Այս մոդուլը որոշում է՝
 * **երբ** վերաբեռնել, որ օգտատերը նորը տեսնի, բայց կիսատ լրացրած ձևը չկորցնի.
 *
 * - օգտատերը դեռ ոչնչի չի դիպել → վերաբեռնում ենք միանգամից,
 * - արդեն աշխատում է → սպասում ենք, մինչև անցնի հաջորդ էջին (`onNavigate`),
 * - հավելվածը նորից էկրան բերելիս ստուգում ենք՝ նոր տարբերակ կա՞, որովհետև
 *   հեռախոսը հավելվածը օրերով պահում է հիշողության մեջ։
 *
 * Բրաուզերի հետ կապը տրվում է դրսից (`AppUpdateEnvironment`), որ տրամաբանությունը
 * ստուգվի առանց բրաուզերի (`server/tests/app-update.test.ts`)։
 */

/** Նոր տարբերակի ստուգումների միջև նվազագույն ընդմիջումը։ */
export const UPDATE_CHECK_INTERVAL_MS = 60_000

export interface AppUpdateServiceWorker {
  /** Էջն արդեն սպասարկվո՞ւմ է service worker-ով (այսինքն՝ սա առաջին տեղադրումը չէ)։ */
  hasController: () => boolean
  /** Կանչվում է, երբ էջը սկսում է սպասարկել ուրիշ (նոր) service worker։ */
  onControllerChange: (listener: () => void) => void
  /** Հարցնում է սերվերին՝ նոր տարբերակ կա՞։ */
  checkForUpdate: () => Promise<unknown>
}

export interface AppUpdateEnvironment {
  /** `null`, եթե բրաուզերը service worker չունի։ */
  serviceWorker: AppUpdateServiceWorker | null
  /** Կանչվում է, երբ օգտատերը սեղմում կամ տպում է։ */
  onUserInput: (listener: () => void) => void
  /** Կանչվում է, երբ հավելվածը նորից հայտնվում է էկրանին։ */
  onVisible: (listener: () => void) => void
  reload: () => void
  now: () => number
}

export interface AppUpdater {
  /** Կանչել ամեն անգամ, երբ օգտատերն անցնում է կայքի ուրիշ էջ։ */
  onNavigate: () => void
}

export const startAppUpdater = (environment: AppUpdateEnvironment): AppUpdater => {
  const { serviceWorker } = environment
  if (!serviceWorker) return { onNavigate: () => undefined }

  // Առաջին տեղադրման ժամանակ էլ է service worker-ը «փոխվում» (չկար → կա).
  // դա թարմացում չէ, և էջը վերաբեռնելու կարիք չկա։
  let controlled = serviceWorker.hasController()
  let updateReady = false
  let userIsWorking = false
  let reloading = false
  let lastCheckAt: number | null = null

  const reload = (): void => {
    if (reloading) return
    reloading = true
    environment.reload()
  }

  serviceWorker.onControllerChange(() => {
    if (!controlled) {
      controlled = true
      return
    }
    updateReady = true
    if (!userIsWorking) reload()
  })

  environment.onUserInput(() => {
    userIsWorking = true
  })

  environment.onVisible(() => {
    const now = environment.now()
    if (lastCheckAt !== null && now - lastCheckAt < UPDATE_CHECK_INTERVAL_MS) return
    lastCheckAt = now
    // Առանց կապի ստուգումը ձախողվում է. հաջորդ բացելիս նորից կփորձենք։
    serviceWorker.checkForUpdate().catch(() => undefined)
  })

  return {
    onNavigate: () => {
      if (updateReady) reload()
    },
  }
}
