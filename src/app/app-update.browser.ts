import { appRouter } from './app.router'
import { startAppUpdater } from './app-update'

/**
 * Միացնում է ավտոմատ թարմացումը իրական բրաուզերին։ Ե՞րբ վերաբեռնել՝ որոշում է
 * `app-update.ts`-ը. այստեղ միայն բրաուզերի իրադարձություններն են։
 */
export const watchForAppUpdates = (): void => {
  const serviceWorker = 'serviceWorker' in navigator ? navigator.serviceWorker : null

  const updater = startAppUpdater({
    serviceWorker: serviceWorker && {
      hasController: () => serviceWorker.controller !== null,
      onControllerChange: (listener) => serviceWorker.addEventListener('controllerchange', listener),
      checkForUpdate: async () => {
        const registration = await serviceWorker.getRegistration()
        await registration?.update()
      },
    },
    onUserInput: (listener) => {
      window.addEventListener('pointerdown', listener, { capture: true, passive: true })
      window.addEventListener('keydown', listener, { capture: true, passive: true })
    },
    onVisible: (listener) => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') listener()
      })
    },
    reload: () => window.location.reload(),
    now: () => Date.now(),
  })

  // Էջից էջ անցնելը հարմար պահ է՝ սպասող նոր տարբերակը բեռնելու համար։
  // `state` և `subscribe`-ը react-router-ի ներքին մասն են (դրանցով է աշխատում հենց
  // RouterProvider-ը). գրադարանը թարմացնելիս ստուգել, որ դեռ կան։
  let currentPath = appRouter.state.location.pathname
  appRouter.subscribe((state) => {
    if (state.location.pathname === currentPath) return
    currentPath = state.location.pathname
    updater.onNavigate()
  })
}
