import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { conflictKey, splitDismissed } from '../../src/modules/reports/conflict-dismissal.ts'

/** «Խաչվող դասեր» էջի «Մաքրել ցուցակը»՝ դասերին չդիպչելով թաքցնում է ընթացիկ ծանուցումները։ */
const location = (cohortId: string, streamId = 's1', partIndex = 0) => ({
  facultyId: 'f',
  facultyName: 'Ֆ',
  cohortId,
  cohortName: cohortId,
  streamId,
  streamName: streamId,
  partIndex,
  partsCount: 1,
})

const conflict = (name: string, locations = [location('a'), location('b')]) => ({
  kind: 'lecturer' as const,
  name,
  day: 'mon' as const,
  slot: '1-2' as const,
  isInternal: false,
  locations,
})

describe('Բախումների ծանուցումների մաքրում', () => {
  it('բանալին չի կախված տեղերի հերթականությունից', () => {
    assert.equal(
      conflictKey(conflict('Ա', [location('a'), location('b')])),
      conflictKey(conflict('Ա', [location('b'), location('a')])),
    )
  })

  it('նոր տեղ ավելանալը նոր բախում է', () => {
    assert.notEqual(
      conflictKey(conflict('Ա')),
      conflictKey(conflict('Ա', [location('a'), location('b'), location('c')])),
    )
  })

  it('թաքցնում է մաքրվածները և ցույց է տալիս միայն նորերը', () => {
    const old = conflict('Հին')
    const fresh = conflict('Նոր')
    const result = splitDismissed([old, fresh], [conflictKey(old)])
    assert.deepEqual(result.visible.map((item) => item.name), ['Նոր'])
    assert.equal(result.hiddenCount, 1)
  })

  it('ուղղված (այլևս չեղած) բախումների բանալիները դուրս են գալիս պահվածից', () => {
    const current = conflict('Մնացած')
    const result = splitDismissed([current], [conflictKey(current), 'վաղուց ուղղված'])
    assert.deepEqual(result.activeDismissedKeys, [conflictKey(current)])
    assert.equal(result.visible.length, 0)
  })
})
