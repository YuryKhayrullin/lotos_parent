import { catalogV2Schema, availabilityV2Schema, lessonsV2Schema } from './booking-v2'
import { z } from 'zod'
import type { Child, Lesson, Overview, ParentAttendance, PaymentPage } from './contracts'
import { bookingCatalogSchema, bookingLessonsSchema } from './booking-contracts'

// Zod's object JIT uses dynamic evaluation. The parent app intentionally denies
// unsafe-eval, including when validation could otherwise fall back after a CSP violation.
z.config({ jitless: true })

const id = z.string().min(1).max(100)
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(value + 'T12:00:00Z')
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  })
const instant = z.string().datetime({ offset: true })
const zone = z
  .string()
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('ru-RU', { timeZone: value })
      return true
    } catch {
      return false
    }
  })
export const childResponse: z.ZodType<Child> = z.object({
  id,
  name: z.string(),
  birthDate: day.nullable(),
  branchName: z.string(),
  timeZone: zone,
  category: z.string(),
  trainingFormat: z.enum(['water', 'water_gym']).nullable().optional(),
  lessonsPerWeek: z.number().int().nonnegative(),
  status: z.enum(['active', 'paused', 'archived']),
})
const lessonResponse: z.ZodType<Lesson> = z
  .object({
    id,
    title: z.string(),
    localDate: day,
    startsAt: instant,
    endsAt: instant,
    timeZone: zone,
    location: z.string().nullable(),
    coachName: z.string().nullable(),
    status: z.enum(['scheduled', 'completed', 'cancelled']),
    attendance: z.enum(['attended', 'absent']).nullable(),
  })
  .refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt))
export const paymentsResponse: z.ZodType<PaymentPage> = z.object({
  items: z
    .array(
      z.object({
        id,
        paidAt: instant,
        amountMinor: z.string().regex(/^-?\d{1,30}$/),
        lessonsAdded: z.number().int(),
        packageLessons: z.number().int().nonnegative(),
      }),
    )
    .max(20),
  nextCursor: z.string().max(1000).nullable(),
})
export const overviewResponse: z.ZodType<Overview> = z.object({
  child: childResponse,
  subscription: z
    .object({
      availableLessons: z.number().int().nonnegative(),
      futureLessons: z.number().int().nonnegative().optional(),
      items: z
        .array(
          z
            .object({
              id,
              startsOn: day,
              endsOn: day,
              totalLessons: z.number().int().nonnegative(),
              remainingLessons: z.number().int().nonnegative(),
            })
            .refine((row) => row.endsOn >= row.startsOn && row.remainingLessons <= row.totalLessons),
        )
        .max(1000),
    })
    .optional(),
  remainingLessons: z.number().int().nonnegative(),
  weekStart: day,
  weekEnd: day,
  nextLesson: lessonResponse.nullable(),
  schedule: z.array(lessonResponse).max(10000),
  attendance: z.object({
    attended: z.number().int().nonnegative(),
    absent: z.number().int().nonnegative(),
    unmarked: z.number().int().nonnegative(),
    percent: z.number().min(0).max(100).nullable(),
    from: day,
    to: day,
  }),
  history: z.array(lessonResponse).max(100),
  historyHasMore: z.boolean(),
  payments: paymentsResponse,
  updatedAt: instant,
})
const parentAttendanceResponse: z.ZodType<ParentAttendance> = z.object({
  childId: id,
  from: day,
  to: day,
  summary: z.object({
    attended: z.number().int().nonnegative(),
    excused: z.number().int().nonnegative(),
    absent: z.number().int().nonnegative(),
    upcoming: z.number().int().nonnegative(),
    unmarked: z.number().int().nonnegative(),
    percent: z.number().min(0).max(100).nullable(),
    previousPercent: z.number().min(0).max(100).nullable(),
    trendPercent: z.number().int().min(-100).max(100).nullable(),
  }),
  days: z
    .array(
      z.object({
        date: day,
        status: z.enum(['attended', 'excused', 'absent', 'upcoming', 'unmarked', 'cancelled', 'empty']),
        lessons: z.array(
          z.object({
            id,
            title: z.string(),
            localDate: day,
            startsAt: instant,
            endsAt: instant,
            timeZone: zone,
            location: z.string().nullable(),
            coachName: z.string().nullable(),
            status: z.enum(['scheduled', 'completed', 'cancelled']),
            attendance: z.enum(['attended', 'absent']).nullable(),
            attendanceId: id.nullable(),
            absenceReason: z.enum(['no_show', 'illness', 'other']).nullable(),
            absenceResolution: z.enum(['pending', 'charge', 'makeup', 'excused']).nullable(),
            chargedLessons: z.number().int().nonnegative(),
            certificateStatus: z.enum(['none', 'pending', 'accepted', 'rejected']).nullable(),
          }),
        ),
      }),
    )
    .max(100),
})
const identityResponse = z.object({ user: z.object({ id, name: z.string() }) })
const checkoutOrder = z.object({
  id: z.uuid(),
  title: z.string(),
  amountMinor: z.string().regex(/^\d{1,13}$/),
  status: z.enum(['pending', 'review', 'succeeded', 'canceled']),
  test: z.boolean(),
  createdAt: instant,
  needsReview: z.boolean().optional(),
  confirmationUrl: z
    .url()
    .refine((value) => {
      const url = new URL(value)
      if (
        process.env.NODE_ENV === 'development' &&
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname) &&
        url.port &&
        !url.username &&
        !url.password &&
        url.pathname === '/api/payments/yookassa/demo'
      )
        return true
      return (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.port &&
        ['yoomoney.ru', 'yookassa.ru'].some(
          (domain) => url.hostname === domain || url.hostname.endsWith('.' + domain),
        )
      )
    })
    .nullable(),
})
const checkoutTariff = z.object({
  id,
  title: z.string(),
  amountMinor: z.string().regex(/^\d{1,13}$/),
  lessons: z.number().int().positive(),
  validityDays: z.number().int().positive(),
  revision: instant,
})
const checkoutOffer = checkoutTariff.extend({
  category: z.enum(['swimming', 'synchronized_swimming']),
  lessonsPerWeek: z.number().int().positive(),
  canPurchase: z.boolean(),
})
export type CheckoutOffer = z.infer<typeof checkoutOffer>
const checkoutCatalog = z.object({
  branchName: z.string().nullable().optional(),
  offers: z.array(checkoutOffer).optional(),
  demo: z.boolean().optional(),
  blocked: z.boolean(),
  test: z.boolean(),
  order: checkoutOrder.nullable(),
  tariffs: z.array(checkoutTariff),
})
export type CheckoutOrder = z.infer<typeof checkoutOrder>
export type CheckoutCatalog = z.infer<typeof checkoutCatalog>

