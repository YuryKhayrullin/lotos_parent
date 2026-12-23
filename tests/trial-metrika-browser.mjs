import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const parentOrigin = 'https://parent.sportclublotos.ru'
const localParent = 'http://127.0.0.1:3193'
const crmOrigin = 'https://crm.example.test'
const automatic = process.argv.includes('--automatic')
const landing = '/select-city?source=yandex_maps&yclid=1234567890123456&utm_source=yandex&token=private'
const events = (page) => page.evaluate(() => window.testEvents)
const goals = (items) => items.filter((event) => Array.isArray(event) && event[1] === 'reachGoal')
let requests = 0
let failRequest = false

const crm = createServer(async (req, res) => {
  for await (const _chunk of req) {
    /* Drain the request. */
  }
  const path = new URL(req.url, crmOrigin).pathname
  res.setHeader('content-type', 'application/json')
  if (path === '/api/parent/booking/trial-request') {
    requests++
    await new Promise((resolve) => setTimeout(resolve, 200))
    if (failRequest) {
      res.statusCode = 503
      return res.end(JSON.stringify({ error: 'Ошибка тестовой CRM' }))
    }
    return res.end(JSON.stringify({ success: true }))
  }
  if (req.headers.cookie?.includes('lotos_parent.session_token=test-only')) {
    if (path === '/api/parent/auth/get-session')
      return res.end(JSON.stringify({ user: { id: 'test-user', name: 'Тест' } }))
    if (path === '/api/parent/children') return res.end(JSON.stringify({ children: [] }))
  }
  if (path !== '/api/parent/booking/v2/catalog') {
    res.statusCode = 401
    return res.end(JSON.stringify({ code: 'UNAUTHORIZED', error: 'Требуется вход' }))
  }
  res.end(
    JSON.stringify({
      schemaVersion: 2,
      generatedAt: new Date().toISOString(),
      cities: ['Москва'],
      nextCursor: null,
      branches: [
        {
          id: 'test-branch',
          name: 'Fitzal Азовский',
          city: 'Москва',
          address: 'Азовская улица 24 к3',
          timeZone: 'Europe/Moscow',
          metro: 'Севастопольская',
          photoUrl: null,
          arrivalText: null,
          bookingEnabled: true,
          offers: [
            {
              category: 'swimming',
              title: 'Плавание',
              published: true,
              trialPriceMinor: null,
              currency: 'RUB',
              minAgeMonths: null,
              maxAgeMonths: null,
              conditions: '',
            },
          ],
        },
      ],
    }),
  )
})
crm.listen(0, '127.0.0.1')
await once(crm, 'listening')

