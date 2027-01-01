import Link from 'next/link'

const linkStyle =
  'font-medium text-cyan-800 underline decoration-cyan-600/50 underline-offset-2 hover:text-cyan-950'

export function LegalLinks() {
  return (
    <nav aria-label="Конфиденциальность и условия" className="mt-4 text-sm leading-5 text-slate-600">
      Для ознакомления доступны{' '}
      <Link href="/legal/terms" className={linkStyle}>
        условия кабинета
      </Link>
      ,{' '}
      <Link href="/legal/privacy" className={linkStyle}>
        политика конфиденциальности
      </Link>
      ,{' '}
      <Link href="/legal/consent" className={linkStyle}>
        согласие на обработку данных
      </Link>{' '}
      и{' '}
      <Link href="/legal/cookies" className={linkStyle}>
        использование cookies
      </Link>
      .
    </nav>
  )
}
