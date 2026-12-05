import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  classifyCatalogHeader,
  parseCatalogMatrix,
} from '../../src/modules/catalog/services/catalog-excel.parser.ts'

/**
 * Տեղեկատուի ֆայլերի ընթերցման կանոնները. սյունակը ճանաչվում է **վերնագրի բառով**,
 * ոչ թե դիրքով։ Ստուգվում է ՀՊՏՀ-ի ակադեմիական կազմի իրական ֆայլի կառուցվածքով։
 */

describe('Վերնագրերի ճանաչում՝ դասախոսներ', () => {
  it('«Ազգանուն Անուն Հայրանուն»-ը պատրաստի անուն է', () => {
    assert.equal(classifyCatalogHeader('Ազգանուն Անուն Հայրանուն', 'lecturer'), 'name')
    assert.equal(classifyCatalogHeader('Անուն, ազգանուն', 'lecturer'), 'name')
    assert.equal(classifyCatalogHeader('Ա.Ա.Հ', 'lecturer'), 'name')
    assert.equal(classifyCatalogHeader('Դասախոս', 'lecturer'), 'name')
    assert.equal(classifyCatalogHeader('Դասախոսի անուն ազգանուն', 'lecturer'), 'name')
  })

  it('առանձին սյունակները ճանաչվում են առանձին', () => {
    assert.equal(classifyCatalogHeader('Ազգանուն', 'lecturer'), 'surname')
    assert.equal(classifyCatalogHeader('Անուն', 'lecturer'), 'given')
    assert.equal(classifyCatalogHeader('Հայրանուն', 'lecturer'), 'patronymic')
  })

  it('ակադեմիական կազմի ֆայլի մյուս սյունակները անտեսվում են', () => {
    assert.equal(classifyCatalogHeader('ԸՆԴԱՄԵՆԸ', 'lecturer'), null)
    assert.equal(classifyCatalogHeader('ԱՄԲԻՈՆ', 'lecturer'), null)
    assert.equal(classifyCatalogHeader('Ընթացիկ ստորաբաժանման անվանում', 'lecturer'), null)
    assert.equal(classifyCatalogHeader('Ընթացիկ պաշտոն', 'lecturer'), null)
    assert.equal(classifyCatalogHeader('Դրույք', 'lecturer'), null)
    assert.equal(classifyCatalogHeader('Հրամանի ստորաբաժանման անվանում', 'lecturer'), null)
  })

  it('դասընթացների և լսարանների կանոնները', () => {
    assert.equal(classifyCatalogHeader('Դասընթացի անվանում', 'subject'), 'name')
    assert.equal(classifyCatalogHeader('Առարկաների անվանումը', 'subject'), 'name')
    assert.equal(classifyCatalogHeader('Լսարանի համար', 'room'), 'name')
    assert.equal(classifyCatalogHeader('Աուդիտորիա', 'room'), 'name')
    assert.equal(classifyCatalogHeader('Հարկ', 'room'), 'floor')
    assert.equal(classifyCatalogHeader('Լսարանի հարկը', 'room'), 'floor')
    assert.equal(classifyCatalogHeader('Դասախոս', 'room'), null)
  })
})

/** ՀՊՏՀ-ի ակադեմիական կազմի ֆայլի կրճատ պատճենը. վերնագիրը 2-րդ տողում է։ */
const academicStaff: unknown[][] = [
  [],
  [
    'ԸՆԴԱՄԵՆԸ',
    'ԱՄԲԻՈՆ',
    'Ընթացիկ ստորաբաժանման անվանում',
    'Ազգանուն Անուն Հայրանուն',
    'Ընթացիկ պաշտոն',
    'Հ/Պ-ի անվանումը',
  ],
  ['  ', '  ', '  ', '  ', '  ', '  '],
  [1, 1, 'ակտուարակա և ֆինանսական մաթեմատիկայի ամբիոն', 'Խալաթյան Անի Սարգսի', 'թեկնածու դասախոս', 'Հաստիք'],
  [2, 2, 'ակտուարակա և ֆինանսական մաթեմատիկայի ամբիոն', 'Փարսյան Աստղիկ Գենադիի', 'դասախոս', 'Հաստիք'],
  [3, 3, 'բարձրագույն մաթեմատիկայի ամբիոն', 'Խալաթյան Անի Սարգսի', 'դոցենտ', 'Հաստիք'],
  [4, 4, 'բարձրագույն մաթեմատիկայի ամբիոն', '', 'դասախոս', 'Հաստիք'],
]

