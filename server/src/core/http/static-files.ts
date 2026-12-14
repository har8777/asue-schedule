import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { compress, MIN_COMPRESS_BYTES, pickEncoding, type Encoding } from './compression.ts'

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

/** Տեքստային ֆայլերը սեղմվում են, պատկերները (PNG) արդեն սեղմված են։ */
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.txt', '.ico'])

/** Սեղմված պատճենների քեշի առավելագույն չափը (կառուցված կայքը ~2 ՄԲ է)։ */
const MAX_CACHE_BYTES = 64 * 1024 * 1024

interface CompressedEntry {
  mtimeMs: number
  size: number
  variants: Partial<Record<Encoding, Promise<Buffer>>>
  /** Պատրաստ սեղմված պատճենների ընդհանուր չափը (քեշի հաշվառման համար)։ */
  bytes: number
}

/**
 * Մատուցում է կառուցված frontend-ը։ Անհայտ ճանապարհների դեպքում վերադարձնում է
 * index.html (SPA fallback), որպեսզի React Router-ը աշխատի։
 */
export class StaticFiles {
  private readonly rootDir: string
  readonly isEnabled: boolean
  /** Սեղմված պատճենները՝ ըստ ֆայլի. ֆայլը փոխվելիս (նոր build) հաշվվում են նորից։ */
  private readonly compressed = new Map<string, CompressedEntry>()
  private cachedBytes = 0

  constructor(rootDir: string) {
    this.rootDir = normalize(rootDir)
    this.isEnabled = existsSync(join(this.rootDir, 'index.html'))
  }

  serve(
    path: string,
    res: ServerResponse,
    method = 'GET',
    securityHeaders: Record<string, string> = {},
    acceptEncoding?: string | string[],
  ): void {
    const resolved = this.resolveFile(path)
    // SPA fallback-ը վերաբերում է միայն էջերին (առանց ընդարձակման կամ .html)։
    // Բացակայող /assets/... ֆայլի համար index.html վերադարձնելը կթաքցներ թերի
    // կառուցումը և զննարկիչում կդառնար «HTML որպես JS» սխալ։
    const isPageRequest = path === '/' || extname(path) === '' || extname(path) === '.html'
    const filePath = resolved ?? (isPageRequest ? join(this.rootDir, 'index.html') : null)

    if (!filePath) {
      this.sendNotFound(res, securityHeaders)
      return
    }

    const extension = extname(filePath)
    const isHashedAsset = filePath.includes(`${sep}assets${sep}`)
    const isAlwaysFresh = extension === '.html' || filePath.endsWith('sw.js') || extension === '.webmanifest'

    let size: number
    let mtimeMs: number
    try {
      const stats = statSync(filePath)
      size = stats.size
      mtimeMs = stats.mtimeMs
    } catch {
      // Ֆայլը կարող է անհետանալ (օր.՝ dist-ը վերակառուցվում է). 500-ի փոխարեն՝ 404
      this.sendNotFound(res, securityHeaders)
      return
    }

    const headers: Record<string, string> = {
      ...securityHeaders,
      'Content-Type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
      'Content-Length': String(size),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : isAlwaysFresh
          ? 'no-cache'
          : 'public, max-age=3600',
    }

    const isCompressible = COMPRESSIBLE.has(extension) && size >= MIN_COMPRESS_BYTES
    if (isCompressible) headers.Vary = 'Accept-Encoding'
    const encoding = isCompressible ? pickEncoding(acceptEncoding) : null
    if (encoding) {
      this.getCompressed(filePath, mtimeMs, size, encoding)
        .then((body) => {
          if (res.destroyed) return
          res.writeHead(200, { ...headers, 'Content-Encoding': encoding, 'Content-Length': String(body.length) })
          res.end(method === 'HEAD' ? undefined : body)
        })
        .catch(() => {
          // Սեղմումը ձախողվեց (օր.՝ ֆայլը ջնջվեց կարդալու պահին). տալիս ենք ինչպես կա
          this.compressed.delete(filePath)
          this.sendPlain(filePath, res, method, headers)
        })
      return
    }

    this.sendPlain(filePath, res, method, headers)
  }

