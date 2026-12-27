import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { splitLecturerName } from '../../src/modules/schedule/lecturer-name.ts'

/** Պաշտոնական դասացուցակ. «Ազգանուն Անուն»-ը միշտ մեկ տողում է, հայրանունը կարող է իջնել։ */
describe('splitLecturerName', () => {
  it('ազգանունն ու անունը մնում են միասին, հայրանունը՝ առանձին', () => {
    assert.deepEqual(splitLecturerName('Աբրահամյան Մարինա Արտյոմի'), ['Աբրահամյան Մարինա', 'Արտյոմի'])
    assert.deepEqual(splitLecturerName('  Ալոյան   Նվարդ '), ['Ալոյան Նվարդ'])
    assert.deepEqual(splitLecturerName('Գևորգյան'), ['Գևորգյան'])
    assert.deepEqual(splitLecturerName(''), [])
  })

  it('մեկ դաշտում գրված երկու դասախոսը բաժանվում է զույգերով', () => {
    assert.deepEqual(splitLecturerName('Չալոյան Հասմիկ, Խոստիկյան Ռուզաննա'), ['Չալոյան Հասմիկ,', 'Խոստիկյան Ռուզաննա'])
  })
})
