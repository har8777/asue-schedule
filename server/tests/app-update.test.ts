import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  startAppUpdater,
  UPDATE_CHECK_INTERVAL_MS,
  type AppUpdateEnvironment,
} from '../../src/app/app-update.ts'

/** Բրաուզերի կեղծ միջավայր՝ թեստը ինքն է «սեղմում», «բացում» և «թարմացնում»։ */
const createEnvironment = (options: { controlled?: boolean; serviceWorker?: boolean; checkFails?: boolean } = {}) => {
  const listeners = { controllerChange: [] as (() => void)[], userInput: [] as (() => void)[], visible: [] as (() => void)[] }
  const state = { reloads: 0, checks: 0, time: 1_000_000 }

  const environment: AppUpdateEnvironment = {
    serviceWorker:
      options.serviceWorker === false
        ? null
        : {
            hasController: () => options.controlled ?? true,
            onControllerChange: (listener) => listeners.controllerChange.push(listener),
            checkForUpdate: () => {
              state.checks += 1
              return options.checkFails ? Promise.reject(new Error('offline')) : Promise.resolve()
            },
          },
    onUserInput: (listener) => listeners.userInput.push(listener),
    onVisible: (listener) => listeners.visible.push(listener),
    reload: () => {
      state.reloads += 1
    },
    now: () => state.time,
  }

  return {
    environment,
    state,
    newVersionTakesOver: () => listeners.controllerChange.forEach((listener) => listener()),
    userTouches: () => listeners.userInput.forEach((listener) => listener()),
    appBecomesVisible: () => listeners.visible.forEach((listener) => listener()),
  }
}

describe('Կայքի ավտոմատ թարմացում (startAppUpdater)', () => {
  it('նոր տարբերակը միանգամից բեռնվում է, եթե օգտատերը դեռ ոչնչի չի դիպել', () => {
    const browser = createEnvironment()
    startAppUpdater(browser.environment)

    browser.newVersionTakesOver()

    assert.equal(browser.state.reloads, 1)
  })

  it('առաջին տեղադրումը էջը չի վերաբեռնում', () => {
    const browser = createEnvironment({ controlled: false })
    startAppUpdater(browser.environment)

    browser.newVersionTakesOver()

    assert.equal(browser.state.reloads, 0)
  })

  it('առաջին տեղադրումից հետո եկած տարբերակն արդեն թարմացում է', () => {
    const browser = createEnvironment({ controlled: false })
    startAppUpdater(browser.environment)

    browser.newVersionTakesOver()
    browser.newVersionTakesOver()

    assert.equal(browser.state.reloads, 1)
  })

  it('աշխատանքի մեջ էջը չի վերաբեռնվում, որ լրացվող ձևը չկորչի', () => {
    const browser = createEnvironment()
    startAppUpdater(browser.environment)

    browser.userTouches()
    browser.newVersionTakesOver()

    assert.equal(browser.state.reloads, 0)
  })

  it('աշխատանքի մեջ եկած տարբերակը բեռնվում է հաջորդ էջին անցնելիս', () => {
    const browser = createEnvironment()
    const updater = startAppUpdater(browser.environment)

    browser.userTouches()
    browser.newVersionTakesOver()
    updater.onNavigate()

    assert.equal(browser.state.reloads, 1)
  })

  it('էջից էջ անցնելը ոչինչ չի վերաբեռնում, քանի դեռ նոր տարբերակ չկա', () => {
    const browser = createEnvironment()
    const updater = startAppUpdater(browser.environment)

    browser.userTouches()
    updater.onNavigate()
    updater.onNavigate()

    assert.equal(browser.state.reloads, 0)
  })

  it('էջը վերաբեռնվում է միայն մեկ անգամ', () => {
    const browser = createEnvironment()
    const updater = startAppUpdater(browser.environment)

    browser.newVersionTakesOver()
    browser.newVersionTakesOver()
    updater.onNavigate()

    assert.equal(browser.state.reloads, 1)
  })

  it('հավելվածը նորից բացելիս ստուգում է՝ նոր տարբերակ կա՞', () => {
    const browser = createEnvironment()
    startAppUpdater(browser.environment)

    browser.appBecomesVisible()

    assert.equal(browser.state.checks, 1)
  })

  it('ստուգումը չի կրկնվում ավելի հաճախ, քան սահմանված ընդմիջումը', () => {
    const browser = createEnvironment()
    startAppUpdater(browser.environment)

    browser.appBecomesVisible()
    browser.state.time += UPDATE_CHECK_INTERVAL_MS - 1
    browser.appBecomesVisible()
    assert.equal(browser.state.checks, 1)

    browser.state.time += 1
    browser.appBecomesVisible()
    assert.equal(browser.state.checks, 2)
  })

  it('առանց կապի ստուգման ձախողումը սխալ չի առաջացնում', async () => {
    const browser = createEnvironment({ checkFails: true })
    startAppUpdater(browser.environment)

    browser.appBecomesVisible()
    // Չբռնված մերժումը node:test-ը կհաշվեր թեստի ձախողում
    await new Promise((resolve) => setImmediate(resolve))

    assert.equal(browser.state.checks, 1)
    assert.equal(browser.state.reloads, 0)
  })

  it('առանց service worker-ի բրաուզերում ոչինչ չի անում', () => {
    const browser = createEnvironment({ serviceWorker: false })
    const updater = startAppUpdater(browser.environment)

    browser.appBecomesVisible()
    updater.onNavigate()

    assert.equal(browser.state.reloads, 0)
    assert.equal(browser.state.checks, 0)
  })
})