  /**
   * Կառուցված կայքի տեքստային ֆայլերը նախապես սեղմում է ֆոնում (մեկը մյուսի
   * հետևից, որ սերվերը չծանրաբեռնվի)։ Սխալները անտեսվում են. ֆայլը կսեղմվի
   * առաջին հարցման ժամանակ։
   */
  warmUp(): void {
    if (!this.isEnabled) return
    const files: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.isFile() && COMPRESSIBLE.has(extname(entry.name))) files.push(full)
      }
    }
    try {
      walk(this.rootDir)
    } catch {
      return
    }
    void (async () => {
      for (const file of files) {
        try {
          const stats = statSync(file)
          if (stats.size < MIN_COMPRESS_BYTES) continue
          for (const encoding of ['br', 'gzip'] as const) await this.getCompressed(file, stats.mtimeMs, stats.size, encoding)
        } catch {
          // ֆայլը անհետացել է կամ չի կարդացվում. կփորձվի հարցման ժամանակ
        }
      }
    })()
  }

  private getCompressed(filePath: string, mtimeMs: number, size: number, encoding: Encoding): Promise<Buffer> {
    let entry = this.compressed.get(filePath)
    if (!entry || entry.mtimeMs !== mtimeMs || entry.size !== size) {
      // Ֆայլը փոխվել է (նոր build). հին պատճենները դուրս են գալիս քեշից
      if (entry) this.cachedBytes -= entry.bytes
      entry = { mtimeMs, size, variants: {}, bytes: 0 }
      this.compressed.set(filePath, entry)
    }
    const current = entry
    const existing = entry.variants[encoding]
    if (existing) return existing
    const pending = readFile(filePath).then((data) => compress(data, encoding, 'max'))
    const canCache = this.cachedBytes < MAX_CACHE_BYTES
    if (canCache) {
      current.variants[encoding] = pending
      pending.then(
        (body) => {
          // Եթե մինչ այդ ֆայլը նորից փոխվել է, այս պատճենն այլևս քեշում չէ
          if (this.compressed.get(filePath) !== current) return
          current.bytes += body.length
          this.cachedBytes += body.length
        },
        () => {
          delete current.variants[encoding]
        },
      )
    }
    return pending
  }

  private sendPlain(filePath: string, res: ServerResponse, method: string, headers: Record<string, string>): void {
    res.writeHead(200, headers)

    // HEAD-ը պետք է վերադարձնի միայն գլխագրերը, առանց մարմնի
    if (method === 'HEAD') {
      res.end()
      return
    }

    const stream = createReadStream(filePath)
    // Առանց 'error' մշակիչի ENOENT/EACCES-ը դառնում է չմշակված իրադարձություն և
    // կանգնեցնում է ամբողջ սերվերը
    stream.on('error', () => {
      if (!res.destroyed) res.destroy()
    })
    stream.pipe(res)
  }

  private sendNotFound(res: ServerResponse, securityHeaders: Record<string, string> = {}): void {
    if (!res.headersSent) {
      res.writeHead(404, {
        ...securityHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      })
    }
    res.end('Չի գտնվել')
  }

  private resolveFile(path: string): string | null {
    let decoded: string
    try {
      // Անվավեր %-հաջորդականությունը (օր.՝ «%ZZ») սխալ է, ոչ թե սերվերի խափանում
      decoded = decodeURIComponent(path)
    } catch {
      return null
    }
    // NUL-ը ճանապարհում կտրում է տողը ցածր մակարդակի կանչերում
    if (decoded.includes('\0')) return null
    const safePath = normalize(decoded).replace(/^(\.\.[/\\])+/, '')
    const candidate = normalize(join(this.rootDir, safePath))
    /**
     * Պարզապես `startsWith(rootDir)`-ը բավարար չէ. «/app/dist» արմատի դեպքում
     * «/app/dist-backup/...»-ը նույնպես կանցներ։ Ուստի պահանջում ենք կա՛մ ճիշտ
     * արմատը, կա՛մ արմատ + բաժանարար։
     */
    const root = this.rootDir.endsWith(sep) ? this.rootDir.slice(0, -1) : this.rootDir
    if (candidate !== root && !candidate.startsWith(root + sep)) return null
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
    } catch {
      return null
    }
    return null
  }
}
