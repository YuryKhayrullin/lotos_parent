'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronLeft, CreditCard, X } from 'lucide-react'
import { SwimmingDirectionButton } from '@/components/ui/swimming-direction-button'
import { money } from '@/lib/contracts'
import type { CheckoutOffer } from '@/lib/response-contracts'

export const checkoutButton =
  'rounded-xl bg-cyan-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50'

const categories = {
  swimming: 'Начальное плавание',
  synchronized_swimming: 'Синхронное плавание',
} as const
const plural = new Intl.PluralRules('ru')
const lessonCount = (count: number) => {
  const form = plural.select(count)
  return count + (form === 'one' ? ' занятие' : form === 'few' ? ' занятия' : ' занятий')
}

export function TariffDialog({
  branchName,
  offers,
  busy,
  error,
  close,
  purchase,
}: {
  branchName: string
  offers: CheckoutOffer[]
  busy: boolean
  error: string
  close: () => void
  purchase: (offer: CheckoutOffer) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const noteId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const lastDirection = useRef<HTMLButtonElement>(null)
  const [category, setCategory] = useState<CheckoutOffer['category'] | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const visible = offers.filter((offer) => offer.category === category)
  const selected = visible.find((offer) => offer.id === selectedId && offer.canPurchase)
  const limited = visible.some((offer) => !offer.canPurchase)

  useEffect(() => {
    const element = dialog.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    element?.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      element?.close()
      document.body.style.overflow = previousOverflow
      opener?.focus()
    }
  }, [])

  useEffect(() => {
    if (category) {
      if (dialog.current) dialog.current.scrollTop = 0
      heading.current?.focus({ preventScroll: true })
    } else {
      lastDirection.current?.focus()
    }
  }, [category])

  return (
    <dialog
      ref={dialog}
      data-trial-entry=""
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) close()
      }}
      className="portal-dialog portal-scrollbar fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-3xl border-0 p-0 shadow-[var(--shadow-float)]"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (selected && !busy) purchase(selected)
        }}
      >
        <header className="flex items-start justify-between gap-4 bg-white p-5 sm:p-6">
          <div>
            {category && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setCategory(null)}
                className="-ml-1 flex min-h-9 items-center gap-1 rounded-lg text-sm font-medium text-[var(--trial-tint)]"
              >
                <ChevronLeft size={18} aria-hidden="true" /> Направления
              </button>
            )}
            <h2
              id={titleId}
              ref={heading}
              tabIndex={-1}
              className="break-words text-2xl leading-tight font-bold tracking-tight focus:outline-none"
            >
              {category ? categories[category] : 'Выберите абонемент'}
            </h2>
            <p className="mt-2 text-sm text-[var(--trial-secondary)]">{branchName}</p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            aria-label="Закрыть окно"
            className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--trial-fill)] text-[var(--trial-secondary)] hover:bg-[var(--trial-tint-soft)] disabled:opacity-50"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div hidden={!!category} className="p-5 sm:p-6">
          <p className="mb-2 text-sm font-semibold">Направление</p>
          <div className="divide-y divide-[var(--trial-border)] overflow-hidden rounded-[1.125rem] bg-white">
            {(Object.keys(categories) as CheckoutOffer['category'][]).map((value) => {
              const options = offers.filter((offer) => offer.category === value)
              if (!options.length) return null
              const minimum = options.reduce((min, offer) =>
                Number(offer.amountMinor) < Number(min.amountMinor) ? offer : min,
              )
              return (
                <SwimmingDirectionButton
                  key={value}
                  title={categories[value]}
                  onClick={(event) => {
                    lastDirection.current = event.currentTarget
                    setSelectedId('')
                    setCategory(value)
                  }}
                >
                  <span className="mt-1 block text-sm text-[var(--trial-secondary)]">
                    {options.length > 1 ? 'от ' : ''}
                    {money(minimum.amountMinor)}
                  </span>
                </SwimmingDirectionButton>
              )
            })}
          </div>
        </div>
        {category && (
          <div className="space-y-4 p-5 sm:p-6">
            <fieldset disabled={busy} aria-describedby={limited ? noteId : undefined}>
              <legend className="mb-2 text-sm font-semibold">Пакет занятий</legend>
              <div className="grid gap-2">
                {visible.map((offer) => (
                  <label
                    key={offer.id}
                    className="flex gap-3 rounded-2xl border border-[var(--trial-border)] bg-white p-4 has-checked:border-[var(--trial-tint)] has-checked:bg-[var(--trial-tint-soft)] has-disabled:bg-slate-50"
                  >
                    <input
                      type="radio"
                      name="tariff"
                      value={offer.id}
                      checked={selected?.id === offer.id}
                      disabled={!offer.canPurchase}
                      onChange={() => setSelectedId(offer.id)}
                      className="mt-1 size-4 shrink-0 accent-[var(--trial-tint)]"
                    />
                    <span className="grid flex-1 gap-1">
                      <span className="text-lg font-bold tabular">{money(offer.amountMinor)}</span>
                      <span className="text-sm font-semibold">{offer.title}</span>
                      <span className="text-xs text-[var(--color-muted)]">
                        {lessonCount(offer.lessons)} · {offer.lessonsPerWeek} в неделю · {offer.validityDays}{' '}
                        дн.
                      </span>
                      {!offer.canPurchase && (
                        <span className="text-xs text-[var(--color-muted)]">По согласованию с клубом</span>
                      )}
                    </span>
                    <CreditCard size={18} className="shrink-0 text-[var(--trial-tint)]" aria-hidden="true" />
                  </label>
                ))}
              </div>
              {limited && (
                <p id={noteId} className="mt-3 text-sm text-[var(--color-muted)]">
                  Купить онлайн можно абонемент по текущему плану ребёнка. Изменение направления или частоты
                  согласуйте с клубом.
                </p>
              )}
            </fieldset>
            {error && (
              <p role="alert" className="text-sm text-rose-700">
                {error}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!selected || busy}
                className="min-h-12 w-full rounded-xl bg-[var(--trial-tint)] px-4 py-2 text-sm font-semibold text-white hover:bg-[#004e9e] disabled:opacity-50"
              >
                {busy
                  ? 'Создаём заказ…'
                  : selected
                    ? 'К оплате · ' + money(selected.amountMinor)
                    : 'Перейти к оплате'}
              </button>
            </div>
          </div>
        )}
      </form>
    </dialog>
  )
}
