import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  Cookie,
  FileText,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import { isLegalSlug, legalDocuments, type LegalDocument } from '@/lib/legal/documents'
import { legalOperator } from '@/lib/legal/operator'

const purposeColumns = {
  data: 'Данные',
  basis: 'Основание',
  recipients: 'Кто получает',
  retention: 'Срок и удаление',
}

const navigation = {
  privacy: { label: 'Конфиденциальность', icon: ShieldCheck },
  cookies: { label: 'Cookies', icon: Cookie },
  consent: { label: 'Согласие на обработку', icon: UserCheck },
  terms: { label: 'Условия кабинета', icon: FileText },
}

export async function generateMetadata({ params }: { params: Promise<{ document: string }> }) {
  const { document } = await params
  return { title: isLegalSlug(document) ? legalDocuments[document].title + ' — LOTOS' : 'Документ — LOTOS' }
}

export default async function LegalPage({ params }: { params: Promise<{ document: string }> }) {
  const { document } = await params
  if (!isLegalSlug(document)) notFound()
  const value: LegalDocument = legalDocuments[document]
  const contents = (
    <ol className="space-y-1">
      {value.sections.map((section, index) => (
        <li key={section.title}>
          <a
            href={'#section-' + (index + 1)}
            className="flex min-h-11 items-center rounded-lg px-3 py-2 text-sm leading-5 text-slate-700 hover:bg-cyan-50 hover:text-cyan-900"
          >
            {section.title}
          </a>
        </li>
      ))}
    </ol>
  )
  return (
    <main id="top" className="mx-auto max-w-6xl px-3 py-4 sm:px-7 sm:py-7">
      <header className="flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-3">
          <Image
            src="/brand/lotos-club-logo.png"
            width={52}
            height={51}
            unoptimized
            alt="LOTOS"
            className="h-auto w-10 sm:w-13"
          />
          <span className="text-sm font-bold text-slate-900 sm:text-lg">Кабинет родителя</span>
        </div>
        <Link
          href="/login"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-cyan-800 hover:underline"
        >
          <ArrowLeft size={17} /> Ко входу<span className="sr-only"> в кабинет</span>
        </Link>
      </header>
      <nav
        aria-label="Документы кабинета"
        className="my-5 grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 lg:grid-cols-4"
      >
        {Object.entries(navigation).map(([slug, { label, icon: Icon }]) => (
          <Link
            key={slug}
            href={'/legal/' + slug}
            aria-current={document === slug ? 'page' : undefined}
            className={
              'flex min-h-12 items-center gap-2 rounded-xl px-2 py-2 text-xs font-semibold leading-4 sm:px-4 sm:text-sm ' +
              (document === slug
                ? 'bg-cyan-800 text-white'
                : 'text-slate-700 hover:bg-cyan-50 hover:text-cyan-900')
            }
          >
            <Icon size={19} className="shrink-0" />
            {slug === 'privacy' && <span className="sm:hidden">Политика</span>}
            <span className={slug === 'privacy' ? 'hidden sm:inline' : undefined}>{label}</span>
          </Link>
        ))}
      </nav>
      <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav
          aria-label="Содержание документа"
          className="sticky top-6 hidden rounded-2xl border border-slate-200 bg-white p-3 lg:block"
        >
          <h2 className="px-3 py-2 text-sm font-semibold text-slate-900">Содержание</h2>
          {contents}
          <a
            href="#operator-contacts"
            className="mt-2 flex min-h-11 items-center gap-2 border-t border-slate-100 px-3 pt-2 text-sm font-semibold text-cyan-800 hover:underline"
          >
            <Mail size={17} /> Контакты клуба
          </a>
        </nav>
        <article className="min-w-0 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <header className="bg-cyan-50 px-5 py-6 sm:px-10 sm:py-9">
            <h1 className="max-w-2xl text-2xl font-bold leading-tight tracking-tight text-cyan-950 sm:text-4xl">
              {value.title}
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-7 text-cyan-950/85 sm:text-lg">{value.summary}</p>
          </header>
          <div className="px-5 sm:px-10">
            <details className="group mt-4 rounded-xl border border-slate-200 px-2 lg:hidden">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold text-cyan-800">
                Содержание <ChevronDown size={18} className="group-open:rotate-180" />
              </summary>
              <nav aria-label="Содержание документа" className="pb-2">
                {contents}
              </nav>
            </details>
            {value.sections.map((section, index) => (
              <section
                id={'section-' + (index + 1)}
                key={section.title}
                className="scroll-mt-5 border-b border-slate-200 py-6 sm:py-8"
              >
                <h2 className="text-xl font-semibold leading-snug tracking-tight text-slate-900 sm:text-2xl">
                  {section.title}
                </h2>
                <div className="mt-3 max-w-[70ch] space-y-4 text-base leading-7 text-slate-700">
                  {section.paragraphs.map((text) => (
                    <p key={text}>{text}</p>
                  ))}
                </div>
                {section.purposes && (
                  <table
                    aria-label="Цели обработки данных семьи"
                    className="mt-5 block w-full text-left text-sm leading-6 text-slate-700 [overflow-wrap:anywhere] xl:table xl:table-fixed"
                  >
                    <colgroup className="hidden xl:table-column-group">
                      <col className="w-[17%]" />
                      <col className="w-[24%]" />
                      <col className="w-[17%]" />
                      <col className="w-[19%]" />
                      <col className="w-[23%]" />
                    </colgroup>
                    <thead className="sr-only xl:not-sr-only">
                      <tr className="bg-cyan-50 text-cyan-950">
                        <th scope="col" className="p-3">
                          Цель
                        </th>
                        {Object.values(purposeColumns).map((label) => (
                          <th key={label} scope="col" className="p-3">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="block space-y-4 xl:table-row-group">
                      {section.purposes.map((row) => (
                        <tr
                          key={row.purpose}
                          className="block rounded-xl border border-slate-200 xl:table-row xl:border-x-0"
                        >
                          <th
                            scope="row"
                            className="block rounded-t-xl bg-cyan-50 p-3 align-top text-cyan-950 xl:table-cell xl:rounded-none"
                          >
                            {row.purpose}
                          </th>
                          {Object.entries(purposeColumns).map(([field, label]) => (
                            <td key={field} className="block p-3 align-top xl:table-cell xl:px-2">
                              <span
                                aria-hidden="true"
                                className="block font-semibold text-slate-900 xl:hidden"
                              >
                                {label}
                              </span>
                              {row[field as keyof typeof purposeColumns]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            ))}
            <section id="operator-contacts" aria-labelledby="contact-title" className="scroll-mt-5 py-7">
              <h2 id="contact-title" className="text-xl font-semibold text-slate-900">
                Связаться с клубом
              </h2>
              <div className="mt-2 flex flex-wrap gap-x-6 text-base font-semibold text-cyan-800">
                <a
                  href={'mailto:' + legalOperator.email}
                  className="inline-flex min-h-11 items-center gap-2 hover:underline"
                >
                  <Mail size={18} /> {legalOperator.email}
                </a>
                <a
                  href={legalOperator.phoneHref}
                  className="inline-flex min-h-11 items-center gap-2 hover:underline"
                >
                  <Phone size={18} /> {legalOperator.phone}
                </a>
              </div>
              <p className="mt-4 text-sm leading-6 text-slate-700">{legalOperator.displayName}</p>
              <p className="text-sm leading-6 text-slate-600">
                ИНН {legalOperator.inn} · ОГРНИП {legalOperator.ogrnip}
              </p>
              <a
                href="#top"
                className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-cyan-800 hover:underline"
              >
                <ArrowUp size={17} /> К началу страницы
              </a>
            </section>
          </div>
        </article>
      </div>
    </main>
  )
}
