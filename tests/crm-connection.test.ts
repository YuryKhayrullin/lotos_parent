import test from 'node:test'
import assert from 'node:assert/strict'
import { crmJson, crmReady, crmRequest, gatewaySignature } from '../lib/server/crm-api'
import { ApiError, isConnectionFailure } from '../lib/server/errors'
import { ConfigurationError } from '../lib/server/config'

test('an old CRM HTML response becomes a controlled service error', async (t) => {
  const settings = {
    APP_ENV: 'test',
    APP_URL: 'http://localhost:3100',
    CRM_API_URL: 'http://localhost:3002',
    CRM_GATEWAY_SECRET: 'a'.repeat(64),
  }
  const previous = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]))
  Object.assign(process.env, settings)
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('<html>Not found</html>', { status: 404 }),
  )
  await assert.rejects(
    crmJson('auth/get-session', new Headers()),
    (error: unknown) => error instanceof ApiError && error.status === 503 && isConnectionFailure(error),
  )
  fetch.mock.mockImplementation(async () => new Response('null'))
  await assert.rejects(crmJson('auth/get-session', new Headers()), ApiError)
  fetch.mock.mockImplementation(async () =>
    Response.json({ error: 'Нужен вход', code: 'UNAUTHORIZED' }, { status: 401 }),
  )
  await assert.rejects(
    crmJson('auth/get-session', new Headers()),
    (error: unknown) => error instanceof ApiError && error.status === 401 && !isConnectionFailure(error),
  )
  assert.equal(await crmReady(), true)
  fetch.mock.mockImplementation(
    async () => new Response('<html>Authentication required</html>', { status: 401 }),
  )
  await assert.rejects(crmReady(), (error: unknown) => error instanceof ApiError && error.status === 503)
  fetch.mock.mockImplementation(async () => Response.json({ error: 'Unavailable' }, { status: 401 }))
  assert.equal(await crmReady(), false)
  fetch.mock.mockImplementation(async () => Response.json({ user: { id: 'unexpected' } }))
  assert.equal(await crmReady(), false)
  fetch.mock.mockImplementation(async () => Response.json({ code: 'UNAVAILABLE' }, { status: 503 }))
  assert.equal(await crmReady(), false)
})

test('Caddy forwards signed mobile IPs for sign-in and checkout', async (t) => {
  const secret = 'a'.repeat(64)
  const settings = {
    APP_ENV: 'staging',
    APP_URL: 'https://parent.example.com',
    CRM_API_URL: 'https://crm.example.com',
    CRM_GATEWAY_SECRET: secret,
    VERCEL: '0',
    TRUSTED_PROXY: 'caddy',
  }
  const previous = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]))
  Object.assign(process.env, settings)
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  const fetch = t.mock.method(globalThis, 'fetch', async (url: URL, options: RequestInit) => {
    const headers = new Headers(options.headers)
    const ip = headers.get('x-lotos-parent-ip')
    assert.ok(ip)
    assert.equal(
      headers.get('x-lotos-parent-signature'),
      gatewaySignature(secret, headers.get('x-lotos-parent-time')!, 'POST', url.pathname, '', ip, '{}'),
    )
    return Response.json({ ip })
  })
  const auth = 'auth/sign-in/email'
  const checkout = 'children/child-id/checkout'
  const options = { method: 'POST', body: '{}' } as const
  for (const [path, ip] of [
    [auth, '192.0.2.10'],
    [checkout, '2001:db8::10'],
  ]) {
    const response = await crmRequest(
      path,
      new Headers({ 'x-lotos-client-ip': ip, 'x-forwarded-for': '203.0.113.15' }),
      options,
    )
    assert.deepEqual(await response.json(), { ip })
  }
  const unavailable = (error: unknown) => error instanceof ApiError && error.status === 503
  for (const ip of ['', '192.0.2.10, 203.0.113.15']) {
    await assert.rejects(
      crmRequest(auth, new Headers({ 'x-lotos-client-ip': ip, 'x-forwarded-for': '203.0.113.15' }), options),
      unavailable,
    )
  }
  const caddyHeaders = new Headers({ 'x-lotos-client-ip': '192.0.2.10' })
  delete process.env.TRUSTED_PROXY
  await assert.rejects(crmRequest(auth, caddyHeaders, options), unavailable)
  process.env.VERCEL = '1'
  process.env.TRUSTED_PROXY = 'caddy'
  await assert.rejects(crmRequest(auth, caddyHeaders, options), unavailable)
  assert.equal(fetch.mock.callCount(), 2)
  caddyHeaders.set('x-vercel-forwarded-for', '192.0.2.20')
  assert.deepEqual(await (await crmRequest(auth, caddyHeaders, options)).json(), { ip: '192.0.2.20' })
})

test('connection handling preserves unexpected programming errors', () => {
  assert.equal(isConnectionFailure(new ConfigurationError('missing setting')), true)
  assert.equal(isConnectionFailure(new TypeError('unexpected programming error')), false)
})
