'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Card } from '@/components/ui/portal-ui'
import { PortalScreen } from '@/components/portal/portal-screen'
import { usePortal } from '@/components/portal/portal-provider'
import { requestJson } from '@/lib/api-client'
import { certificateByteLimit, encodeCertificate } from '@/lib/absence-notices'
import {
  childDocumentsPath,
  documentKinds,
  type ChildDocument,
  type ChildDocuments,
  type DocumentKind,
} from '@/lib/child-documents'
import { dateLabel, localDay } from '@/lib/contracts'

const field = 'mt-1 block w-full rounded-lg border border-slate-300 p-2 text-sm'
const button =
  'inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-3 text-sm font-medium disabled:opacity-50'
const post = (body: unknown, signal: AbortSignal): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
  signal,
})

function DocumentDates({
  issuedOn,
  validUntil,
  onIssued,
  onValid,
}: {
  issuedOn: string
  validUntil: string
  onIssued: (value: string) => void
  onValid: (value: string) => void
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">
        Дата выдачи
        <input
          type="date"
          value={issuedOn}
          onChange={(event) => onIssued(event.target.value)}
          className={field}
        />
      </label>
      <label className="text-sm">
        Действует до
        <input
          type="date"
          min={issuedOn || undefined}
          value={validUntil}
          onChange={(event) => onValid(event.target.value)}
          className={field}
        />
      </label>
    </div>
  )
}

