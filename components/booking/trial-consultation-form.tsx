import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { CheckCircle2, Phone } from 'lucide-react'
import { trackBookingCallClick } from '@/lib/analytics/metrika'
import { requestJson } from '@/lib/api-client'
import type { BookingCategory } from '@/lib/booking-v2'
import { legalOperator } from '@/lib/legal/operator'
import { trialPhone, type TrialRequestConsent } from '@/lib/trial-request'

export function TrialConsultationForm({
  branchId,
  category,
  consent,
  requestKeys,
}: {
  branchId: string
  category: BookingCategory
  consent: TrialRequestConsent
  requestKeys: Map<string, string>
}) {
  const consentId = useId()
  const [acceptedConsentVersion, setAcceptedConsentVersion] = useState<string>()
  const [phone, setPhone] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const submitting = useRef(false)
  const callActivated = useRef(false)
  const dialLink = useRef<HTMLAnchorElement>(null)
  const consentAccepted = acceptedConsentVersion === consent.version

  function changePhone(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const { formatted, prefixLength } = trialPhone(input.value)
    const digitsBefore = Math.max(
      0,
      input.value.slice(0, input.selectionStart ?? input.value.length).replace(/[^0-9]/g, '').length -
        prefixLength,
    )
    const caret = Array.from(formatted.matchAll(/[0-9]/g))[digitsBefore - 1]?.index
    setPhone(formatted)
    requestAnimationFrame(() => {
      if (document.activeElement === input) {
        const position = digitsBefore === 0 ? 0 : caret === undefined ? formatted.length : caret + 1
        input.setSelectionRange(position, position)
      }
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const userActivatedCall = callActivated.current
    callActivated.current = false
    if (!consentAccepted || submitting.current || sent) return
    const form = event.currentTarget
    const nameInput = form.elements.namedItem('firstName') as HTMLInputElement
    const firstName = nameInput.value.trim()
    if (!/\p{L}/u.test(firstName) || /\p{C}/u.test(firstName) || firstName.length > 100) {
      setError('Введите имя.')
      nameInput.focus()
      return
    }
    const national = trialPhone(phone).national
    if (national.length !== 10) {
      setError('Введите 10 цифр номера после +7.')
      form.querySelector<HTMLInputElement>('input[name="phone"]')?.focus()
      return
    }
    const data = {
      source: 'yandex_maps',
      branchId,
      category,
      firstName,
      phone: '+7' + national,
      consentVersion: consent.version,
      consentAccepted,
    }
    const payload = JSON.stringify(data)
    const requestKey = requestKeys.get(payload) ?? crypto.randomUUID()
    requestKeys.set(payload, requestKey)
    submitting.current = true
    setPending(true)
    setError('')
    try {
      await requestJson('/api/parent/booking/trial-request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...data, requestKey }),
      })
    } catch (failure) {
      submitting.current = false
      setPending(false)
      setError(failure instanceof Error ? failure.message : 'Не удалось сохранить заявку. Повторите попытку.')
      return
    }

    if (!form.isConnected) return
    if (dialLink.current && userActivatedCall) await trackBookingCallClick()
    if (!form.isConnected) return
    const link = dialLink.current
    setPending(false)
    setSent(true)
    link?.click()
  }

  if (sent) {
    return (
      <div className="space-y-3 rounded-2xl bg-white p-4">
        <div role="status">
          <CheckCircle2 className="mb-2 size-6 text-emerald-600" aria-hidden="true" />
          <p className="text-lg font-semibold">Заявка сохранена</p>
        </div>
        <a
          href={legalOperator.phoneHref}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--trial-tint)] px-4 text-sm font-semibold text-white hover:bg-[#004e9e]"
        >
          <Phone className="size-4" aria-hidden="true" />
          Позвонить в клуб
        </a>
      </div>
    )
  }

  return (
    <form
      aria-busy={pending}
      className="ym-disable-submit ym-hide-content space-y-3"
      onSubmit={(event) => void submit(event)}
    >
      <label className="block text-sm font-medium text-[var(--trial-ink)]">
        Имя
        <input
          name="firstName"
          type="text"
          autoComplete="given-name"
          maxLength={100}
          required
          className="ym-disable-keys mt-1.5 block min-h-11 w-full rounded-xl border border-[var(--trial-border)] bg-white px-3 text-base font-normal"
        />
      </label>
      <label className="block text-sm font-medium text-[var(--trial-ink)]">
        Телефон
        <span className="mt-1.5 flex items-center gap-2 rounded-xl border border-[var(--trial-border)] bg-white px-3 focus-within:ring-2 focus-within:ring-[var(--trial-tint)]">
          <span className="shrink-0 border-r border-[var(--trial-border)] pr-2 text-base" aria-hidden="true">
            +7
          </span>
          <input
            name="phone"
            type="tel"
            autoComplete="tel-national"
            value={phone}
            onChange={changePhone}
            placeholder="(___) ___-__-__"
            className="ym-disable-keys min-h-11 w-full min-w-0 bg-transparent text-base font-normal focus:outline-none focus-visible:shadow-none"
            required
          />
        </span>
      </label>
      <div className="rounded-xl border border-[var(--trial-border)] bg-white px-3">
        <label
          htmlFor={consentId}
          className="flex min-h-11 cursor-pointer items-start gap-3 py-3 text-sm font-medium leading-5 text-[var(--trial-ink)]"
        >
          <input
            id={consentId}
            type="checkbox"
            name="consent"
            required
            checked={consentAccepted}
            onChange={(event) =>
              setAcceptedConsentVersion(event.currentTarget.checked ? consent.version : undefined)
            }
            className="size-5 shrink-0 cursor-pointer accent-[var(--trial-tint)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--trial-tint)]"
          />
          <span>Я даю согласие на обработку персональных данных для ответа на заявку</span>
        </label>
        <a
          href={consent.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center pl-8 text-sm text-[var(--trial-tint)] underline underline-offset-2"
        >
          Прочитать согласие
        </a>
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!consentAccepted || pending}
        onClick={(event) => {
          if (!event.nativeEvent.isTrusted) return
          callActivated.current = true
          // Native validation can cancel the submit event for this click.
          window.setTimeout(() => {
            callActivated.current = false
          }, 0)
        }}
        className="mt-1 min-h-12 w-full rounded-xl bg-[var(--trial-tint)] px-4 text-center text-sm font-semibold text-white enabled:hover:bg-[#004e9e] disabled:bg-[var(--trial-fill)] disabled:text-[var(--trial-secondary)]"
      >
        {pending ? 'Сохраняем заявку…' : 'Позвонить в клуб'}
      </button>
      <a ref={dialLink} href={legalOperator.phoneHref} hidden />
    </form>
  )
}
