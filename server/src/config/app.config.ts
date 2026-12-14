import { resolve } from 'node:path'

const readNumber = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const readList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

const isProduction = process.env.NODE_ENV === 'production'

/**
 * Թույլատրելի CORS հասցեները։ Production-ում «*»-ը թույլ է տալիս **ցանկացած**
 * կայքից API հարցումներ կատարել, ուստի այն անտեսվում է և մատյանում նախազգուշացում
 * է տպվում։ Առանձին frontend-ի դեպքում նշեք կոնկրետ հասցեներ CORS_ORIGINS-ով։
 */
const corsOrigins = (() => {
  const origins = readList(process.env.CORS_ORIGINS)
  if (isProduction && origins.includes('*')) {
    console.warn('[Config] CORS_ORIGINS-ում «*»-ը production-ում անթույլատրելի է և անտեսվում է։ Նշեք կոնկրետ հասցեներ։')
    return origins.filter((origin) => origin !== '*')
  }
  return origins
})()

export const APP_CONFIG = {
  port: readNumber(process.env.PORT, 4000),
  host: process.env.HOST ?? '0.0.0.0',
  isProduction,
  /** Սխալի մանրամասները հաճախորդին ուղարկվում են միայն այս ռեժիմում։ */
  isDevelopment: process.env.NODE_ENV === 'development',
  /** true, եթե սերվերը աշխատում է reverse proxy-ի (nginx) հետևում և պետք է վստահել X-Forwarded-For-ին։ */
  trustProxy: process.env.TRUST_PROXY === 'true',
  databaseFile: resolve(process.env.DATABASE_FILE ?? './data/schedule.db'),
  jwtSecret: process.env.JWT_SECRET ?? '',
  jwtTtlSeconds: readNumber(process.env.JWT_TTL_SECONDS, 60 * 60 * 12),
  corsOrigins,
  clientDistDir: resolve(process.env.CLIENT_DIST_DIR ?? '../dist'),
  apiPrefix: '/api/v1',
  maxBodyBytes: 20 * 1024 * 1024,
  superAdmin: {
    username: process.env.SUPER_ADMIN_USERNAME ?? 'superadmin',
    password: process.env.SUPER_ADMIN_PASSWORD ?? '',
  },
} as const
