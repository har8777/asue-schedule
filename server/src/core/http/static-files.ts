import { createReadStream, existsSync, statSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'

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

/**
 * Մատուցում է կառուցված frontend-ը։ Անհայտ ճանապարհների դեպքում վերադարձնում է
 * index.html (SPA fallback), որպեսզի React Router-ը աշխատի։
 */
export class StaticFiles {
  private readonly rootDir: string
  readonly isEnabled: boolean

  constructor(rootDir: string) {
    this.rootDir = normalize(rootDir)
    this.isEnabled = existsSync(join(this.rootDir, 'index.html'))
  }

  serve(path: string, res: ServerResponse, method = 'GET', securityHeaders: Record<string, string> = {}): void {
    const resolved = this.resolveFile(path)
    // SPA fallback-ը վերաբերում է միայն էջերին (առանց ընդարձակման կամ .html)։
    // Բացակայող /assets/... ֆայլի համար index.html վերադարձնելը կթաքցներ թերի
    // կառուցումը և զննարկիչում կդառնար «HTML որպես JS» սխալ։
    const isPageRequest = path === '/' || extname(path) === '' || extname(path) === '.html'
    const filePath = resolved ?? (isPageRequest ? join(this.rootDir, 'index.html') : null)

    if (!filePath) {
      this.sendNotFound(res)
      return
    }

    const extension = extname(filePath)
    const isHashedAsset = filePath.includes(`${sep}assets${sep}`)
    const isAlwaysFresh = extension === '.html' || filePath.endsWith('sw.js') || extension === '.webmanifest'

    let size: number
    try {
      size = statSync(filePath).size
    } catch {
      // Ֆայլը կարող է անհետանալ (օր.՝ dist-ը վերակառուցվում է). 500-ի փոխարեն՝ 404
      this.sendNotFound(res)
      return
    }

    res.writeHead(200, {
      ...securityHeaders,
      'Content-Type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
      'Content-Length': String(size),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : isAlwaysFresh
          ? 'no-cache'
          : 'public, max-age=3600',
    })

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

  private sendNotFound(res: ServerResponse): void {
    if (!res.headersSent) res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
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
