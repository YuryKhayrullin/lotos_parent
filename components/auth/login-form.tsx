'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight } from 'lucide-react'
import { LegalLinks } from '@/components/legal/legal-links'
import { Brand } from '@/components/ui/brand'
import { PasswordInput } from '@/components/ui/password-input'
import { requestJson } from '@/lib/api-client'

type Identity = { id: string; name: string }

export function LoginForm() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  return (
    <main className="flex min-h-[calc(100dvh-4rem)] items-center justify-center bg-[var(--color-canvas)] px-4 py-6">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-xl shadow-slate-900/5 sm:p-8">
        <Brand />
        <div className="mt-5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Вход в кабинет</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">Доступ выдаёт администратор клуба.</p>
        </div>

        <form
          className="mt-4 space-y-3"
          onSubmit={async (event) => {
            event.preventDefault()
            setBusy(true)
            setError('')
            try {
              await requestJson<{ user: Identity }>('/api/auth/sign-in/email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
              })
              router.replace('/')
              router.refresh()
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : 'Не удалось войти.')
            } finally {
              setBusy(false)
            }
          }}
        >
          <label className="block text-sm font-medium text-slate-700">
            Email
            <input
              required
              type="email"
              autoComplete="username"
              inputMode="email"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-normal text-slate-900"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Пароль
            <PasswordInput
              required
              autoComplete="current-password"
              maxLength={200}
              value={password}
              disabled={busy}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <div className="text-right">
            <Link
              href="/forgot-password"
              className="inline-flex min-h-10 items-center text-sm font-semibold text-cyan-700"
            >
              Забыли пароль?
            </Link>
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-5 font-semibold text-white shadow-lg shadow-cyan-700/15 transition-colors hover:bg-cyan-800 disabled:opacity-50"
          >
            {busy ? 'Входим…' : 'Открыть кабинет'}
            {!busy && <ArrowRight size={18} />}
          </button>
        </form>

        <LegalLinks />
      </section>
    </main>
  )
}
