'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Card, Eyebrow } from '@/components/ui/portal-ui'
import { requestJson } from '@/lib/api-client'
import { money } from '@/lib/contracts'
import type { CheckoutCatalog, CheckoutOffer, CheckoutOrder } from '@/lib/response-contracts'
import type { Child } from '@/lib/contracts'
import { TariffDialog, checkoutButton as button } from './tariff-dialog'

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

export function OnlineCheckout({ child, refresh }: { child: Child; refresh: () => void }) {
  const endpoint = '/api/parent/children/' + encodeURIComponent(child.id) + '/checkout'
  const returned = useSearchParams().get('checkout')
  const [catalog, setCatalog] = useState<CheckoutCatalog | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const activeRequest = useRef<AbortController | null>(null)
  const refreshedOrder = useRef<string | null>(null)
  const attempted = useRef<{ tariffId: string; revision: string; requestId: string } | null>(null)
  const paymentOrder = catalog?.order
  const [choosing, setChoosing] = useState(false)
  const offers: CheckoutOffer[] =
    catalog?.offers ??
    (catalog?.tariffs ?? []).map((tariff) => ({
      ...tariff,
      category: child.category === 'synchronized_swimming' ? 'synchronized_swimming' : 'swimming',
      lessonsPerWeek: child.lessonsPerWeek,
      canPurchase: true,
    }))
  const canPurchase = offers.some((offer) => offer.canPurchase)
  const hasOpenOrder = paymentOrder?.status === 'pending' || paymentOrder?.status === 'review'

  const refreshPaidOrder = useCallback(
    (order: CheckoutOrder) => {
      if (order.status === 'succeeded' && !order.test && refreshedOrder.current !== order.id) {
        refreshedOrder.current = order.id
        refresh()
      }
    },
    [refresh],
  )

  useEffect(() => () => activeRequest.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const validReturn = returned && /^[a-f0-9-]{36}$/i.test(returned) ? returned : null
        const url = endpoint + (validReturn ? '?checkout=' + encodeURIComponent(validReturn) : '')
        const options = { signal: controller.signal }
        const data = await requestJson<CheckoutCatalog>(url, options)
        if (controller.signal.aborted) return
        setCatalog(data)

        const order = data.order
        if (!order || order.id !== validReturn) return
        refreshPaidOrder(order)
        if (order.status !== 'pending' || order.needsReview) return

        const { order: updated } = await submit(
          endpoint,
          { action: 'sync', orderId: order.id },
          controller.signal,
        )
        if (controller.signal.aborted) return
        setCatalog({ ...data, order: updated })
        refreshPaidOrder(updated)
        if (updated.status === 'succeeded' || updated.status === 'canceled') {
          const refreshed = await requestJson<CheckoutCatalog>(url, options)
          if (!controller.signal.aborted) setCatalog(refreshed)
        }
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Не удалось загрузить онлайн-оплату')
      }
    }
    void load()
    return () => controller.abort()
  }, [endpoint, returned, refreshPaidOrder, revision])

  async function update(payload: unknown, redirect = false) {
    if (activeRequest.current) return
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
        setChoosing(false)
        if (order.status === 'pending' && order.confirmationUrl) window.location.assign(order.confirmationUrl)
      }
      refreshPaidOrder(order)
      if (order.status === 'succeeded' || order.status === 'canceled') setRevision((value) => value + 1)
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Не удалось проверить оплату')
        setRevision((value) => value + 1)
      }
    } finally {
      activeRequest.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function purchase(tariff: CheckoutOffer) {
    if (activeRequest.current) return
    const previous = attempted.current
    const requestId =
      previous?.tariffId === tariff.id && previous.revision === tariff.revision
        ? previous.requestId
        : crypto.randomUUID()
    attempted.current = { tariffId: tariff.id, revision: tariff.revision, requestId }
    void update({ action: 'create', ...attempted.current }, true)
  }

  const showDialog = choosing && !hasOpenOrder && offers.length > 0
  if (!offers.length && !paymentOrder && !catalog?.blocked && !error) return null
  return (
    <Card>
      <Eyebrow>Онлайн-оплата через ЮKassa</Eyebrow>
      {catalog?.demo && (
        <p className="mt-3 text-sm text-amber-800">Локальная имитация. Деньги не списываются.</p>
      )}
      {catalog?.test && (
        <p className="mt-3 text-sm text-amber-800">Тестовый режим. Занятия не начисляются.</p>
      )}
      {paymentOrder && (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-semibold" role="status">
            {paymentOrder.needsReview
              ? 'Клуб проверяет статус заказа'
              : paymentOrder.test && paymentOrder.status === 'succeeded'
                ? 'Тестовый платёж прошёл'
                : labels[paymentOrder.status]}
          </p>
          <p className="text-sm text-[var(--color-muted)]">
            {paymentOrder.title} · {money(paymentOrder.amountMinor)}
          </p>
          {hasOpenOrder && !paymentOrder.needsReview && (
            <div className="flex flex-wrap gap-2">
              {paymentOrder.confirmationUrl && (
                <a className={button} href={paymentOrder.confirmationUrl}>
                  Перейти к оплате
                </a>
              )}
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() => void update({ action: 'sync', orderId: paymentOrder.id })}
              >
                Проверить статус
              </button>
            </div>
          )}
        </div>
      )}
      {catalog?.blocked && (
        <p className="mt-3 text-sm">Для ребёнка уже открыт другой заказ. Уточните статус в клубе.</p>
      )}
      {!hasOpenOrder && offers.length > 0 && (
        <button
          type="button"
          className={button + ' mt-4'}
          onClick={() => {
            setError('')
            setChoosing(true)
          }}
        >
          {canPurchase ? (catalog?.test ? 'Тестовая оплата' : 'Оплатить') : 'Посмотреть тарифы'}
        </button>
      )}
      {showDialog && (
        <TariffDialog
          branchName={catalog?.branchName ?? child.branchName}
          offers={offers}
          busy={busy}
          error={error}
          purchase={purchase}
          close={() => setChoosing(false)}
        />
      )}
      {error && !showDialog && (
        <p role="alert" className="mt-3 text-sm text-rose-700">
          {error}
        </p>
      )}
    </Card>
  )
}
