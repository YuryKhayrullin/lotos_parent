import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { Suspense } from 'react'
import './globals.css'
import { CookieNotice } from '@/components/legal/cookie-notice'
import { productionMetrikaId } from '@/lib/server/config'

export const metadata: Metadata = {
  title: 'Лотос — кабинет родителя',
  description: 'Расписание, посещаемость и абонемент вашего ребёнка',
  robots: { index: false, follow: false },
}
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers()
  return (
    <html lang="ru">
      <body>
        {children}
        <Suspense>
          <CookieNotice
            metrikaId={productionMetrikaId()}
            automaticAnalytics={process.env.YANDEX_METRIKA_AUTOMATIC === '1'}
          />
        </Suspense>
      </body>
    </html>
  )
}
