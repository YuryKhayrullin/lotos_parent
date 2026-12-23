import assert from 'node:assert/strict'
import test from 'node:test'
import {
  metrikaOrigin,
  trialMetrikaUrl,
  syncTrialMetrika,
  trackBookingCallClick,
} from '../lib/analytics/metrika'
import { productionMetrikaId } from '../lib/server/config'

const id = 115256144
const landing = `${metrikaOrigin}/select-city?source=yandex_maps`

test('the configured counter is only enabled on the designated production deployment', () => {
  const production = {
    APP_ENV: 'production',
    NODE_ENV: 'production',
    APP_URL: metrikaOrigin,
    YANDEX_METRIKA_ID: String(id),
    VERCEL: '1',
    VERCEL_ENV: 'production',
  }
  assert.equal(productionMetrikaId(production), id)
  for (const overrides of [
    { NODE_ENV: 'development' },
    { APP_ENV: 'test' },
    { APP_ENV: 'staging' },
    { VERCEL_ENV: 'preview' },
    { APP_URL: 'https://staging.example.test' },
    { YANDEX_METRIKA_ID: '' },
    { YANDEX_METRIKA_ID: '12345' },
  ])
    assert.equal(productionMetrikaId({ ...production, ...overrides }), undefined)
})

test('only the trial route and its campaign query parameters are reported', () => {
  const query = new URLSearchParams({
    source: 'yandex_maps',
    yclid: '1234567890123456',
    utm_source: 'yandex',
    utm_medium: 'cpc',
    utm_campaign: '717833585',
    utm_content: 'maps',
    utm_term: 'плавание',
    token: 'private',
    q: 'private',
    city: 'Москва',
  })
  const url = new URL(trialMetrikaUrl('/select-city', query)!)
  assert.deepEqual([...url.searchParams], [...query].slice(0, 7))
  for (const path of ['/', '/login', '/subscription', '/documents', '/select-city/branches', '/book/test']) {
    assert.equal(trialMetrikaUrl(path, query), null)
  }
  query.set('utm_term', 'test@example.test')
  query.set('utm_content', '+7 (999) 000-00-00')
  query.append('utm_campaign', 'duplicate')
  const cleaned = new URL(trialMetrikaUrl('/select-city', query)!)
  for (const key of ['utm_term', 'utm_content', 'utm_campaign'])
    assert.equal(cleaned.searchParams.has(key), false)
  query.append('source', 'invalid')
  assert.equal(trialMetrikaUrl('/select-city', query), null)
})

test('loads once, drops pending goals on exit and reports only active visits', async (t) => {
  let script: HTMLScriptElement | undefined
  let scripts = 0
  const calls = t.mock.fn<NonNullable<Window['ym']>>()
  const browser = { location: new URL(landing), ym: calls }
  const document = {
    referrer: 'https://yandex.ru/maps/?token=private#private',
    createElement: () => ({}),
    querySelector: () => null,
    head: {
      append: (value: HTMLScriptElement) => {
        script = value
        scripts++
      },
    },
  }
  Object.assign(globalThis, { window: browser, document })
  t.after(() => {
    syncTrialMetrika(undefined, null, false)
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'document')
  })

  syncTrialMetrika(undefined, landing, true)
  await trackBookingCallClick()
  assert.equal(scripts, 0)
  syncTrialMetrika(id, landing, true)
  const pendingGoal = trackBookingCallClick()
  assert.equal(scripts, 1)
  assert.equal(calls.mock.callCount(), 0)
  browser.location = new URL('/subscription', metrikaOrigin)
  syncTrialMetrika(id, null, true)
  assert.equal(script?.src, `https://mc.yandex.ru/metrika/tag.js?id=${id}`)
  script?.onload?.call(script, new Event('load'))
  await pendingGoal
  assert.equal(calls.mock.callCount(), 0)

  browser.location = new URL(landing + '&q=private')
  syncTrialMetrika(id, landing, true)
  syncTrialMetrika(id, landing, true)
  assert.equal(scripts, 1)
  assert.equal(calls.mock.callCount(), 2)
  assert.deepEqual(calls.mock.calls[1].arguments, [
    id,
    'hit',
    landing,
    {
      referer: 'https://yandex.ru',
      title: 'Пробное занятие LOTOS',
    },
  ])
  await trackBookingCallClick()
  assert.deepEqual(calls.mock.calls[2].arguments, [id, 'reachGoal', 'booking_call_click'])

  const next = landing + '&utm_source=yandex'
  browser.location = new URL(next)
  syncTrialMetrika(id, next, true)
  assert.deepEqual(calls.mock.calls[3].arguments, [
    id,
    'hit',
    next,
    {
      referer: landing,
      title: 'Пробное занятие LOTOS',
    },
  ])
  browser.location = new URL('/login', metrikaOrigin)
  await trackBookingCallClick()
  syncTrialMetrika(id, null, true)
  assert.deepEqual(calls.mock.calls[4].arguments, [id, 'destruct'])
  syncTrialMetrika(id, null, true)
  assert.equal(calls.mock.callCount(), 5)

  browser.location = new URL(landing)
  syncTrialMetrika(id, landing, true)
  assert.equal(calls.mock.callCount(), 7)
  syncTrialMetrika(id, landing, false)
  assert.deepEqual(calls.mock.calls[7].arguments, [id, 'destruct'])
  await trackBookingCallClick()
  syncTrialMetrika(id, landing, true)
  assert.equal(calls.mock.calls[8].arguments[1], 'init')
  assert.equal(calls.mock.callCount(), 9)
  calls.mock.mockImplementation(() => {
    throw new Error('SDK unavailable')
  })
  await assert.doesNotReject(trackBookingCallClick)
})
