'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { FileUp } from 'lucide-react'
import { requestJson } from '@/lib/api-client'
import {
  certificateByteLimit,
  encodeCertificate,
  type AbsenceNotices,
  type AbsenceEmailTicket,
} from '@/lib/absence-notices'
import { childDocumentsPath, documentKinds, type ChildDocuments } from '@/lib/child-documents'
import { dateLabel } from '@/lib/contracts'
import { Card } from '@/components/ui/portal-ui'

export function AbsenceNoticeForm({ childId, today }: { childId: string; today: string }) {
  const url = '/api/parent/children/' + encodeURIComponent(childId) + '/absence-notices'
  const [data, setData] = useState<AbsenceNotices | null>(null)
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [documentId, setDocumentId] = useState('')
  const [archive, setArchive] = useState<ChildDocuments | null>(null)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [ticket, setTicket] = useState<AbsenceEmailTicket | null>(null)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [revision, setRevision] = useState(0)
  const requestId = useRef<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const active = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void requestJson<AbsenceNotices>(url, { signal: controller.signal })
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setError('Не удалось загрузить уведомления клуба.')
      })
    return () => controller.abort()
  }, [url, revision])

  useEffect(() => () => active.current?.abort(), [])
  const archiveRequest = useRef<AbortController | null>(null)
  useEffect(() => () => archiveRequest.current?.abort(), [])

  async function loadArchive(cursor?: string) {
    archiveRequest.current?.abort()
    const controller = new AbortController()
    archiveRequest.current = controller
    setArchiveOpen(true)
    try {
      const next = await requestJson<ChildDocuments>(
        childDocumentsPath(childId) + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
        { signal: controller.signal },
      )
      if (!controller.signal.aborted)
        setArchive((current) => ({
          ...next,
          items: cursor ? [...(current?.items ?? []), ...next.items] : next.items,
        }))
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(reason instanceof Error ? reason.message : 'Не удалось открыть архив.')
    }
  }

  async function createTicket() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setError('')
    setSubmitting(true)
    setTicket(null)
    try {
      const result = await requestJson<AbsenceEmailTicket>(url + '/email-ticket', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: to || from }),
      })
      if (!controller.signal.aborted) setTicket(result)
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(reason instanceof Error ? reason.message : 'Не удалось подготовить письмо.')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setSubmitting(false)
    }
  }

  function resetRequest() {
    requestId.current = null
    setSubmitted(false)
    setTicket(null)
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (active.current || (!file && !documentId)) return
    if (file && (!file.size || file.size > certificateByteLimit)) {
      setError('Приложите непустой файл размером до 3 МиБ.')
      return
    }
    const controller = new AbortController()
    active.current = controller
    setError('')
    setSubmitting(true)
    requestId.current ??= crypto.randomUUID()
    try {
      const attachment = file
        ? { fileName: file.name, fileBase64: await encodeCertificate(file) }
        : { documentId }
      await requestJson<AbsenceNotices>(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          requestId: requestId.current,
          from,
          to: to || from,
          ...attachment,
        }),
      }).then(setData)
      resetRequest()
      setFile(null)
      setDocumentId('')
      if (inputRef.current) inputRef.current.value = ''
      setSubmitted(true)
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(failure instanceof Error ? failure.message : 'Не удалось отправить справку.')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setSubmitting(false)
    }
  }

  return (
    <Card>
      <h2 className="text-xl font-semibold">Сообщить о пропуске</h2>
      <p className="mt-2 text-sm text-[var(--color-muted)]">
        Укажите день или период отсутствия и приложите справку. Администратор и тренер увидят предупреждение в
        CRM, а на почту клуба поступит письмо с вложением.
      </p>
      {(data?.enabled || data?.emailEnabled) && (
        <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)}>
          <fieldset disabled={submitting} className="space-y-4">
            <label className="block text-sm">
              Первый день отсутствия
              <input
                type="date"
                required
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value)
                  resetRequest()
                }}
                className="mt-1 block w-full rounded-lg border border-slate-300 p-2"
              />
            </label>
            <label className="block text-sm">
              Последний день (если отсутствует несколько дней)
              <input
                type="date"
                min={from || undefined}
                value={to}
                onChange={(event) => {
                  setTo(event.target.value)
                  resetRequest()
                }}
                className="mt-1 block w-full rounded-lg border border-slate-300 p-2"
              />
            </label>
            {data.enabled && (
              <>
                <label className="block text-sm">
                  Справка (PDF, JPEG или PNG, до 3 МиБ)
                  <input
                    type="file"
                    ref={inputRef}
                    required={!documentId}
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(event) => {
                      setFile(event.target.files?.[0] ?? null)
                      setDocumentId('')
                      resetRequest()
                    }}
                    className="mt-1 block w-full rounded-lg border border-slate-300 p-2"
                  />
                </label>
                <button
                  type="button"
                  className="text-sm text-cyan-800 underline"
                  onClick={() => void loadArchive()}
                >
                  Выбрать из архива
                </button>
                {archiveOpen && archive && (
                  <div className="space-y-2 text-sm">
                    {archive.items.length ? (
                      <label className="block">
                        Справка из архива
                        <select
                          value={documentId}
                          className="mt-1 block w-full rounded-lg border border-slate-300 p-2"
                          onChange={(event) => {
                            setDocumentId(event.target.value)
                            setFile(null)
                            if (inputRef.current) inputRef.current.value = ''
                            resetRequest()
                          }}
                        >
                          <option value="">Выберите документ</option>
                          {archive.items.map((row) => (
                            <option value={row.id} key={row.id}>
                              {documentKinds[row.kind]} · {dateLabel(row.createdAt.slice(0, 10))} ·{' '}
                              {row.extension.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <p>
                        {archive.enabled ? 'В архиве пока нет справок.' : 'Архив справок пока недоступен.'}
                      </p>
                    )}
                    {archive.nextCursor && (
                      <button
                        type="button"
                        onClick={() => void loadArchive(archive.nextCursor!)}
                        className="text-cyan-800 underline"
                      >
                        Показать ещё
                      </button>
                    )}
                  </div>
                )}
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-900 px-4 text-sm font-semibold text-white disabled:opacity-60"
                >
                  <FileUp size={17} /> {submitting ? 'Отправляем…' : 'Отправить справку'}
                </button>
              </>
            )}
            {data.emailEnabled && (
              <button
                type="button"
                className="block min-h-10 rounded-lg border border-slate-300 px-3 text-sm"
                onClick={() => void createTicket()}
              >
                Отправить по почте
              </button>
            )}
          </fieldset>
        </form>
      )}
      {data && !data.enabled && !data.emailEnabled && (
        <p className="mt-4 text-sm">Отправка справок пока недоступна.</p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-rose-700">
          {error}
        </p>
      )}
      {!data && error && (
        <button
          type="button"
          className="mt-2 text-sm underline"
          onClick={() => {
            setError('')
            setRevision((value) => value + 1)
          }}
        >
          Повторить
        </button>
      )}
      {submitted && (
        <p role="status" className="mt-4 text-sm text-emerald-800">
          Предупреждение передано в CRM. Письмо поставлено в очередь.
        </p>
      )}
      {ticket && (
        <div className="mt-4 space-y-2 rounded-xl bg-cyan-50 p-4 text-sm">
          <p>
            Приложите одну справку и отправьте письмо с адреса, которым входите в кабинет. Оставьте тему без
            изменений.
          </p>
          <p className="break-all">Адрес клуба · {ticket.to}</p>
          <p className="break-all">Тема письма · {ticket.subject}</p>
          <p>Код действует до {new Date(ticket.expiresAt).toLocaleString('ru-RU')}.</p>
          <a
            className="font-semibold text-cyan-900 underline"
            href={
              'mailto:' + encodeURIComponent(ticket.to) + '?subject=' + encodeURIComponent(ticket.subject)
            }
          >
            Открыть почтовую программу
          </a>
        </div>
      )}
      {!!data?.items.length && (
        <div className="mt-5 border-t border-slate-200 pt-4">
          <h3 className="text-sm font-semibold">Отправленные предупреждения</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {data.items.map((item) => (
              <li key={item.id}>
                {dateLabel(item.from)}
                {item.from !== item.to ? ' — ' + dateLabel(item.to) : ''}
                {item.source === 'email' && ' · по почте'}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}
