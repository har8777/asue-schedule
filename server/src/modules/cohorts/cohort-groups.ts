import type { CohortGroup, CohortStream } from './cohorts.types.ts'

/** «1-ին», «2-րդ», «3-րդ»… — խմբի անվանումը համարից։ */
export const groupOrdinal = (index: number): string => `${index}-${index === 1 ? 'ին' : 'րդ'}`

/**
 * Հոսք → խմբեր կանոնը. **N-րդ հոսքի մեջ են (2N−1)-րդ և 2N-րդ խմբերը**։
 * 1-ին հոսք՝ 1 և 2, 2-րդ՝ 3 և 4, 3-րդ՝ 5 և 6, 4-րդ՝ 7 և 8։ Կենտ քանակի դեպքում
 * վերջին հոսքը մեկ խումբ ունի (5 խումբ՝ երկու լրիվ հոսք և մեկ կենտ)։
 */
export const groupNumbersOfStream = (streamIndex: number, groupCount: number): number[] =>
  [2 * streamIndex + 1, 2 * streamIndex + 2].filter((number) => number <= groupCount)

/**
 * Կուրսի հոսքերին բաշխում է `groupCount` խումբ՝ ըստ կանոնի։ Նույն անունով
 * արդեն եղած խումբը պահպանում է իր id-ն, որպեսզի դրան կապված քննությունները
 * չկորցնեն կապը։ Կանոնից դուրս մնացած հոսքերին ձեռք չի տրվում։
 */
export const applyGroupRule = (streams: CohortStream[], groupCount: number): CohortStream[] =>
  streams.map((stream, streamIndex) => {
    const numbers = groupNumbersOfStream(streamIndex, groupCount)
    if (numbers.length === 0) return stream

    const existing = stream.groups ?? []
    const taken = new Set(existing.map((group) => group.id))
    const groups: CohortGroup[] = numbers.map((number) => {
      const name = groupOrdinal(number)
      const found = existing.find((group) => group.name.trim() === name)
      if (found) return found
      let id = `group-${number}`
      for (let next = 1; taken.has(id) && next <= 99; next += 1) id = `group-${next}`
      taken.add(id)
      return { id, name }
    })
    // Կանոնին չհամապատասխանող, բայց արդեն օգտագործվող խմբերը մնում են վերջում
    const extra = existing.filter((group) => !groups.includes(group))
    return { ...stream, groups: [...groups, ...extra] }
  })