// Test the production gate with a local app and CRM. Neither the browser nor Next sends remote requests.
const preload = `
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin === ${JSON.stringify(crmOrigin)}) {
      return originalFetch(new URL(url.pathname + url.search, 'http://127.0.0.1:${crm.address().port}'), options);
    }
    if (url.hostname !== '127.0.0.1') throw Error('Remote request blocked by the test');
    return originalFetch(input, options);
  };
`
const child = spawn(
  process.execPath,
  [
    '--import',
    'data:text/javascript,' + encodeURIComponent(preload),
    'node_modules/next/dist/bin/next',
    'start',
    '--hostname',
    '127.0.0.1',
    '--port',
    '3193',
  ],
  {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      APP_ENV: 'production',
      APP_URL: parentOrigin,
      VERCEL: '0',
      LOCAL_CRM_API: '0',
      TRUSTED_PROXY: 'caddy',
      CRM_API_URL: crmOrigin,
      CRM_GATEWAY_SECRET: randomBytes(32).toString('hex'),
      TRIAL_REQUEST_CONSENT_VERSION: 'yandex-maps-v1',
      TRIAL_REQUEST_CONSENT_URL: parentOrigin + '/legal/trial-consent/yandex-maps-v1',
      YANDEX_METRIKA_ID: '115256144',
      YANDEX_METRIKA_AUTOMATIC: automatic ? '1' : '0',
      NEXT_TELEMETRY_DISABLED: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
)
let logs = ''
for (const stream of [child.stdout, child.stderr])
  stream.on('data', (data) => {
    logs = (logs + data).slice(-2000)
  })

let browser
try {
  for (let attempt = 0; ; attempt++) {
    if (
      await fetch(localParent + '/login').then(
        (r) => r.ok,
        () => false,
      )
    )
      break
    if (attempt === 99 || child.exitCode !== null) throw new Error('Parent test app failed to start. ' + logs)
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  process.env.PLAYWRIGHT_BROWSERS_PATH ??= fileURLToPath(
    new URL('../../lotos_crm/.tools/playwright', import.meta.url),
  )
  const { chromium } = await import('@playwright/test')
  browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND'] })
  for (const mode of automatic ? ['working', 'blocked', 'pending', 'refused'] : ['inactive', 'granted']) {
    const tracking = mode === 'working' || mode === 'granted'
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    let tagRequests = 0
    let releaseTag
    const pendingTag = new Promise((resolve) => {
      releaseTag = resolve
    })
    await context.addInitScript(() => {
      window.testEvents = []
      document.addEventListener('click', (event) => {
        if (event.target.closest('a[href^="tel:"]')) {
          window.testEvents.push('dial')
          event.preventDefault()
        }
      })
    })
    await context.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === parentOrigin) {
        const response = await route.fetch({
          url: localParent + url.pathname + url.search,
          maxRedirects: 0,
          headers: { ...request.headers(), host: url.host, 'x-lotos-client-ip': '127.0.0.1' },
        })
        return route.fulfill({ response })
      }
      if (url.origin === 'https://mc.yandex.ru' && url.pathname === '/metrika/tag.js') {
        tagRequests++
        if (mode === 'pending') await pendingTag
        if (mode === 'blocked') return route.abort('blockedbyclient')
        assert.equal(url.searchParams.get('id'), '115256144')
        return route.fulfill({
          contentType: 'text/javascript',
          body: 'window.ym = (...args) => window.testEvents.push(args)',
        })
      }
      return route.abort('blockedbyclient')
    })

    if (mode === 'granted') {
      await page.goto(parentOrigin + '/legal/cookies')
      await page.evaluate(() => localStorage.setItem('lotos.metrika-consent.v1', 'granted'))
    }
    const response = await page.goto(parentOrigin + landing)
    assert.match(
      response.headers()['content-security-policy'],
      /connect-src 'self' https:\/\/mc\.yandex\.ru;/,
    )
    assert.equal(await page.getByRole('dialog').count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Настройки cookies' }).count(), 0)
    assert.equal(await page.getByRole('complementary', { name: 'Уведомление о cookies' }).count(), 0)
    if (tracking || mode === 'refused') {
      await page.waitForFunction(() => window.testEvents.some((e) => e[1] === 'hit'))
    }
    if (mode === 'refused') {
      await page.getByRole('button', { name: 'Отключить аналитику' }).click()
      assert.equal((await events(page)).at(-1)[1], 'destruct')
      assert.equal(await page.evaluate(() => localStorage.getItem('lotos.metrika-consent.v1')), 'denied')
      await page.reload()
    }
    if (mode === 'inactive' || mode === 'refused') {
      await page.getByText('Аналитика в этом браузере отключена.', { exact: false }).waitFor()
      assert.deepEqual(await events(page), [])
    }
    assert.deepEqual(goals(await events(page)), [])
    await page.getByLabel('Город').selectOption('Москва')
    assert.match(page.url(), /yclid=1234567890123456&utm_source=yandex/)

    async function openForm() {
      await page.getByRole('button', { name: /Fitzal Азовский/ }).click()
      await page.getByRole('button', { name: 'Начальное плавание', exact: true }).click()
      await page.getByRole('heading', { name: 'Заявка на пробное' }).waitFor()
    }
    async function fillForm() {
      await page.getByLabel('Имя', { exact: true }).fill('Тест')
      await page.getByLabel('Телефон', { exact: false }).fill('9990000000')
      await page.getByRole('checkbox', { name: /для ответа на заявку/ }).check()
    }
    const button = page.getByRole('button', { name: 'Позвонить в клуб' })
    await openForm()
    const before = requests
    if (mode === 'working') {
      assert.equal(await button.isDisabled(), true)
      await fillForm()
      await page.getByLabel('Имя', { exact: true }).fill('123')
      await button.click()
      await page.getByText('Введите имя.', { exact: true }).waitFor()
      await page.getByLabel('Имя', { exact: true }).fill('Тест')
      await page.getByLabel('Телефон', { exact: false }).fill('99')
      await button.click()
      await page.getByText('Введите 10 цифр номера после +7.', { exact: true }).waitFor()
      assert.equal(requests, before)
      assert.deepEqual(
        (await events(page)).filter((e) => e[1] === 'hit').map((e) => e[2]),
        [parentOrigin + landing.replace('&token=private', '')],
      )
      await fillForm()
      failRequest = true
      await button.click()
      await page.getByText('Ошибка тестовой CRM').waitFor()
      assert.deepEqual(goals(await events(page)), [])
      failRequest = false
    } else await fillForm()

    assert.deepEqual(goals(await events(page)), [])
    await button.dblclick()
    await page.getByText('Заявка сохранена').waitFor()
    assert.equal(requests, before + (mode === 'working' ? 2 : 1))
    const goal = [115256144, 'reachGoal', 'booking_call_click']
    assert.deepEqual((await events(page)).slice(tracking ? -2 : -1), tracking ? [goal, 'dial'] : ['dial'])
    assert.equal(tagRequests, mode === 'inactive' ? 0 : 1)

    if (mode === 'working') {
      await page.evaluate(() =>
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
      )
      assert.deepEqual(goals(await events(page)), [goal])
      await page.getByRole('button', { name: 'Закрыть форму' }).click()
      await openForm()
      await fillForm()
      await page.getByLabel('Имя', { exact: true }).fill('Вторая заявка')
      await button.click()
      await page.getByText('Заявка сохранена').waitFor()
      assert.deepEqual(goals(await events(page)), [goal, goal])
      await page.getByRole('button', { name: 'Закрыть форму' }).click()
      await openForm()
      await fillForm()
      await button.evaluate((element) => element.click())
      await page.getByText('Заявка сохранена').waitFor()
      assert.deepEqual(goals(await events(page)), [goal, goal])
      await page.reload()
      await page.waitForFunction(() => window.testEvents.some((e) => e[1] === 'hit'))
      assert.deepEqual(goals(await events(page)), [])
      await page.getByRole('link', { name: 'Политика конфиденциальности' }).click()
      await page.waitForFunction(() => window.testEvents.some((e) => e[1] === 'destruct'))
      assert.match(page.url(), /\/legal\/privacy\?source=yandex_maps$/)
      const notice = page.getByRole('complementary', { name: 'Уведомление о cookies' })
      assert.equal(await notice.count(), 0)
      await page.getByRole('link', { name: 'Ко входу в кабинет' }).click()
      await page.waitForURL('**/login')
      await page
        .getByRole('navigation', { name: 'Конфиденциальность и условия' })
        .getByRole('link', { name: 'Политика конфиденциальности' })
        .click()
      await notice.waitFor()
      assert.equal(tagRequests, 2)
      await context.addCookies([
        { name: 'lotos_parent.session_token', value: 'test-only', url: parentOrigin },
      ])
      const privateResponse = await page.goto(parentOrigin + '/subscription')
      assert.equal(privateResponse.status(), 200)
      assert.match(page.url(), /\/subscription$/)
      assert.doesNotMatch(privateResponse.headers()['content-security-policy'], /mc\.yandex\.ru/)
      assert.equal(tagRequests, 2)
    }
    releaseTag()
    if (mode === 'pending') {
      await page.waitForFunction(() => window.testEvents.some((e) => e[1] === 'hit'))
      assert.deepEqual(goals(await events(page)), [])
    }
    await context.close()
    console.log(`Trial Metrika passed (${mode})`)
  }
} finally {
  await browser?.close()
  child.kill('SIGTERM')
  await new Promise((resolve) => crm.close(resolve))
}
