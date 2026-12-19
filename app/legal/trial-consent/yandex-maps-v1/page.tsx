import { legalOperator } from '@/lib/legal/operator'

const title = 'Согласие на обработку персональных данных по заявке на пробное занятие LOTOS'
export const metadata = { title }

export default function YandexMapsTrialConsent() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-8 sm:py-12">
      <article className="space-y-5 rounded-3xl border border-cyan-100 bg-white p-6 sm:p-9">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        <p className="text-sm text-slate-600">Редакция yandex-maps-v1</p>
        <div className="space-y-4 text-sm leading-7 text-slate-800 sm:text-base">
          <p>
            Отмечая поле согласия и отправляя заявку, я даю индивидуальному предпринимателю Алиевой Марии
            Владиславовне, ОГРНИП {legalOperator.ogrnip}, согласие на обработку указанных мной имени и номера
            телефона.
          </p>
          <p>
            Цель обработки — принять и обработать мою заявку на пробное занятие в выбранном филиале LOTOS и
            связаться со мной по телефону по этой заявке. Согласие не распространяется на рекламные звонки и
            рассылки.
          </p>
          <p>
            Для этой цели оператор может собирать, записывать, хранить и использовать мои имя и номер телефона
            в CRM LOTOS, уточнять их по моему обращению и удалять. Вместе с заявкой фиксируются выбранные
            филиал и направление, источник заявки, дата и время отправки, факт нажатия кнопки звонка и версия
            согласия.
          </p>
          <p>
            Согласие действует до завершения обработки заявки либо до его отзыва, в зависимости от того, что
            наступит раньше. Я могу отозвать согласие письмом на{' '}
            <a className="text-cyan-800 underline" href={'mailto:' + legalOperator.email}>
              {legalOperator.email}
            </a>
            , указав имя и номер телефона из заявки. После отзыва или достижения цели оператор прекращает
            обработку и удаляет данные в сроки, предусмотренные законодательством, если у него нет другого
            законного основания для их хранения.
          </p>
        </div>
      </article>
    </main>
  )
}
