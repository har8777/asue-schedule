import assert from 'node:assert/strict'
import { request as httpRequest, type ServerResponse } from 'node:http'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { after, before, describe, it } from 'node:test'
import { createApp } from '../src/app.ts'
import { APP_CONFIG } from '../src/config/app.config.ts'
import { pickEncoding } from '../src/core/http/compression.ts'
import { StaticFiles } from '../src/core/http/static-files.ts'
import { RateLimiter } from '../src/core/security/rate-limiter.ts'

/**
 * 2026-12-14-ի անվտանգության և արագության ուղղումների թեստեր՝
 * գաղտնաբառը փոխելիս հին սեսիաների փակումը, մուտքի IP-սահմանը, անանուն
 * հարցման մարմնի չափը, սխալ URL-ը, սեղմումը (gzip/brotli)։
 */
const SUPER_PASSWORD = 'SuperSecret123'
const USER_PASSWORD = 'UserPass1234'

let baseUrl = ''
let port = 0
let close: () => Promise<void> = async () => undefined

const silent = async <T>(work: () => Promise<T>): Promise<T> => {
  const originalLog = console.log
  console.log = () => {}
  try {
    return await work()
  } finally {
    console.log = originalLog
  }
}

const api = async <T = any>(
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

/** Ցածր մակարդակի հարցում՝ առանց fetch-ի ավտոմատ ապասեղմման։ */
const raw = (
  path: string,
  headers: Record<string, string> = {},
  method = 'GET',
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }> =>
  new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }))
    })
    req.on('error', reject)
    req.end()
  })

const login = async (username: string, password: string, ip = '10.0.0.1') => {
  const result = await api('POST', '/auth/login', {
    body: { username, password },
    headers: { 'X-Forwarded-For': ip },
  })
  assert.equal(result.status, 200, `Մուտքը ձախողվեց ${username}-ի համար`)
  return result.body.token as string
}

let superToken = ''

before(async () => {
  const created = await silent(() =>
    createApp({
      ...APP_CONFIG,
      databaseFile: ':memory:',
      jwtSecret: 'test-secret',
      clientDistDir: '/nonexistent',
      trustProxy: true,
      superAdmin: { username: 'superadmin', password: SUPER_PASSWORD },
    }),
  )
  await new Promise<void>((resolve) => created.server.listen(0, '127.0.0.1', resolve))
  port = (created.server.address() as AddressInfo).port
  baseUrl = `http://127.0.0.1:${port}/api/v1`
  close = () => new Promise((resolve) => created.server.close(() => (created.db.close(), resolve())))
  superToken = await login('superadmin', SUPER_PASSWORD)
})

after(async () => {
  await close()
})

describe('Գաղտնաբառը փոխելիս հին սեսիաները փակվում են', () => {
  it('իր գաղտնաբառը փոխողը ստանում է նոր token, իսկ հինը դադարում է աշխատել', async () => {
    const created = await api('POST', '/users', {
      token: superToken,
      body: { username: 'self.changer', displayName: 'Self', password: USER_PASSWORD, role: 'ADMIN', facultyId: 'finance' },
    })
    assert.equal(created.status, 201)
    const oldToken = await login('self.changer', USER_PASSWORD)
    // Ուրիշ սարքում բացված սեսիա
    const otherDevice = await login('self.changer', USER_PASSWORD, '10.0.0.2')

    const changed = await api('POST', '/auth/change-password', {
      token: oldToken,
      body: { currentPassword: USER_PASSWORD, newPassword: 'NewUserPass5678' },
    })
    assert.equal(changed.status, 200)
    assert.ok(changed.body?.token, 'պատասխանում պետք է լինի նոր token')

    assert.equal((await api('GET', '/auth/me', { token: oldToken })).status, 401, 'հին token-ը փակվում է')
    assert.equal((await api('GET', '/auth/me', { token: otherDevice })).status, 401, 'ուրիշ սարքի սեսիան էլ')
    assert.equal((await api('GET', '/auth/me', { token: changed.body.token })).status, 200, 'նոր token-ը աշխատում է')
  })

  it('ադմինի կողմից գաղտնաբառը վերակայելիս օգտատիրոջ սեսիաները փակվում են', async () => {
    const created = await api('POST', '/users', {
      token: superToken,
      body: { username: 'reset.target', displayName: 'Reset', password: USER_PASSWORD, role: 'ADMIN', facultyId: 'finance' },
    })
    assert.equal(created.status, 201)
    const userToken = await login('reset.target', USER_PASSWORD)
    assert.equal((await api('GET', '/auth/me', { token: userToken })).status, 200)

    const updated = await api('PATCH', `/users/${created.body.id}`, {
      token: superToken,
      body: { password: 'ResetByAdmin999' },
    })
    assert.equal(updated.status, 200)
    assert.equal((await api('GET', '/auth/me', { token: userToken })).status, 401)
  })

  it('գաղտնաբառին չառնչվող փոփոխությունը սեսիան չի փակում', async () => {
    const created = await api('POST', '/users', {
      token: superToken,
      body: { username: 'rename.only', displayName: 'Before', password: USER_PASSWORD, role: 'ADMIN', facultyId: 'finance' },
    })
    const userToken = await login('rename.only', USER_PASSWORD)
    const updated = await api('PATCH', `/users/${created.body.id}`, { token: superToken, body: { displayName: 'After' } })
    assert.equal(updated.status, 200)
    assert.equal((await api('GET', '/auth/me', { token: userToken })).status, 200)
  })
})

