import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  classifyHeader,
  parsePlanMatrix,
} from '../../src/modules/curriculum/services/plan-excel.parser.ts'

/**
 * ՀՊՏՀ-ի իրական ուսումնական պլանի ֆայլի ընթերցման կանոնները
 * (տես «ՊԼԱՆԻ-ՆԵՐՄՈՒԾՄԱՆ-ՍԽԵՄԱ.md»)։ Վերլուծիչը մաքուր է՝ աղյուսակ ներս, տողեր դուրս,
 * ուստի ստուգվում է առանց Excel ֆայլի և առանց բրաուզերի։
 */

/** Կիրառական ֆինանսների ֆակուլտետի 1-ին կուրսի ֆայլի կրճատ պատճենը։ */
const realPlan: unknown[][] = [
  ['ՀՊՏՀ', '', '', '', ''],
  ['Ուսումնական պլան 2026/2027', '', '', '', ''],
  [
    'N ըստ կազմի',
    'Առարկաների անվանումը',
    'Տարեկան ժամերի քանակը ըստ առկա ուս պլանի',
    'Ժամերի քանակը 1-ին կիսամյակում',
    'Ժամերի քանակը 2-րդ կիսամյակում',
  ],
  [1, 'Ռուսաց լեզու -1', 32, 32, ''],
  [2, 'Միկրոտնտեսագիտության ներածություն', 80, 80, ''],
  [11, 'Մասնագիտական օտար լեզու - 1 (գերմաներեն) /կ8', 48, 48, ''],
  [12, 'Մասնագիտական օտար լեզու - 1 (անգլերեն) /կ8', '', '', ''],
  [13, 'Մասնագիտական օտար լեզու - 1 (ֆրանսերեն) /կ8', '', '', ''],
  [14, 'Տեղեկատվական համակարգերը ֆինանսներում', 48, '', 48],
  [16, 'Մակրոտնտեսագիտության ներածություն (անմ.աշխ.)', 64, '', 64],
  ['', 'Ընդամենը', 272, 160, 112],
]