function Archive({ childId, timeZone }: { childId: string; timeZone: string }) {
  const url = childDocumentsPath(childId)
  const [results, setResults] = useState<ChildDocuments | null>(null)
  const [filter, setFilter] = useState('')
  const [revision, refresh] = useState(0)
  const [kind, setKind] = useState<DocumentKind>('pool')
  const [issuedOn, setIssued] = useState('')
  const [validUntil, setValid] = useState('')
  const [editing, setEditing] = useState<{ id: string; issued: string; valid: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const uploadId = useRef<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const query = filter ? '?kind=' + filter : ''
  const today = localDay(timeZone)

  useEffect(() => {
    const controller = new AbortController()
    requestJson<ChildDocuments>(url + query, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResults(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Не удалось загрузить справки.')
      })
    return () => controller.abort()
  }, [url, query, revision])

  useEffect(() => () => request.current?.abort(), [])

  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await work(controller.signal)
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(reason instanceof Error ? reason.message : 'Операцию не удалось выполнить.')
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const file = new FormData(form).get('certificate')
    if (!(file instanceof File) || !file.size || file.size > certificateByteLimit) {
      setError('Приложите непустой файл размером до 3 МиБ.')
      return
    }
    uploadId.current ??= crypto.randomUUID()
    const requestId = uploadId.current
    void run(async (signal) => {
      const fileBase64 = await encodeCertificate(file)
      await requestJson<ChildDocument>(
        url,
        post(
          {
            requestId,
            kind,
            issuedOn: issuedOn || null,
            validUntil: validUntil || null,
            fileName: file.name,
            fileBase64,
          },
          signal,
        ),
      )
      if (signal.aborted) return
      form.reset()
      uploadId.current = null
      setMessage('Справка сохранена.')
      setFilter('')
      refresh((value) => value + 1)
    })
  }

  function update(id: string, action: 'dates' | 'remove') {
    const body =
      action === 'dates' && editing
        ? { issuedOn: editing.issued || null, validUntil: editing.valid || null }
        : {}
    void run(async (signal) => {
      await requestJson(url + '/' + encodeURIComponent(id) + '/' + action, post(body, signal))
      setEditing(null)
      setMessage(action === 'dates' ? 'Даты обновлены.' : 'Справка удалена из архива.')
      refresh((value) => value + 1)
    })
  }

  function nextPage() {
    if (!results?.nextCursor) return
    const suffix = (query ? query + '&' : '?') + 'cursor=' + encodeURIComponent(results.nextCursor)
    void run(async (signal) => {
      const more = await requestJson<ChildDocuments>(url + suffix, { signal })
      setResults({ ...more, items: [...results.items, ...more.items] })
    })
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
      <Card>
        <h2 className="text-xl font-semibold">Архив справок</h2>
        {results?.enabled && (
          <>
            <label className="mt-4 block text-sm">
              Вид справки
              <select
                value={filter}
                disabled={busy}
                className={field}
                onChange={(event) => {
                  setResults({ enabled: true, items: [], nextCursor: null })
                  setEditing(null)
                  setFilter(event.target.value)
                }}
              >
                <option value="">Все виды</option>
                {Object.entries(documentKinds).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <ul className="mt-4 divide-y divide-slate-200">
              {results.items.map((row) => (
                <li key={row.id} className="space-y-2 py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">{documentKinds[row.kind]}</p>
                    <span className="text-xs text-slate-600">
                      {row.extension.toUpperCase()} · {Math.ceil(row.sizeBytes / 1024)} КиБ
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    Добавлена {dateLabel(row.createdAt.slice(0, 10))}
                    {row.source === 'email' && ' по почте'}
                  </p>
                  {row.issuedOn && <p className="text-sm">Выдана {dateLabel(row.issuedOn)}</p>}
                  {row.validUntil && (
                    <p className={row.validUntil < today ? 'text-sm text-rose-700' : 'text-sm'}>
                      {row.validUntil < today ? 'Срок истёк' : 'Действует до'} {dateLabel(row.validUntil)}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <a className={button} href={url + '/' + row.id + '/download'}>
                      Скачать
                    </a>
                    {row.canEdit && (
                      <>
                        <button
                          type="button"
                          className={button}
                          disabled={busy}
                          onClick={() =>
                            setEditing({
                              id: row.id,
                              issued: row.issuedOn ?? '',
                              valid: row.validUntil ?? '',
                            })
                          }
                        >
                          Изменить даты
                        </button>
                        <button
                          type="button"
                          className={button}
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm('Удалить эту справку из архива ребёнка?'))
                              update(row.id, 'remove')
                          }}
                        >
                          Удалить
                        </button>
                      </>
                    )}
                  </div>
                  {editing?.id === row.id && (
                    <form
                      className="space-y-2"
                      onSubmit={(event) => {
                        event.preventDefault()
                        update(row.id, 'dates')
                      }}
                    >
                      <DocumentDates
                        issuedOn={editing.issued}
                        validUntil={editing.valid}
                        onIssued={(issued) => setEditing({ ...editing, issued })}
                        onValid={(valid) => setEditing({ ...editing, valid })}
                      />
                      <div className="flex gap-2">
                        <button className={button} disabled={busy}>
                          Сохранить
                        </button>
                        <button className={button} type="button" onClick={() => setEditing(null)}>
                          Отмена
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            {!results.items.length && <p className="mt-3 text-sm text-slate-600">Справок пока нет.</p>}
            {results.nextCursor && (
              <button className={button} type="button" disabled={busy} onClick={nextPage}>
                Показать ещё
              </button>
            )}
          </>
        )}
        {results && !results.enabled && <p className="mt-3 text-sm">Архив справок пока недоступен.</p>}
        {!results && !error && (
          <p role="status" className="mt-3 text-sm">
            Загружаем справки…
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-rose-700">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="mt-3 text-sm text-emerald-700">
            {message}
          </p>
        )}
        {!results && error && (
          <button
            className={button}
            type="button"
            onClick={() => {
              setError('')
              refresh((value) => value + 1)
            }}
          >
            Повторить
          </button>
        )}
      </Card>
      {results?.enabled && (
        <Card>
          <h2 className="text-xl font-semibold">Добавить справку</h2>
          <form
            onSubmit={submit}
            onChange={() => {
              uploadId.current = null
            }}
            className="mt-4"
          >
            <fieldset disabled={busy} className="space-y-4">
              <label className="block text-sm">
                Вид документа
                <select
                  value={kind}
                  onChange={(event) => setKind(event.target.value as DocumentKind)}
                  className={field}
                >
                  {Object.entries(documentKinds).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <DocumentDates
                issuedOn={issuedOn}
                validUntil={validUntil}
                onIssued={setIssued}
                onValid={setValid}
              />
              <label className="block text-sm">
                Файл PDF, JPEG или PNG до 3 МиБ
                <input
                  required
                  name="certificate"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  className={field}
                />
              </label>
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-cyan-900 px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                Сохранить в архив
              </button>
            </fieldset>
          </form>
        </Card>
      )}
    </div>
  )
}

export function ChildDocumentsView() {
  const { selectedChild, selectedId } = usePortal()
  return (
    <PortalScreen>
      {selectedChild && <Archive key={selectedId} childId={selectedId} timeZone={selectedChild.timeZone} />}
    </PortalScreen>
  )
}
