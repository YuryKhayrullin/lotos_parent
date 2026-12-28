'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ArrowUpRight, CreditCard } from 'lucide-react'
import { Card, Eyebrow } from '@/components/ui/portal-ui'
import { requestJson } from '@/lib/api-client'
import { lessonCount, money, type Child } from '@/lib/contracts'
import type { CheckoutCatalog, CheckoutOrder, CheckoutPlan } from '@/lib/response-contracts'

const button = 'rounded-xl bg-cyan-800 px-2 py-2 text-sm font-semibold text-white disabled:opacity-50'

const labels: Record<CheckoutOrder['status'], string> = {
  pending: 'Ожидает оплаты',
  review: 'Оплата подтверждена. Клуб проверяет начисление занятий.',
  succeeded: 'Абонемент оплачен',
  canceled: 'Платёж отменён',
}

function submit(endpoint: string, payload: unknown, signal?: AbortSignal) {
  return requestJson<{ order: CheckoutOrder }>(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
}

export function OnlineCheckout({ child, refresh }: { child: Child; refresh?: () => void }) {
  const endpoint = '/api/parent/children/' + encodeURIComponent(child.id) + '/checkout'
  const returned = useSearchParams().get('checkout')
  const [catalog, setCatalog] = useState<CheckoutCatalog | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const activeRequest = useRef<AbortController | null>(null)
  const refreshedOrder = useRef<string | null>(null)
  const attempted = useRef<{ revision: string; requestId: string } | null>(null)
  const paymentOrder = catalog?.order
  const [selectedRevision, setSelectedRevision] = useState<string | null>(null)
  const options = catalog?.options ?? []
  const plan = catalog?.plan ?? options[0]
  const selected = options.find((item) => item.revision === selectedRevision)
  const hasOpenOrder = paymentOrder?.status === 'pending' || paymentOrder?.status === 'review'

  const refreshPaidOrder = useCallback(
    (order: CheckoutOrder) => {
      if (order.status === 'succeeded' && !order.test && refreshedOrder.current !== order.id) {
        refreshedOrder.current = order.id
        refresh?.()
      }
    },
    [refresh],
  )

  useEffect(() => () => activeRequest.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    setLoading(true)
    async function load() {
      let loaded = false
      try {
        const validReturn = returned && /^[a-f0-9-]{36}$/i.test(returned) ? returned : null
        const url = endpoint + (validReturn ? '?checkout=' + encodeURIComponent(validReturn) : '')
        const options = { signal: controller.signal }
        const data = await requestJson<CheckoutCatalog>(url, options)
        if (controller.signal.aborted) return
        loaded = true
        setCatalog(data)
        setSelectedRevision((current) =>
          data.options.some((item) => item.revision === current) ? current : null,
        )

        const order = data.order
        if (!order) return
        refreshPaidOrder(order)
        if (order.id !== validReturn) return
        if (order.status !== 'pending' || order.needsReview) return

        // A bank redirect can arrive before YooKassa confirms the payment.
        let updated = order
        for (let check = 0; check < 4; check++) {
          if (check > 0) {
            await new Promise<void>((resolve) => {
              timer = setTimeout(resolve, 3000)
            })
            if (controller.signal.aborted) return
          }
          const result = await submit(endpoint, { action: 'sync', orderId: order.id }, controller.signal)
          if (controller.signal.aborted) return
          updated = result.order
          setCatalog({ ...data, order: updated })
          if (updated.status !== 'pending' || updated.needsReview) break
        }
        refreshPaidOrder(updated)
        if (updated.status === 'succeeded' || updated.status === 'canceled') {
          const refreshed = await requestJson<CheckoutCatalog>(url, options)
          if (!controller.signal.aborted) setCatalog(refreshed)
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          if (!loaded) setCatalog(null)
          setError(cause instanceof Error ? cause.message : 'Не удалось загрузить онлайн-оплату')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [endpoint, returned, refreshPaidOrder, revision])

  async function update(payload: unknown, redirect = false) {
    if (activeRequest.current || loading) return
    const controller = new AbortController()
    activeRequest.current = controller
    setBusy(true)
    setError('')
    try {
      const { order } = await submit(endpoint, payload, controller.signal)
      if (controller.signal.aborted) return
      attempted.current = null
      setCatalog((current) => current && { ...current, order })
      if (redirect) {
        setSelectedRevision(null)
        if (order.status === 'pending' && order.confirmationUrl) window.location.assign(order.confirmationUrl)
      }
      refreshPaidOrder(order)
      if (order.status === 'succeeded' || order.status === 'canceled') setRevision((value) => value + 1)
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Не удалось проверить оплату')
        if (redirect) setSelectedRevision(null)
        setRevision((value) => value + 1)
      }
    } finally {
      activeRequest.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function purchase() {
    if (!selected || activeRequest.current || loading) return
    const previous = attempted.current
    const requestId = previous?.revision === selected.revision ? previous.requestId : crypto.randomUUID()
    attempted.current = { revision: selected.revision, requestId }
    void update({ action: 'create', ...attempted.current }, true)
  }

  const showResult = paymentOrder?.id === returned || Boolean(error) || (!plan && !catalog?.blocked)
  return (
    <Card className="min-w-0 bg-linear-to-br from-white to-cyan-50">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-cyan-800 text-white">
          <CreditCard size={22} />
        </span>
        <div className="min-w-0">
          <Eyebrow>Онлайн-оплата · ЮKassa</Eyebrow>
          <h2 className="mt-1 break-words text-xl font-semibold tracking-tight">{child.name}</h2>
        </div>
      </div>
      <p className="mt-3 text-sm text-slate-600">
        {child.branchName} · {lessonCount(child.lessonsPerWeek)} в неделю
      </p>
      {catalog?.demo && (
        <p className="mt-3 text-sm text-amber-800">Локальная имитация. Деньги не списываются.</p>
      )}
      {catalog?.test && (
        <p className="mt-3 text-sm text-amber-800">Тестовый режим. Занятия не начисляются.</p>
      )}
      {paymentOrder && (hasOpenOrder || showResult) && (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-semibold" role="status">
            {paymentOrder.needsReview
              ? 'Клуб проверяет статус заказа'
              : paymentOrder.test && paymentOrder.status === 'succeeded'
                ? 'Тестовый платёж прошёл'
                : paymentOrder.status === 'pending' && paymentOrder.id === returned
                  ? 'Ожидаем подтверждения ЮKassa'
                  : labels[paymentOrder.status]}
          </p>
          <p className="text-sm text-[var(--color-muted)]">
            {paymentOrder.title} · {money(paymentOrder.amountMinor)}
          </p>
          {hasOpenOrder && !paymentOrder.needsReview && (
            <div className="flex flex-wrap gap-2">
              {paymentOrder.confirmationUrl && !loading && !busy && (
                <a className={button} href={paymentOrder.confirmationUrl}>
                  Продолжить оплату
                </a>
              )}
              <button
                type="button"
                className={button}
                disabled={busy || loading}
                onClick={() => void update({ action: 'sync', orderId: paymentOrder.id })}
              >
                {busy || loading ? 'Проверяем статус…' : 'Проверить статус'}
              </button>
            </div>
          )}
        </div>
      )}
      {catalog?.blocked && (
        <p className="mt-3 text-sm">Для ребёнка уже открыт другой заказ. Уточните статус в клубе.</p>
      )}
      {loading && !catalog && (
        <p role="status" className="mt-5 text-sm">
          Загружаем абонемент…
        </p>
      )}
      {catalog && !catalog.blocked && !hasOpenOrder && (
        <div className="mt-5 space-y-4">
          {showResult && paymentOrder?.status === 'succeeded' && plan && (
            <p className="text-sm font-semibold text-slate-600">Купить ещё один абонемент</p>
          )}
          {selected ? (
            <PackageChoice
              options={options}
              selected={selected}
              busy={busy || loading}
              onSelect={setSelectedRevision}
              close={() => setSelectedRevision(null)}
              purchase={purchase}
            />
          ) : plan ? (
            <div className="rounded-2xl border border-cyan-100 bg-white p-4">
              <p className="break-words font-semibold">{plan.title}</p>
              <p className="mt-1 text-sm text-slate-600">
                {lessonCount(plan.lessons)} · {plan.validityDays} дн. · {money(plan.amountMinor)}
              </p>
              <button
                type="button"
                disabled={busy || loading}
                onClick={() => {
                  setError('')
                  setSelectedRevision(plan.revision)
                }}
                className={button + ' mt-4 min-h-12 w-full hover:bg-cyan-900'}
              >
                Оплатить
              </button>
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              {child.status !== 'active'
                ? 'Для возобновления занятий обратитесь в клуб.'
                : 'Сейчас онлайн-оплата недоступна. Уточните условия продления в клубе.'}
            </p>
          )}
          {selected && (
            <p className="text-xs leading-5 text-slate-600">
              {catalog.test || catalog.demo
                ? 'Тестовый платёж'
                : 'Выберите банк в ЮKassa и подтвердите оплату через СБП'}
            </p>
          )}
        </div>
      )}
      {error && (
        <div className="mt-3 text-sm">
          <p role="alert" className="text-rose-700">
            {error}
          </p>
          <button
            type="button"
            className="mt-2 font-semibold text-cyan-800"
            disabled={loading || busy}
            onClick={() => {
              setError('')
              setRevision((value) => value + 1)
            }}
          >
            Обновить данные
          </button>
        </div>
      )}
    </Card>
  )
}

function PackageChoice({
  options,
  selected,
  busy,
  onSelect,
  close,
  purchase,
}: {
  options: CheckoutPlan[]
  selected: CheckoutPlan
  busy: boolean
  onSelect: (revision: string) => void
  close: () => void
  purchase: () => void
}) {
  const directions = [...new Set(options.map((item) => item.category))]
  const packages = options.filter((item) => item.category === selected.category)
  const choiceStyle = (active: boolean) =>
    'min-h-12 rounded-xl border p-3 text-left text-sm font-semibold disabled:opacity-60 ' +
    (active
      ? 'border-cyan-700 bg-cyan-50 text-cyan-950 ring-1 ring-cyan-700'
      : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-600')

  return (
    <div className="space-y-5">
      <fieldset disabled={busy}>
        <legend className="mb-2 font-semibold">Тип занятия</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {directions.map((category) => {
            const choices = options.filter((item) => item.category === category)
            const next = choices.find((item) => item.lessons === selected.lessons) ?? choices[0]
            return (
              <button
                key={category}
                type="button"
                aria-pressed={category === selected.category}
                className={choiceStyle(category === selected.category)}
                onClick={() => onSelect(next.revision)}
              >
                {next.title}
              </button>
            )
          })}
        </div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend className="mb-2 font-semibold">Количество занятий</legend>
        <div className="grid grid-cols-3 gap-2">
          {packages.map((item) => (
            <button
              type="button"
              key={item.revision}
              className={choiceStyle(selected === item)}
              aria-pressed={selected === item}
              onClick={() => onSelect(item.revision)}
            >
              <span className="block text-lg">{item.lessons}</span>
              <span className="block text-xs font-medium">{item.lessonsPerWeek} в неделю</span>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="rounded-2xl bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2" aria-live="polite">
          <span className="text-sm text-slate-600">
            {lessonCount(selected.lessons)} · {selected.validityDays} дн.
          </span>
          <strong className="text-xl tabular-nums">{money(selected.amountMinor)}</strong>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={purchase}
          className={
            button + ' mt-4 flex min-h-12 w-full items-center justify-center gap-2 hover:bg-cyan-900'
          }
        >
          {busy ? 'Создаём заказ…' : 'Оплатить · ' + money(selected.amountMinor).replace(' ₽', '\u00a0₽')}
          <ArrowUpRight size={18} className="hidden shrink-0 sm:block" aria-hidden />
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={close}
          className="mt-2 min-h-10 w-full text-sm font-semibold text-cyan-800"
        >
          Назад
        </button>
      </div>
    </div>
  )
}