export function parseApiResponse(path: string, value: unknown, method = 'GET'): unknown {
  const pathname = new URL(path, 'http://parent.internal').pathname
  if (/^\/api\/parent\/children\/[^/]+\/checkout$/.test(pathname)) {
    const schema = method.toUpperCase() === 'POST' ? z.object({ order: checkoutOrder }) : checkoutCatalog
    return schema.parse(value)
  }
  if (
    ['/api/parent/booking/hold', '/api/parent/booking/status', '/api/parent/booking/resend-code'].includes(
      pathname,
    )
  )
    return z
      .object({
        token: z.string().max(150),
        expiresAt: instant,
        state: z.enum(['held', 'confirmed', 'cancelled', 'expired']),
        requiresCode: z.boolean(),
        emailStatus: z.string().max(30),
        emailAttempts: z.number().int().min(0).max(5),
        canResendAt: instant.nullable(),
        payment: z.literal('on_site'),
      })
      .parse(value)
  if (
    [
      '/api/parent/booking/confirm',
      '/api/parent/booking/cancel',
      '/api/parent/booking/trial-request',
    ].includes(pathname)
  )
    return z.object({ success: z.literal(true), state: z.literal('confirmed').optional() }).parse(value)
  if (pathname === '/api/parent/booking/v2/catalog') return catalogV2Schema.parse(value)
  if (pathname === '/api/parent/booking/v2/availability') return availabilityV2Schema.parse(value)
  if (/^\/api\/parent\/booking\/v2\/branches\/[^/]+\/lessons$/.test(pathname))
    return lessonsV2Schema.parse(value)
  if (pathname === '/api/parent/booking/catalog') return bookingCatalogSchema.parse(value)
  if (/^\/api\/parent\/booking\/branches\/[^/]+\/lessons$/.test(pathname))
    return bookingLessonsSchema.parse(value)
  if (['/api/auth/get-session', '/api/auth/sign-in/email'].includes(pathname))
    return identityResponse.parse(value)
  if (['/api/auth/invitation-status', '/api/auth/recovery-status'].includes(pathname))
    return z
      .object({
        state: z.enum(['valid', 'invalid', 'expired', 'revoked', 'activated', 'used']),
        sharedAccount: z.boolean().optional(),
      })
      .parse(value)
  if (pathname === '/api/auth/reset-password') return z.object({ success: z.literal(true) }).parse(value)
  if (pathname === '/api/auth/request-password-reset')
    return z.object({ accepted: z.literal(true) }).parse(value)
  if (pathname === '/api/auth/activate')
    return z.object({ success: z.literal(true), signedIn: z.boolean().optional() }).parse(value)
  if (pathname === '/api/auth/sign-out') return z.object({ success: z.literal(true) }).parse(value)
  if (pathname === '/api/parent/children')
    return z.object({ parentName: z.string(), children: z.array(childResponse).max(1000) }).parse(value)
  const match = pathname.match(/^\/api\/parent\/children\/([^/]+)\/(overview|payments|schedule|attendance)$/)
  if (match?.[2] === 'overview') {
    const data = overviewResponse.parse(value)
    if (data.child.id !== decodeURIComponent(match[1])) throw Error('Unexpected child identity')
    return data
  }
  if (match?.[2] === 'payments') return paymentsResponse.parse(value)
  if (match?.[2] === 'schedule')
    return z.object({ from: day, to: day, schedule: z.array(lessonResponse).max(10000) }).parse(value)
  if (match?.[2] === 'attendance') return parentAttendanceResponse.parse(value)
  return z.record(z.string(), z.unknown()).parse(value)
}
