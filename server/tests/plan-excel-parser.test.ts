import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  classifyHeader,
  groupCode,
  parsePlanMatrix,
  type ParsedPlanRow,
  sumSharedHours,
} from '../../src/modules/curriculum/services/plan-excel.parser.ts'

/**
 * ՀՊՏՀ-ի իրական ուսումնական պլանի ֆայլի ընթերցման կանոնները
 * (տես «ՊԼԱՆԻ-ՆԵՐՄՈՒԾՄԱՆ-ՍԽԵՄԱ.md»)։ Վերլուծիչը մաքուր է՝ աղյուսակ ներս, տողեր դուրս,
 * ուստի ստուգվում է առանց Excel ֆայլի և առանց բրաուզերի։
 */

/**
 * Կիրառական ֆինանսների ֆակուլտետի 2-րդ կուրսի իրական ֆայլի կրճատ պատճենը.
 * երկու վերնագրային տող, 1-ին կիսամյակը՝ D սյունակում, 2-րդը՝ M-ում,
 * արանքում՝ ենթասյունակներ, վերջում՝ «Ընդամենը»։
 */
const realPlan: unknown[][] = [
  [
    'N ըստ կազմի',
    'Առարկաների անվանումը',
    'Տարեկան ժամերի քանակը\nըստ առկա ուս պլանի',
    'Ժամերի քանակը 1-ին կիսամյակում',
    'Կիսամյակի հերթական համարը, շաբաթների թիվը',
    '', '', '', '', '', '', '',
    'ժամերի քանակը 2-րդ կիսամյակում',
    'Կիսամյակի հերթական համարը, շաբաթների թիվը',
  ],
  ['', '', '', '', 'Կրեդիտներ', 'Շաբաթական ժամերի քանակը', 'Դասախոսություն', '', '', '', '', '', 'Կրեդիտներ', 'Շաբաթական ժամերի քանակը'],
  [1, 'Մաթեմատիկական վիճակագրություն', 48, 48, 3, 3, 24, '', '', '', '', '', '', ''],
  [2, 'Ֆինանսական հաշվառում', 64, 64, 4, 4, 32, '', '', '', '', '', '', ''],
  [9, 'Մասնագիտական օտար լեզու - 3 (գերմաներեն) /կ10', 48, 48, 3, 3, 0, '', '', '', '', '', '', ''],
  [10, 'Մասնագիտական օտար լեզու - 3 (ֆրանսերեն) /կ10', '', '', '', '', '', '', '', '', '', '', '', ''],
  [11, 'Մասնագիտական օտար լեզու - 3 (Անգլերեն) /կ10', '', '', '', '', '', '', '', '', '', '', '', ''],
  [12, 'Ապահովագրական գործ', 48, '', '', '', '', '', '', '', '', '', 48, 4],
  [13, 'Կորպորատիվ ֆինանսներ (անհ․աշխ․)', 48, '', '', '', '', '', '', '', '', '', 48, 4],
  [21, 'Մասնագիտական օտար լեզու - 4 (Անգլերեն) /կ11', 48, '', '', '', '', '', '', '', '', '', '', ''],
  ['', 'Ընդամենը', 960, 160, '', '', '', '', '', '', '', '', 96, ''],
]

const find = (rows: ParsedPlanRow[], subject: string): ParsedPlanRow | undefined =>
  rows.find((row) => row.subject === subject)