describe('Մուտքի IP-սահման', () => {
  it('մեկ IP-ից տարբեր մուտքանուններով անհաջող փորձերը նույնպես սահմանափակվում են', async () => {
    const statuses: number[] = []
    for (let index = 0; index < 60; index++) {
      const result = await api('POST', '/auth/login', {
        body: { username: `nobody-${index}`, password: 'wrong-password' },
        headers: { 'X-Forwarded-For': '10.66.66.66' },
      })
      statuses.push(result.status)
    }
    assert.ok(statuses.includes(429), 'IP-ն պետք է արգելափակվի')
    assert.equal(statuses.filter((status) => status === 401).length, 50)
  })

  it('մեկ IP-ի արգելափակումը չի ազդում մյուս IP-ների վրա', async () => {
    const result = await api('POST', '/auth/login', {
      body: { username: 'nobody-else', password: 'wrong-password' },
      headers: { 'X-Forwarded-For': '10.77.77.77' },
    })
    assert.equal(result.status, 401)
  })

  it('սահմանափակիչի հիշողությունը չի աճում անսահման', () => {
    const limiter = new RateLimiter(5, 60_000, 100)
    for (let index = 0; index < 1_000; index++) limiter.consume(`key-${index}`)
    assert.ok(limiter.size <= 100, `պահված է ${limiter.size} բանալի`)
  })
})

describe('Հարցման մարմնի չափը', () => {
  it('անանուն հարցումը մեծ մարմնով մերժվում է 413-ով', async () => {
    const result = await api('POST', '/auth/login', {
      body: { username: 'x', password: 'y', padding: 'a'.repeat(200 * 1024) },
    })
    assert.equal(result.status, 413)
  })

  it('կեղծ token-ով հարցումը նույնպես սահմանափակվում է', async () => {
    const result = await api('POST', '/auth/login', {
      token: 'fake.token.value',
      body: { username: 'x', password: 'y', padding: 'a'.repeat(200 * 1024) },
    })
    assert.equal(result.status, 413)
  })

  it('մուտք գործածի մեծ մարմինը (օր.՝ ներմուծում) ընդունվում է', async () => {
    const result = await api('PUT', '/settings', {
      token: superToken,
      body: { padding: 'a'.repeat(200 * 1024) },
    })
    assert.notEqual(result.status, 413)
  })
})

describe('Սխալ URL', () => {
  it('ճանապարհի անվավեր %-հաջորդականությունը 500 չէ', async () => {
    const result = await raw('/api/v1/cohorts/%E0%A4%A/schedule')
    assert.ok(result.status >= 400 && result.status < 500, `ստացվեց ${result.status}`)
  })
})