describe('Ակադեմիական կազմի ֆայլը', () => {
  const sheet = parseCatalogMatrix(academicStaff, 'lecturer')

  it('վերնագիրը գտնվում է դատարկ տողից հետո', () => {
    assert.equal(sheet.headerLine, 2)
    assert.equal(sheet.nameHeader, 'Ազգանուն Անուն Հայրանուն')
    assert.equal(sheet.columns.name, 3)
  })

  it('վերցվում է միայն անվան սյունակը՝ ամբողջ երեք մասով', () => {
    assert.deepEqual(
      sheet.rows.map((row) => row.name),
      ['Խալաթյան Անի Սարգսի', 'Փարսյան Աստղիկ Գենադիի'],
    )
    // Պաշտոնը («թեկնածու դասախոս») և ամբիոնը տեղեկատու չեն մտնում
    assert.ok(!sheet.rows.some((row) => row.name.includes('դասախոս')))
    assert.ok(!sheet.rows.some((row) => row.name.includes('ամբիոն')))
  })

  it('կրկնվողը և դատարկը առանձնացվում են', () => {
    assert.equal(sheet.totalRows, 4)
    assert.equal(sheet.duplicates.length, 1)
    assert.equal(sheet.duplicates[0].line, 6)
    assert.equal(sheet.problems.length, 1)
    assert.equal(sheet.problems[0].line, 7)
  })
})

describe('Անվան առանձին սյունակները', () => {
  it('միացվում են՝ ազգանուն, անուն, հայրանուն հերթականությամբ', () => {
    const matrix: unknown[][] = [
      ['N', 'Ազգանուն', 'Անուն', 'Հայրանուն', 'Պաշտոն'],
      [1, 'Խալաթյան', 'Անի', 'Սարգսի', 'դասախոս'],
      [2, 'Մուրադյան', 'Արամ', '', 'դոցենտ'],
    ]
    const sheet = parseCatalogMatrix(matrix, 'lecturer')
    assert.equal(sheet.columns.name, null)
    assert.deepEqual(
      sheet.rows.map((row) => row.name),
      ['Խալաթյան Անի Սարգսի', 'Մուրադյան Արամ'],
    )
  })
})

describe('Դասընթացներ և լսարաններ', () => {
  it('դասընթացի սյունակը ճանաչվում է ուսումնական պլանի ֆայլից էլ', () => {
    const matrix: unknown[][] = [
      ['N ըստ կազմի', 'Առարկաների անվանումը', 'Տարեկան ժամերի քանակը'],
      [1, 'Մաթեմատիկական վիճակագրություն', 48],
      [2, 'Ֆինանսական հաշվառում', 64],
      ['', 'Ընդամենը', 112],
    ]
    const sheet = parseCatalogMatrix(matrix, 'subject')
    assert.equal(sheet.nameHeader, 'Առարկաների անվանումը')
    assert.deepEqual(
      sheet.rows.map((row) => row.name),
      ['Մաթեմատիկական վիճակագրություն', 'Ֆինանսական հաշվառում'],
    )
  })

  it('լսարանի հարկը կարդացվում է առանձին սյունակից', () => {
    const matrix: unknown[][] = [
      ['Լսարան', 'Հարկ'],
      ['305', '3-րդ հարկ'],
      ['306', ''],
    ]
    const sheet = parseCatalogMatrix(matrix, 'room')
    assert.equal(sheet.columns.floor, 1)
    assert.deepEqual(
      sheet.rows.map((row) => [row.name, row.floor ?? null]),
      [['305', '3-րդ հարկ'], ['306', null]],
    )
  })

  it('անվան սյունակի բացակայությունը հասկանալի սխալ է տալիս', () => {
    assert.throws(() => parseCatalogMatrix([['N', 'Դրույք'], [1, 0.5]], 'lecturer'), /Դասախոս/)
  })
})