describe('Վերնագրերի ճանաչում', () => {
  it('ճանաչում է իրական ֆայլի սյունակները', () => {
    assert.equal(classifyHeader('Առարկաների անվանումը'), 'subject')
    assert.equal(classifyHeader('Տարեկան ժամերի քանակը ըստ առկա ուս պլանի'), 'year')
    assert.equal(classifyHeader('Ժամերի քանակը 1-ին կիսամյակում'), 'sem1')
    assert.equal(classifyHeader('Ժամերի քանակը 2-րդ կիսամյակում'), 'sem2')
    assert.equal(classifyHeader('N ըստ կազմի'), null)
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
  it('գտնում է վերնագրի տողը ձևավորման տողերից հետո', () => {
    const sheet = parsePlanMatrix(realPlan, 'first')
    assert.equal(sheet.headerLine, 3)
    assert.equal(sheet.hasSemesterColumns, true)
    assert.equal(sheet.hasCohortColumns, false)
  })

  it('1-ին կիսամյակ ընտրելիս ժամերը վերցվում են 1-ին կիսամյակի սյունակից', () => {
    const sheet = parsePlanMatrix(realPlan, 'first')
    const hours = new Map(sheet.rows.map((row) => [row.subject, row.hours]))
    assert.equal(hours.get('Ռուսաց լեզու -1'), 32)
    assert.equal(hours.get('Միկրոտնտեսագիտության ներածություն'), 80)
    assert.equal(hours.get('Տեղեկատվական համակարգերը ֆինանսներում'), 0)
  })

  it('2-րդ կիսամյակ ընտրելիս՝ 2-րդի սյունակից', () => {
    const sheet = parsePlanMatrix(realPlan, 'second')
    const hours = new Map(sheet.rows.map((row) => [row.subject, row.hours]))
    assert.equal(hours.get('Տեղեկատվական համակարգերը ֆինանսներում'), 48)
    assert.equal(hours.get('Մակրոտնտեսագիտության ներածություն (անմ.աշխ.)'), 64)
    assert.equal(hours.get('Ռուսաց լեզու -1'), 0)
  })

  it('ամբողջ աղյուսակը ներմուծվում է, ժամ չունեցողները՝ 0 ժամով', () => {
    const sheet = parsePlanMatrix(realPlan, 'first')
    // 7 առարկա՝ առանց «Ընդամենը» տողի
    assert.equal(sheet.rows.length, 7)
    assert.equal(sheet.problems.length, 0)
    const zero = sheet.rows.filter((row) => row.status === 'zero').map((row) => row.subject)
    assert.deepEqual(zero, [
      'Մասնագիտական օտար լեզու - 1 (անգլերեն) /կ8',
      'Մասնագիտական օտար լեզու - 1 (ֆրանսերեն) /կ8',
      'Տեղեկատվական համակարգերը ֆինանսներում',
      'Մակրոտնտեսագիտության ներածություն (անմ.աշխ.)',
    ])
  })

  it('առարկաների անունները չեն փոփոխվում', () => {
    const sheet = parsePlanMatrix(realPlan, 'first')
    assert.ok(sheet.rows.some((row) => row.subject === 'Մասնագիտական օտար լեզու - 1 (գերմաներեն) /կ8'))
    assert.ok(sheet.rows.some((row) => row.subject === 'Մակրոտնտեսագիտության ներածություն (անմ.աշխ.)'))
  })

  it('«Ընդամենը» տողը պլան չի մտնում, բայց ստուգվում է', () => {
    const sheet = parsePlanMatrix(realPlan, 'first')
    assert.ok(!sheet.rows.some((row) => row.subject.includes('Ընդամենը')))
    assert.equal(sheet.fileTotal, 160)
    // 32 + 80 + 48 = 160 — համընկնում է, ուստի այդ մասին զգուշացում չկա
    assert.ok(!sheet.warnings.some((text) => text.includes('Ընդամենը')))
  })

  it('ֆայլի և հաշվարկի տարբերությունը դառնում է զգուշացում', () => {
    const broken = realPlan.map((row) => [...row])
    broken[broken.length - 1] = ['', 'Ընդամենը', 272, 200, 112]
    const sheet = parsePlanMatrix(broken, 'first')
    assert.ok(sheet.warnings.some((text) => text.includes('200') && text.includes('160')))
  })

  it('տարեկանի և կիսամյակների անհամապատասխանությունը զգուշացում է', () => {
    const matrix: unknown[][] = [
      ['Առարկաների անվանումը', 'Տարեկան ժամերի քանակը', 'Ժամերի քանակը 1-ին կիսամյակում', 'Ժամերի քանակը 2-րդ կիսամյակում'],
      ['Վիճակագրություն', 80, 32, 16],
    ]
    const sheet = parsePlanMatrix(matrix, 'first')
    assert.equal(sheet.rows.length, 1)
    assert.ok(sheet.warnings.some((text) => text.includes('80') && text.includes('48')))
  })

  it('ժամի փոխարեն տեքստը դառնում է սխալ՝ ֆայլի տողի համարով', () => {
    const matrix: unknown[][] = [
      ['Առարկաների անվանումը', 'Ժամերի քանակը 1-ին կիսամյակում'],
      ['Վիճակագրություն', 'շատ'],
      ['Էկոնոմետրիկա', 32],
    ]
    const sheet = parsePlanMatrix(matrix, 'first')
    assert.equal(sheet.rows.length, 1)
    assert.equal(sheet.problems.length, 1)
    assert.equal(sheet.problems[0].row, 2)
  })

  it('ստորակետով գրված ժամը կարդացվում է', () => {
    const matrix: unknown[][] = [
      ['Դասընթաց', 'Ժամաքանակ'],
      ['Վիճակագրություն', '48,0'],
    ]
    assert.equal(parsePlanMatrix(matrix, 'first').rows[0].hours, 48)
  })

  it('հին ձևանմուշը՝ ֆակուլտետով և կուրսով, կարդացվում է ինչպես առաջ', () => {
    const matrix: unknown[][] = [
      ['Ֆակուլտետ', 'Կուրս', 'Դասընթաց', 'Ժամաքանակ'],
      ['Կիրառական ֆինանսների ֆակուլտետ', '1-ին կուրս', 'Մենեջմենթ', 32],
    ]
    const sheet = parsePlanMatrix(matrix, 'second')
    assert.equal(sheet.hasCohortColumns, true)
    assert.equal(sheet.rows[0].facultyName, 'Կիրառական ֆինանսների ֆակուլտետ')
    assert.equal(sheet.rows[0].cohortName, '1-ին կուրս')
    // Կիսամյակի սյունակ չկա — ընդհանուր «Ժամաքանակը» օգտագործվում է ցանկացած կիսամյակի համար
    assert.equal(sheet.rows[0].hours, 32)
  })

  it('առարկաների սյունակի բացակայությունը հասկանալի սխալ է տալիս', () => {
    assert.throws(
      () => parsePlanMatrix([['N', 'Ժամաքանակ'], [1, 32]], 'first'),
      /Առարկա/,
    )
  })
})
