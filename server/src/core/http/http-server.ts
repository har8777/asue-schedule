import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { readJsonBody } from './body-parser.ts'
import { HttpError } from './http-error.ts'
import { HttpResult, type RequestContext } from './request-context.ts'
import { runHandlers, type Router } from './router.ts'
import type { StaticFiles } from './static-files.ts'

export interface HttpServerOptions {
  router: Router
  apiPrefix: string
  corsOrigins: readonly string[]
  maxBodyBytes: number
  staticFiles: StaticFiles
  isProduction: boolean
  /** Միայն այստեղ են սխալի մանրամասները ուղարկվում հաճախորդին։ */
  isDevelopment: boolean
  trustProxy: boolean
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  // Բրաուզերի հնարավորությունները, որոնք կայքին պետք չեն
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
}

/**
 * Content Security Policy՝ XSS-ի դեմ երկրորդ շերտ։ Կայքը ոչ մի արտաքին
 * ռեսուրս չի բեռնում, ուստի ամեն ինչ `self`-ից է։
 *
 * - `img-src ... data: blob:` — լոգոն, ստորագրություններն ու կնիքը պահվում են
 *   data URL-ով, իսկ PDF-ի արտահանումը ստեղծում է blob
 * - `style-src ... 'unsafe-inline'` — React-ի inline ոճերը և html-to-image-ը
 * - `frame-ancestors 'none'` — clickjacking-ի դեմ (X-Frame-Options-ի ժամանակակից տարբերակը)
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

/** HSTS-ը ուղարկվում է միայն այնտեղ, որտեղ կայքը HTTPS-ով է։ */
const buildSecurityHeaders = (isHttps: boolean): Record<string, string> => ({
  ...SECURITY_HEADERS,
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  ...(isHttps ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
})

const sendJson = (
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
  securityHeaders: Record<string, string> = SECURITY_HEADERS,
) => {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    ...securityHeaders,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  })
  res.end(payload)
}

/**
 * Հաճախորդի IP-ն։ `X-Forwarded-For`-ը վստահում ենք միայն `TRUST_PROXY=true`-ի դեպքում
 * և վերցնում ենք **ամենաաջ** hop-ը (այն, որն ավելացրել է մեր պրոքսին)։ Ձախ կողմի
 * արժեքները կարող է լցնել հենց հաճախորդը, ուստի դրանցով սահմանափակումը շրջանցելի կլիներ։
 */
export const getClientIp = (req: IncomingMessage, trustProxy: boolean): string => {
  const socketAddress = req.socket.remoteAddress || 'unknown'
  if (!trustProxy) return socketAddress
  const header = req.headers['x-forwarded-for']
  const raw = Array.isArray(header) ? header.join(',') : header
  if (!raw) return socketAddress
  const hops = raw
    .split(',')
    .map((hop) => hop.trim())
    .filter(Boolean)
  return hops.length > 0 ? hops[hops.length - 1] : socketAddress
}

export const createHttpServer = (options: HttpServerOptions): Server => {
  const { router, apiPrefix, corsOrigins, maxBodyBytes, staticFiles, isProduction, isDevelopment, trustProxy } = options
  // Պրոքսիի (Cloudflare Tunnel, nginx) հետևում կայքը HTTPS-ով է բացվում
  const securityHeaders = buildSecurityHeaders(isProduction || trustProxy)

  const applyCors = (req: IncomingMessage, res: ServerResponse) => {
    const origin = req.headers.origin
    if (origin && (corsOrigins.includes(origin) || corsOrigins.includes('*'))) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
      res.setHeader('Access-Control-Max-Age', '600')
    }
  }

  const handleApi = async (req: IncomingMessage, res: ServerResponse, url: URL) => {
    const method = req.method ?? 'GET'
    const match = router.match(method, url.pathname)
    if (!match) {
      const status = router.hasPath(url.pathname) ? 405 : 404
      sendJson(
        res,
        status,
        { code: status === 405 ? 'METHOD_NOT_ALLOWED' : 'NOT_FOUND', message: 'Ճանապարհը չի գտնվել' },
        {},
        securityHeaders,
      )
      return
    }

    const ctx: RequestContext = {
      req,
      res,
      method,
      path: url.pathname,
      query: url.searchParams,
      ip: getClientIp(req, trustProxy),
      params: match.params,
      body: await readJsonBody(req, maxBodyBytes),
      user: null,
    }

    const result = await runHandlers(match.handlers, ctx)
    if (result instanceof HttpResult) {
      if (typeof result.body === 'string') {
        res.writeHead(result.status, { ...securityHeaders, ...result.headers })
        res.end(result.body)
      } else {
        sendJson(res, result.status, result.body, result.headers)
      }
      return
    }
    if (result === undefined) {
      res.writeHead(204, securityHeaders)
      res.end()
      return
    }
    sendJson(res, 200, result, {}, securityHeaders)
  }

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    applyCors(req, res)

    if (req.method === 'OPTIONS') {
      res.writeHead(204, securityHeaders)
      res.end()
      return
    }

    try {
      if (url.pathname.startsWith(apiPrefix)) {
        await handleApi(req, res, url)
        return
      }
      if (staticFiles.isEnabled && (req.method === 'GET' || req.method === 'HEAD')) {
        // Անվտանգության գլխագրերը պետք են հատկապես HTML-ին. առանց դրանց
        // կայքի էջերը կարելի էր տեղադրել օտար iframe-ում
        staticFiles.serve(url.pathname, res, req.method, securityHeaders)
        return
      }
      sendJson(res, 404, { code: 'NOT_FOUND', message: 'Չի գտնվել' }, {}, securityHeaders)
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.status, { code: error.code, message: error.message, details: error.details }, {}, securityHeaders)
        return
      }
      console.error('[HTTP] Չնախատեսված սխալ', error)
      // Սերվերի ներքին սխալը հաճախորդին չի նկարագրվում. ստեկը կարող է բացահայտել
      // ֆայլերի ճանապարհներ, գրադարանների տարբերակներ և հարցումների կառուցվածքը։
      // Մանրամասները երևում են միայն հստակ NODE_ENV=development ռեժիմում։
      sendJson(
        res,
        500,
        {
          code: 'INTERNAL_ERROR',
          message: 'Սերվերի ներքին սխալ',
          details: isDevelopment ? String(error) : undefined,
        },
        {},
        securityHeaders,
      )
    }
  })
}
