/**
 * Դասախոսի անունը՝ չբաժանվող կտորներով. «Ազգանուն Անուն»-ը միշտ մեկ տողում է,
 * հայրանունը կարող է իջնել հաջորդ տող։ Եթե մեկ դաշտում երկու դասախոս է գրված
 * («Ա Բ Գ Դ»), ամեն զույգը մնում է միասին։
 */
export const splitLecturerName = (name: string): string[] => {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const chunks: string[] = []
  for (let index = 0; index < words.length; index += 2) chunks.push(words.slice(index, index + 2).join(' '))
  return chunks
}
