import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'

/**
 * Անվտանգության աուդիտի (2026-12-14) ուղղումների թեստեր՝ ելքի ժամանակ token-ի
 * չեղարկումը, պրոքսիի հետևում (բոլորը 127.0.0.1) IP-սահմանի չկիրառումը և
 * արգելափակման գրառումը մատյանում։
 */
const SUPER_PASSWORD = 'SuperSecret123'

const silent = async <T>(work: () => Promise<T>): Promise<T> => {
  const originalLog = console.log
  console.log = () => {}
  try {
    return await work()
  } finally {
    console.log = originalLog
  }
}

interface Running {
  baseUrl: string
  close: () => Promise<void>
}

const start = async (databaseFile: string, trustProxy: boolean): Promise<Running> => {
  const created = await silent(() =>
    createApp({
      ...APP_CONFIG,
      databaseFile,
      jwtSecret: 'audit-secret',
      clientDistDir: '/nonexistent',
      trustProxy,
      superAdmin: { username: 'superadmin', password: SUPER_PASSWORD },
    }),
  )
  await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
  const port = (created.server.address() as AddressInfo).port
  return {
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    close: () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve()))),
  }
}

const call = async <T = any>(
  baseUrl: string,
  method: string,
  path: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: T }> => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text) as T) : (undefined as T) }
}

const workDir = mkdtempSync(join(tmpdir(), 'asue-audit-'))
const dbFile = join(workDir, 'audit.db')
let app: Running

before(async () => {
  app = await start(dbFile, true)
})

after(async () => {
  await app.close()
  rmSync(workDir, { recursive: true, force: true })
})

const login = async (baseUrl: string, ip: string) => {
  const result = await call(baseUrl, 'POST', '/auth/login', {
    body: { username: 'superadmin', password: SUPER_PASSWORD },
    headers: { 'X-Forwarded-For': ip },
  })
  assert.equal(result.status, 200)
  return result.body.token as string
}

describe('Ելքը չեղարկում է token-ը սերվերում', () => {
  it('ելքից հետո նույն token-ը այլևս չի աշխատում, իսկ մյուս սարքինը՝ աշխատում է', async () => {
    const token = await login(app.baseUrl, '10.1.0.1')
    const otherDevice = await login(app.baseUrl, '10.1.0.2')
    assert.equal((await call(app.baseUrl, 'GET', '/auth/me', { token })).status, 200)

    const loggedOut = await call(app.baseUrl, 'POST', '/auth/logout', { token })
    assert.ok(loggedOut.status === 200 || loggedOut.status === 204, `ելքը ձախողվեց՝ ${loggedOut.status}`)

    assert.equal((await call(app.baseUrl, 'GET', '/auth/me', { token })).status, 401, 'ելքից հետո token-ը փակ է')
    assert.equal((await call(app.baseUrl, 'GET', '/auth/me', { token: otherDevice })).status, 200, 'ուրիշ սարքը մնում է')
  })

  it('չեղարկումը պահպանվում է սերվերի վերագործարկումից հետո', async () => {
    const token = await login(app.baseUrl, '10.1.0.3')
    await call(app.baseUrl, 'POST', '/auth/logout', { token })
    await app.close()
    app = await start(dbFile, true)
    assert.equal((await call(app.baseUrl, 'GET', '/auth/me', { token })).status, 401)
  })

  it('ելքը առանց token-ի մերժվում է', async () => {
    assert.equal((await call(app.baseUrl, 'POST', '/auth/logout')).status, 401)
  })
})

describe('Պրոքսիի հետևում (բոլորը 127.0.0.1) IP-սահմանը ամբողջ կայքը չի փակում', () => {
  it('60 սխալ մուտք տարբեր անուններով 127.0.0.1-ից չի արգելափակում ճիշտ մուտքը', async () => {
    // TRUST_PROXY=false. բոլոր այցելուները երևում են որպես պրոքսիի հասցե
    const proxied = await start(':memory:', false)
    try {
      for (let index = 0; index < 60; index += 1) {
        const result = await call(proxied.baseUrl, 'POST', '/auth/login', {
          body: { username: `nobody${index}`, password: 'wrong-password' },
        })
        assert.equal(result.status, 401, `${index}-րդ փորձը`)
      }
      const real = await call(proxied.baseUrl, 'POST', '/auth/login', {
        body: { username: 'superadmin', password: SUPER_PASSWORD },
      })
      assert.equal(real.status, 200, 'իսկական օգտատերը պետք է կարողանա մուտք գործել')
    } finally {
      await proxied.close()
    }
  })
})

describe('Արգելափակումը գրվում է մատյանում', () => {
  it('սահմանը անցնելիս console.warn-ով գրվում է IP-ն և մուտքանունը, առանց գաղտնաբառի', async () => {
    const warnings: string[] = []
    const originalWarn = console.warn
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '))
    try {
      for (let index = 0; index < 12; index += 1) {
        await call(app.baseUrl, 'POST', '/auth/login', {
          body: { username: 'victim.user', password: 'Secret-Guess-42' },
          headers: { 'X-Forwarded-For': '10.9.9.9' },
        })
      }
    } finally {
      console.warn = originalWarn
    }
    const line = warnings.find((text) => text.includes('victim.user'))
    assert.ok(line, `արգելափակման գրառում չկա. ${JSON.stringify(warnings)}`)
    assert.ok(line.includes('10.9.9.9'))
    assert.ok(!warnings.some((text) => text.includes('Secret-Guess-42')), 'գաղտնաբառը չպետք է գրվի')
  })
})