describe('Ներմուծման տեսակը վերցնում է միայն իր սյունակը', () => {
  // Ուսումնական պլանի ֆայլի վերնագրերը
  const planHeader = [
    'N ըստ կազմի',
    'Առարկաների անվանումը',
    'Տարեկան ժամերի քանակը',
    'Ժամերի քանակը 1-ին կիսամյակում',
    'Կիսամյակի հերթական համարը, շաբաթների թիվը',
    'Դասախոսություն',
  ]
  const planMatrix = [planHeader, [1, 'Մաթեմատիկական վիճակագրություն', 48, 48, 3, 24]]

  // Ակադեմիական կազմի ֆայլի վերնագրերը
  const staffMatrix = [
    ['ԸՆԴԱՄԵՆԸ', 'ԱՄԲԻՈՆ', 'Ընթացիկ ստորաբաժանման անվանում', 'Ազգանուն Անուն Հայրանուն', 'Ընթացիկ պաշտոն'],
    ['', 'Ֆինանսների', 'ֆինանսների ամբիոն', 'Պետրոսյան Մերի Հայկի', 'դոցենտ'],
  ]

  it('պլանի ֆայլից դասախոս չի ներմուծվում', () => {
    // «Դասախոսություն»-ը դասաժամի տեսակն է, ոչ թե դասախոսի անուն
    assert.equal(classifyCatalogHeader('Դասախոսություն', 'lecturer'), null)
    assert.throws(() => parseCatalogMatrix(planMatrix, 'lecturer'), /չգտնվեց/)
  })

  it('պլանի ֆայլից լսարան չի ներմուծվում', () => {
    assert.equal(classifyCatalogHeader('Կիսամյակի հերթական համարը, շաբաթների թիվը', 'room'), null)
    assert.throws(() => parseCatalogMatrix(planMatrix, 'room'), /չգտնվեց/)
  })

  it('պլանի ֆայլից դասընթացը ներմուծվում է', () => {
    const sheet = parseCatalogMatrix(planMatrix, 'subject')
    assert.equal(sheet.nameHeader, 'Առարկաների անվանումը')
    assert.deepEqual(
      sheet.rows.map((row) => row.name),
      ['Մաթեմատիկական վիճակագրություն'],
    )
  })

  it('ակադեմիական կազմից դասընթաց չի ներմուծվում', () => {
    // «Ընթացիկ ստորաբաժանման անվանում»-ը ամբիոնի անունն է
    assert.equal(classifyCatalogHeader('Ընթացիկ ստորաբաժանման անվանում', 'subject'), null)
    assert.throws(() => parseCatalogMatrix(staffMatrix, 'subject'), /չգտնվեց/)
  })

  it('ակադեմիական կազմից դասախոսը ներմուծվում է', () => {
    const sheet = parseCatalogMatrix(staffMatrix, 'lecturer')
    assert.equal(sheet.nameHeader, 'Ազգանուն Անուն Հայրանուն')
    assert.deepEqual(
      sheet.rows.map((row) => row.name),
      ['Պետրոսյան Մերի Հայկի'],
    )
  })

  it('միայն «անվանում» բառը բավարար չէ՝ ոչ մի տեսակի համար', () => {
    for (const kind of ['subject', 'lecturer', 'room'] as const) {
      assert.equal(classifyCatalogHeader('Անվանում', kind), null, kind)
    }
  })
})
