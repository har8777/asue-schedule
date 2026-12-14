import { brotliCompress, constants, gzip } from 'node:zlib'
import { promisify } from 'node:util'

/**
 * Պատասխանների սեղմում (gzip / brotli)։ Կայքը հաճախ բացվում է առանց nginx-ի
 * կամ Cloudflare-ի (Tailscale, տեղական ցանց), ուստի սեղմումն արվում է հենց
 * սերվերում։ JS/CSS/JSON-ը սեղմվում է 3–6 անգամ՝ էջը բացվում է ավելի արագ,
 * հատկապես դանդաղ ինտերնետով հեռախոսում։
 */
export type Encoding = 'br' | 'gzip'

const gzipAsync = promisify(gzip)
const brotliAsync = promisify(brotliCompress)

/** Ավելի փոքր պատասխանները չեն սեղմվում. շահը չնչին է։ */
export const MIN_COMPRESS_BYTES = 1024

/**
 * Ընտրում է հաճախորդի թույլատրած լավագույն ձևը (`br`, հետո `gzip`)։
 * `q=0`-ն նշանակում է «չի թույլատրվում»։ Վերադարձնում է null՝ առանց սեղմման։
 */
export const pickEncoding = (acceptEncoding: string | string[] | undefined): Encoding | null => {
  if (!acceptEncoding) return null
  const header = Array.isArray(acceptEncoding) ? acceptEncoding.join(',') : acceptEncoding
  const accepted = new Map<string, number>()
  for (const part of header.split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';')
    if (!name) continue
    const qParam = params.map((param) => param.trim()).find((param) => param.startsWith('q='))
    const quality = qParam ? Number(qParam.slice(2)) : 1
    accepted.set(name, Number.isFinite(quality) ? quality : 0)
  }
  const allows = (name: string) => {
    const quality = accepted.get(name) ?? accepted.get('*')
    return quality !== undefined && quality > 0
  }
  if (accepted.has('br') && allows('br')) return 'br'
  if (allows('gzip')) return 'gzip'
  return null
}

/**
 * Սեղմում է threadpool-ում՝ առանց սերվերի հիմնական հոսքը կանգնեցնելու։
 * `quality`՝ brotli-ի մակարդակը. ստատիկ ֆայլերի համար՝ առավելագույնը (մեկ անգամ,
 * քեշավորվում է), API-ի պատասխանների համար՝ արագ մակարդակ։
 */
export const compress = (data: Buffer, encoding: Encoding, quality: 'max' | 'fast'): Promise<Buffer> =>
  encoding === 'br'
    ? brotliAsync(data, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: quality === 'max' ? 11 : 4,
          [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
        },
      })
    : gzipAsync(data, { level: quality === 'max' ? 9 : 6 })

/** Ավելացնում է `Accept-Encoding`-ը եղած `Vary`-ին (օր.՝ CORS-ի `Origin`)։ */
export const appendVary = (current: string | number | string[] | undefined, value: string): string => {
  const existing = (Array.isArray(current) ? current.join(',') : String(current ?? ''))
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  if (!existing.some((item) => item.toLowerCase() === value.toLowerCase())) existing.push(value)
  return existing.join(', ')
}