describe('Վերնագրերի ճանաչում', () => {
  it('ճանաչում է իրական ֆայլի սյունակները', () => {
    assert.equal(classifyHeader('Առարկաների անվանումը'), 'subject')
    assert.equal(classifyHeader('Տարեկան ժամերի քանակը\nըստ առկա ուս պլանի'), 'year')
    assert.equal(classifyHeader('Ժամերի քանակը 1-ին կիսամյակում'), 'sem1')
    assert.equal(classifyHeader('ժամերի քանակը 2-րդ կիսամյակում'), 'sem2')
    assert.equal(classifyHeader('N ըստ կազմի'), null)
    // Ենթասյունակները ժամերի սյունակ չեն
    assert.equal(classifyHeader('Կիսամյակի հերթական համարը, շաբաթների թիվը'), null)
  })

  it('հին ձևանմուշի վերնագրերը շարունակում են աշխատել', () => {
    assert.equal(classifyHeader('Դասընթաց'), 'subject')
    assert.equal(classifyHeader('Դասընթացի անվանում'), 'subject')
    assert.equal(classifyHeader('Ժամաքանակ'), 'generic')
    assert.equal(classifyHeader('Կիսամյակային ժամաքանակ'), 'generic')
    assert.equal(classifyHeader('Ֆակուլտետ'), 'faculty')
    assert.equal(classifyHeader('Կուրս'), 'cohort')
  })

  it('մեծատառերը, ավելորդ բացատները և չպահվող բացատը նշանակություն չունեն', () => {
    assert.equal(classifyHeader('  ԺԱՄԵՐԻ ՔԱՆԱԿԸ   2-ՐԴ  ԿԻՍԱՄՅԱԿՈՒՄ '), 'sem2')
  })
})

describe('Իրական պլանի ընթերցում', () => {
  const sheet = parsePlanMatrix(realPlan)

  it('գտնում է վերնագրի տողը և երկու կիսամյակի սյունակները', () => {
    assert.equal(sheet.headerLine, 1)
    assert.equal(sheet.hasSemesterColumns, true)
    assert.equal(sheet.columns.sem1, 3)
    assert.equal(sheet.columns.sem2, 12)
    assert.equal(sheet.problems.length, 0)
  })

  it('ենթասյունակների տողը տվյալ չի դառնում', () => {
    assert.ok(!sheet.rows.some((row) => row.subject.includes('Կրեդիտներ')))
  })

  it('առարկան ընկնում է այն կիսամյակը, որտեղ ժամ ունի', () => {
    assert.equal(find(sheet.rows, 'Մաթեմատիկական վիճակագրություն')?.semester, 1)
    assert.equal(find(sheet.rows, 'Մաթեմատիկական վիճակագրություն')?.hours, 48)
    assert.equal(find(sheet.rows, 'Ապահովագրական գործ')?.semester, 2)
    assert.equal(find(sheet.rows, 'Ապահովագրական գործ')?.hours, 48)
  })

  it('ժամ չունեցող տարբերակները ժամաքանակը վերցնում են խմբից', () => {
    const german = find(sheet.rows, 'Մասնագիտական օտար լեզու - 3 (գերմաներեն) /կ10')
    const french = find(sheet.rows, 'Մասնագիտական օտար լեզու - 3 (ֆրանսերեն) /կ10')
    assert.equal(french?.semester, 1, 'գերմաներենից հետո է, ուրեմն 1-ին կիսամյակ')
    assert.equal(french?.group, 'կ10')
    assert.equal(french?.hours, german?.hours, 'նույն խմբի ժամաքանակը կիսում են')
    assert.equal(french?.hours, 48)
    assert.equal(french?.isLanguage, true)

    // `/կ11`-ը ֆայլում միայն տարեկան ժամ ունի, կիսամյակային բաշխում չկա՝ մնում է 0
    const english = find(sheet.rows, 'Մասնագիտական օտար լեզու - 4 (Անգլերեն) /կ11')
    assert.equal(english?.semester, 2, '2-րդ կիսամյակի առարկաներից հետո է')
    assert.equal(english?.hours, 0)
  })

  it('կիսամյակների գումարները համընկնում են ֆայլի «Ընդամենը» տողին', () => {
    // Խումբը հաշվվում է մեկ անգամ՝ ուսանողը մեկ տարբերակ է ընտրում
    const sum = (semester: 1 | 2): number => sumSharedHours(sheet.rows.filter((row) => row.semester === semester))
    assert.equal(sum(1), 160)
    assert.equal(sum(2), 96)
    assert.deepEqual(sheet.fileTotals, { 1: 160, 2: 96 })
    assert.ok(!sheet.warnings.some((text) => text.includes('Ընդամենը')))
  })

  it('առարկաների անունները չեն փոփոխվում', () => {
    assert.ok(find(sheet.rows, 'Կորպորատիվ ֆինանսներ (անհ․աշխ․)'))
    assert.ok(find(sheet.rows, 'Մասնագիտական օտար լեզու - 3 (գերմաներեն) /կ10'))
  })

  it('«Ընդամենը» տողը պլան չի մտնում', () => {
    assert.ok(!sheet.rows.some((row) => row.subject.includes('Ընդամենը')))
  })
})

