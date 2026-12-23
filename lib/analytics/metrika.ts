export const metrikaOrigin = 'https://parent.sportclublotos.ru'
export const metrikaConsentKey = 'lotos.metrika-consent.v1'

const attributionKeys = [
  'source',
  'yclid',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
]

const counterOptions = {
  defer: true,
  clickmap: false,
  trackLinks: false,
  trackHash: false,
  accurateTrackBounce: false,
  ecommerce: false,
  webvisor: false,
  disableFormAnalytics: true,
  disableYtm: true,
  sendTitle: false,
  ssr: true,
}

type MetrikaCommand =
  | [id: number, method: 'init', options: typeof counterOptions & { url: string; referrer: string }]
  | [id: number, method: 'hit', url: string, options: { referer: string; title: string }]
  | [id: number, method: 'reachGoal', goal: 'booking_call_click']
  | [id: number, method: 'destruct']

type Metrika = {
  (...command: MetrikaCommand): void
  a?: MetrikaCommand[]
  l?: number
}

declare global {
  interface Window {
    ym?: Metrika
  }
}

type Visit = {
  id: number
  url: string
  initialized: boolean
}

let visit: Visit | undefined
let lastHit: string | null = null
let scriptLoading: Promise<void> | undefined
let scriptLoaded = false

export function isTrialMetrikaRoute(pathname: string, params: Pick<URLSearchParams, 'getAll'>): boolean {
  const source = params.getAll('source')
  // This is the existing trial entry point. Yandex identifies the placement from the campaign tags.
  return pathname === '/select-city' && source.length === 1 && source[0] === 'yandex_maps'
}

export function trialMetrikaUrl(pathname: string, params: Pick<URLSearchParams, 'getAll'>): string | null {
  if (!isTrialMetrikaRoute(pathname, params)) return null

  const url = new URL(pathname, metrikaOrigin)
  for (const key of attributionKeys) {
    const [value, ...duplicates] = params.getAll(key)
    if (!value || duplicates.length || !/^[\p{L}\p{M}\p{N}_.~+ :|,()-]{1,250}$/u.test(value)) continue
    // Exclude formatted phone numbers and plain Russian numbers from campaign labels.
    if (
      key !== 'yclid' &&
      /(?:\+\d[ ().-]*|\d[ ().-]+)(?:\d[ ().-]*){9,}|(?:^|\D)[78]\d{10}(?!\d)/.test(value)
    )
      continue
    url.searchParams.set(key, value)
  }
  return url.href
}

function send(...command: MetrikaCommand) {
  try {
    window.ym?.(...command)
  } catch {
    // An unavailable analytics service must never interrupt the trial request or call.
  }
}

function currentTrialUrl() {
  return trialMetrikaUrl(window.location.pathname, new URLSearchParams(window.location.search))
}

function sendPageView(current: Visit) {
  if (!scriptLoaded || current.url !== currentTrialUrl()) return

  const referrer = document.referrer ? new URL(document.referrer) : null
  const referer = lastHit ?? (referrer && /^https?:$/.test(referrer.protocol) ? referrer.origin : '')
  if (!current.initialized) {
    send(current.id, 'init', { ...counterOptions, url: current.url, referrer: referer })
    current.initialized = true
  }
  if (lastHit !== current.url) {
    send(current.id, 'hit', current.url, { referer, title: 'Пробное занятие LOTOS' })
    lastHit = current.url
  }
}

export function syncTrialMetrika(id: number | undefined, url: string | null, allowed: boolean) {
  if (!allowed || !id || !url || window.location.origin !== metrikaOrigin) {
    if (visit?.initialized) send(visit.id, 'destruct')
    visit = undefined
    if (lastHit !== url) lastHit = null
    return
  }

  visit ??= { id, url, initialized: false }
  visit.url = url
  sendPageView(visit)

  if (scriptLoading) return
  if (!window.ym) {
    const queue: Metrika = (...command) => (queue.a ??= []).push(command)
    queue.l = Date.now()
    window.ym = queue
  }
  const script = document.createElement('script')
  script.nonce = document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce ?? ''
  script.async = true
  script.referrerPolicy = 'no-referrer'
  script.src = `https://mc.yandex.ru/metrika/tag.js?id=${id}`
  scriptLoading = new Promise((resolve) => {
    script.onload = () => {
      scriptLoaded = true
      if (visit) sendPageView(visit)
      resolve()
    }
    script.onerror = () => resolve()
  })
  document.head.append(script)
}

export async function trackBookingCallClick() {
  const current = visit
  const url = currentTrialUrl()
  if (!current || current.url !== url) return

  if (!current.initialized && scriptLoading) {
    // Let a script already loading finish, without holding the call indefinitely.
    let timeout: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      scriptLoading,
      new Promise<void>((resolve) => {
        timeout = setTimeout(resolve, 400)
      }),
    ])
    clearTimeout(timeout)
  }
  if (visit === current && current.initialized && lastHit === url && currentTrialUrl() === url) {
    send(current.id, 'reachGoal', 'booking_call_click')
  }
}
