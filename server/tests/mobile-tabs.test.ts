import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { APP_ROUTES } from '../../src/app/app.routes.ts'
import { isMobileTabActive, MOBILE_TAB_LABELS, MOBILE_TAB_ORDER, pickMobileTabs } from '../../src/modules/common/layouts/mobile-tabs.ts'

const { admin } = APP_ROUTES

describe('Հեռախոսի ներքևի տողի կետերը (pickMobileTabs)', () => {
  it('գլխավոր ադմին՝ Դասացուցակ, Քննագրաֆիկ, Ֆակուլտետներ, Կարգավորումներ', () => {
    const visible = [admin.dashboard, admin.exams, admin.conflicts, admin.freeRooms, admin.changeLog, admin.curriculum, admin.catalog, admin.faculties, admin.users, admin.backup, admin.settings]
    assert.deepEqual(pickMobileTabs(visible), [admin.dashboard, admin.exams, admin.faculties, admin.settings])
  })

  it('ֆակուլտետի ադմին (առանց Ֆակուլտետներ/Կարգավորումներ)՝ Ազատ լսարաններ և Խաչվող դասեր', () => {
    const visible = [admin.dashboard, admin.exams, admin.conflicts, admin.freeRooms, admin.changeLog, admin.curriculum, admin.catalog]
    assert.deepEqual(pickMobileTabs(visible), [admin.dashboard, admin.exams, admin.freeRooms, admin.conflicts])
  })

  it('միայն Կարգավորումների թույլտվություն ունեցողը՝ դրանից հետո Ազատ լսարաններ', () => {
    const visible = [admin.dashboard, admin.exams, admin.conflicts, admin.freeRooms, admin.settings]
    assert.deepEqual(pickMobileTabs(visible), [admin.dashboard, admin.exams, admin.settings, admin.freeRooms])
  })

  it('չի ավելացնում կետ, որը օգտատերը չի տեսնում մենյուում', () => {
    assert.deepEqual(pickMobileTabs([admin.dashboard]), [admin.dashboard])
    assert.deepEqual(pickMobileTabs([]), [])
  })
})

describe('Ո՞ր կետն է ընդգծված (isMobileTabActive)', () => {
  it('«Դասացուցակ»՝ գլխավոր էջում և կուրսի դասացուցակը խմբագրելիս', () => {
    assert.equal(isMobileTabActive(admin.dashboard, '/admin'), true)
    assert.equal(isMobileTabActive(admin.dashboard, admin.editor('c1')), true)
    assert.equal(isMobileTabActive(admin.dashboard, admin.examsEditor('c1')), false)
    assert.equal(isMobileTabActive(admin.dashboard, admin.settings), false)
  })

  it('«Քննագրաֆիկ»՝ ցանկում, ֆակուլտետի էջում և կուրսի քննագրաֆիկը խմբագրելիս', () => {
    assert.equal(isMobileTabActive(admin.exams, admin.exams), true)
    assert.equal(isMobileTabActive(admin.exams, admin.examsFaculty('f1')), true)
    assert.equal(isMobileTabActive(admin.exams, admin.examsEditor('c1')), true)
    assert.equal(isMobileTabActive(admin.exams, admin.editor('c1')), false)
  })

  it('մնացածը՝ իրենց բաժնում', () => {
    assert.equal(isMobileTabActive(admin.settings, admin.settings), true)
    assert.equal(isMobileTabActive(admin.faculties, admin.faculties), true)
    assert.equal(isMobileTabActive(admin.freeRooms, admin.conflicts), false)
  })

  it('հանրային էջում ոչինչ ընդգծված չէ', () => {
    assert.equal(isMobileTabActive(admin.dashboard, '/schedule'), false)
    assert.equal(isMobileTabActive(admin.exams, APP_ROUTES.examsList), false)
  })
})

describe('Կետերի կարճ անունները (MOBILE_TAB_LABELS)', () => {
  it('ամեն կետ ունի կարճ անուն, որը տեղավորվում է նեղ տողում', () => {
    for (const to of MOBILE_TAB_ORDER) {
      const label = MOBILE_TAB_LABELS[to]
      assert.ok(label, `${to}-ը անուն չունի`)
      // 11 տառը ~75 px է 10px տառաչափով. ավելի երկարը կկտրվի «…»-ով
      assert.ok(label.length <= 11, `${label}-ը երկար է`)
    }
  })
})