describe('Սեղմում (gzip / brotli)', () => {
  it('Accept-Encoding-ից ընտրվում է ամենալավ թույլատրված ձևը', () => {
    assert.equal(pickEncoding('gzip, deflate, br'), 'br')
    assert.equal(pickEncoding('gzip'), 'gzip')
    assert.equal(pickEncoding('br;q=0, gzip'), 'gzip')
    assert.equal(pickEncoding('identity'), null)
    assert.equal(pickEncoding(undefined), null)
    assert.equal(pickEncoding('*'), 'gzip')
  })

  it('մեծ JSON պատասխանը սեղմվում է, ապասեղմվելուց հետո նույնն է', async () => {
    const plain = await raw('/api/v1/faculties', { 'Accept-Encoding': 'identity' })
    assert.equal(plain.headers['content-encoding'], undefined)
    const gz = await raw('/api/v1/faculties', { 'Accept-Encoding': 'gzip' })
    assert.equal(gz.headers['content-encoding'], 'gzip')
    assert.match(String(gz.headers.vary), /Accept-Encoding/)
    assert.ok(gz.body.length < plain.body.length / 2, `${gz.body.length} vs ${plain.body.length}`)
    assert.deepEqual(gunzipSync(gz.body), plain.body)
  })

  it('մուտքի պատասխանը (token) չի սեղմվում', async () => {
    const result = await new Promise<{ encoding: string | undefined }>((resolve, reject) => {
      const body = JSON.stringify({ username: 'superadmin', password: SUPER_PASSWORD })
      const req = httpRequest(
        {
          host: '127.0.0.1',
          port,
          path: '/api/v1/auth/login',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept-Encoding': 'gzip, br', 'X-Forwarded-For': '10.0.0.9' },
        },
        (res) => {
          res.resume()
          res.on('end', () => resolve({ encoding: res.headers['content-encoding'] }))
        },
      )
      req.on('error', reject)
      req.end(body)
    })
    assert.equal(result.encoding, undefined)
  })

  describe('ստատիկ ֆայլեր', () => {
    const createResponse = () => {
      const chunks: Buffer[] = []
      const state = { status: 0, headers: {} as Record<string, string> }
      const writable = new Writable({
        write(chunk, _encoding, callback) {
          chunks.push(Buffer.from(chunk))
          callback()
        },
      })
      const res = writable as unknown as ServerResponse
      ;(res as any).writeHead = (status: number, headers?: Record<string, string>) => {
        state.status = status
        state.headers = headers ?? {}
        return res
      }
      ;(res as any).headersSent = false
      return {
        res,
        state,
        finished: () => new Promise<void>((resolve) => writable.once('finish', () => resolve())),
        body: () => Buffer.concat(chunks),
      }
    }

    const script = `const value = ${JSON.stringify('ա'.repeat(4000))};\nconsole.log(value)\n`.repeat(4)

    const serve = async (files: StaticFiles, path: string, acceptEncoding?: string, method = 'GET') => {
      const response = createResponse()
      const finished = response.finished()
      files.serve(path, response.res, method, {}, acceptEncoding)
      await finished
      return response
    }

    it('JS-ը մատուցվում է brotli-ով կամ gzip-ով, իսկ PNG-ն՝ առանց սեղմման', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'asue-static-zip-'))
      try {
        writeFileSync(join(dir, 'index.html'), '<!doctype html><title>t</title>')
        writeFileSync(join(dir, 'app.js'), script)
        writeFileSync(join(dir, 'icon.png'), Buffer.alloc(4096, 7))
        const files = new StaticFiles(dir)

        const br = await serve(files, '/app.js', 'gzip, br')
        assert.equal(br.state.headers['Content-Encoding'], 'br')
        assert.match(br.state.headers.Vary, /Accept-Encoding/)
        assert.equal(br.state.headers['Content-Length'], String(br.body().length))
        assert.equal(brotliDecompressSync(br.body()).toString('utf8'), script)

        const gz = await serve(files, '/app.js', 'gzip')
        assert.equal(gz.state.headers['Content-Encoding'], 'gzip')
        assert.equal(gunzipSync(gz.body()).toString('utf8'), script)

        const plain = await serve(files, '/app.js')
        assert.equal(plain.state.headers['Content-Encoding'], undefined)
        assert.equal(plain.body().toString('utf8'), script)

        const png = await serve(files, '/icon.png', 'gzip, br')
        assert.equal(png.state.headers['Content-Encoding'], undefined)
        assert.equal(png.body().length, 4096)

        const head = await serve(files, '/app.js', 'gzip, br', 'HEAD')
        assert.equal(head.state.headers['Content-Encoding'], 'br')
        assert.equal(head.body().length, 0)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('ֆայլը փոխվելուց (նոր build) հետո քեշից հինը չի տրվում', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'asue-static-zip-fresh-'))
      try {
        writeFileSync(join(dir, 'index.html'), '<!doctype html><title>t</title>')
        writeFileSync(join(dir, 'app.js'), script)
        const files = new StaticFiles(dir)
        await serve(files, '/app.js', 'gzip')
        const changed = `${script}console.log('changed')\n`
        writeFileSync(join(dir, 'app.js'), changed)
        const again = await serve(files, '/app.js', 'gzip')
        assert.equal(gunzipSync(again.body()).toString('utf8'), changed)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
})