describe('Ստուգումներ և եզրային դեպքեր', () => {
  it('տարեկան առարկան երկու կիսամյակում էլ տող է ստանում', () => {
    const matrix: unknown[][] = [
      ['Առարկաների անվանումը', 'Տարեկան ժամերի քանակը', 'Ժամերի քանակը 1-ին կիսամյակում', 'Ժամերի քանակը 2-րդ կիսամյակում'],
      ['Օտար լեզու', 96, 48, 48],
    ]
    const sheet = parsePlanMatrix(matrix)
    assert.equal(sheet.rows.length, 2)
    assert.deepEqual(
      sheet.rows.map((row) => [row.semester, row.hours]),
      [[1, 48], [2, 48]],
    )
    assert.equal(sheet.warnings.length, 0)
  })

  it('ֆայլի «Ընդամենը» տողի տարբերությունը դառնում է զգուշացում', () => {
    const matrix: unknown[][] = [
      ['Առարկաների անվանումը', 'Ժամերի քանակը 1-ին կիսամյակում'],
      ['Վիճակագրություն', 32],
      ['Ընդամենը', 64],
    ]
    const sheet = parsePlanMatrix(matrix)
    assert.ok(sheet.warnings.some((text) => text.includes('64') && text.includes('32')))
  })

  it('տարեկանի և կիսամյակների անհամապատասխանությունը զգուշացում է', () => {
    const matrix: unknown[][] = [
      ['Առարկաների անվանումը', 'Տարեկան ժամերի քանակը', 'Ժամերի քանակը 1-ին կիսամյակում', 'Ժամերի քանակը 2-րդ կիսամյակում'],
      ['Վիճակագրություն', 80, 32, 16],
    ]
    const sheet = parsePlanMatrix(matrix)
    assert.ok(sheet.warnings.some((text) => text.includes('80') && text.includes('48')))
  })

  it('ժամի փոխարեն տեքստը դառնում է սխալ՝ ֆայլի տողի համարով', () => {
    const matrix: unknown[][] = [
      ['Առարկաների անվանումը', 'Ժամերի քանակը 1-ին կիսամյակում'],
      ['Վիճակագրություն', 'շատ'],
      ['Էկոնոմետրիկա', 32],
    ]
    const sheet = parsePlanMatrix(matrix)
    assert.equal(sheet.rows.length, 1)
    assert.equal(sheet.problems.length, 1)
    assert.equal(sheet.problems[0].row, 2)
  })

  it('ստորակետով գրված ժամը կարդացվում է', () => {
    const matrix: unknown[][] = [
      ['Դասընթաց', 'Ժամաքանակ'],
      ['Վիճակագրություն', '48,0'],
    ]
    assert.equal(parsePlanMatrix(matrix).rows[0].hours, 48)
  })

  it('հին ձևանմուշը՝ ֆակուլտետով և կուրսով, ամբողջովին 1-ին կիսամյակն է', () => {
    const matrix: unknown[][] = [
      ['Ֆակուլտետ', 'Կուրս', 'Դասընթաց', 'Ժամաքանակ'],
      ['Կիրառական ֆինանսների ֆակուլտետ', '1-ին կուրս', 'Մենեջմենթ', 32],
    ]
    const sheet = parsePlanMatrix(matrix)
    assert.equal(sheet.hasCohortColumns, true)
    assert.equal(sheet.hasSemesterColumns, false)
    assert.equal(sheet.rows[0].facultyName, 'Կիրառական ֆինանսների ֆակուլտետ')
    assert.equal(sheet.rows[0].cohortName, '1-ին կուրս')
    assert.equal(sheet.rows[0].semester, 1)
    assert.equal(sheet.rows[0].hours, 32)
  })

  it('նույն անունը նույն կիսամյակում կրկնվելը զգուշացում է', () => {
    const matrix: unknown[][] = [
      ['Առարկաների անվանումը', 'Ժամերի քանակը 1-ին կիսամյակում'],
      ['Վիճակագրություն', 32],
      ['Վիճակագրություն', 48],
    ]
    assert.ok(parsePlanMatrix(matrix).warnings.some((text) => text.includes('2 անգամ')))
  })

  it('առարկաների սյունակի բացակայությունը հասկանալի սխալ է տալիս', () => {
    assert.throws(() => parsePlanMatrix([['N', 'Ժամաքանակ'], [1, 32]]), /Առարկա/)
  })
})

/**
 * 4-րդ կուրսի ֆայլը (`Fin arka 4.xlsx`) երկու առանձնահատկություն ունի.
 * ընտրովի առարկաներ՝ «/կ4», «/կ5», «/կ6» կոդերով և առանց ժամերի, ու
 * «Ուսումնաարտադրական փորձառություն»/«Ավարտական աշխատանք»՝ 2-րդ կիսամյակում
 * **գրված 0** ժամով։
 */
describe('Ավարտական կուրսի ֆայլը', () => {
  const plan: unknown[][] = [
    [
      'N ըստ կազմի',
      'Առարկաների անվանումը',
      'Տարեկան ժամերի քանակը ըստ առկա ուս պլանի',
      'Ժամերի քանակը 1-ին կիսամյակում',
      'Կիսամյակի հերթական համարը, շաբաթների թիվը',
      '', '', '', '', '', '', '',
      'ժամերի քանակը 2-րդ կիսամյակում',
    ],
    [1, 'Վարքագծային ֆինանսներ', 48, 48, 4, '', '', '', '', '', '', '', ''],
    [7, 'Արժեթղթավորում /կ5', 48, 48, 4, '', '', '', '', '', '', '', ''],
    [10, 'Python /կ6', 64, 64, 4, '', '', '', '', '', '', '', ''],
    [12, 'Պետական գնումների համակարգ /կ5', '', '', '', '', '', '', '', '', '', '', ''],
    [15, 'Ֆինանսական էկոնոմետրիկա /կ6', '', '', '', '', '', '', '', '', '', '', ''],
    [18, 'Ուսումնաարտադրական փորձառություն', 0, '', '', '', '', '', '', '', '', '', 0],
    [19, 'Ավարտական աշխատանք', 0, '', '', '', '', '', '', '', '', '', 0],
    ['', 'Ընդամենը', 368, 160, '', '', '', '', '', '', '', '', 0],
  ]
  const sheet = parsePlanMatrix(plan)

  it('գրված 0-ն նույնպես որոշում է կիսամյակը', () => {
    // Փորձառությունն ու ավարտական աշխատանքը 2-րդ կիսամյակում են՝ 0 լսարանային ժամով
    assert.equal(find(sheet.rows, 'Ուսումնաարտադրական փորձառություն')?.semester, 2)
    assert.equal(find(sheet.rows, 'Ավարտական աշխատանք')?.semester, 2)
    assert.equal(find(sheet.rows, 'Ավարտական աշխատանք')?.hours, 0)
  })

  it('ընտրովի առարկան ընկնում է իր խմբի կիսամյակը', () => {
    assert.equal(groupCode('Պետական գնումների համակարգ /կ5'), 'կ5')
    assert.equal(groupCode('Վարքագծային ֆինանսներ'), null)
    // «/կ5»-ը 1-ին կիսամյակում է («Արժեթղթավորում /կ5»), «/կ6»-ը՝ նույնպես
    assert.equal(find(sheet.rows, 'Պետական գնումների համակարգ /կ5')?.semester, 1)
    assert.equal(find(sheet.rows, 'Ֆինանսական էկոնոմետրիկա /կ6')?.semester, 1)
  })

  it('կիսամյակների բաժանումը համընկնում է ֆայլի «Ընդամենը» տողին', () => {
    // Խումբը հաշվվում է մեկ անգամ՝ ուսանողը մեկ տարբերակ է ընտրում
    const sum = (semester: 1 | 2): number => sumSharedHours(sheet.rows.filter((row) => row.semester === semester))
    assert.equal(sum(1), 160)
    assert.equal(sum(2), 0)
    assert.equal(sheet.rows.filter((row) => row.semester === 1).length, 5)
    assert.equal(sheet.rows.filter((row) => row.semester === 2).length, 2)
    assert.equal(sheet.warnings.length, 0)
  })
})
