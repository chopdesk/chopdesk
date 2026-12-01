'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle2, Clock, CreditCard, MessageCircle, RefreshCw } from 'lucide-react'
import { getSession, type UserSession } from '@/lib/auth'
import {
  PRICE_LABEL,
  fetchBilling,
  fetchPayments,
  fetchSubscription,
  manageSubscription,
  startCheckout,
  subscribeLink,
  type Billing,
  type PaymentRow,
  type Subscription,
} from '@/lib/billing'
import { useToast } from '@/lib/toast'
import Spinner from '@/components/Spinner'

type Tone = 'good' | 'warn' | 'bad' | 'info'

type View = {
  title: string
  detail: string
  tone: Tone
  subscribeLabel: string | null
  card: boolean
  cancel: boolean
}

const TONE_ICON = { good: CheckCircle2, warn: AlertTriangle, bad: AlertTriangle, info: Clock }
const TONE_COLOR = { good: 'text-success', warn: 'text-warning', bad: 'text-danger', info: 'text-primary' }

function formatDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

function formatMoney(p: PaymentRow): string {
  const naira = p.amountKobo / 100
  return `${p.currency === 'NGN' ? '\u20A6' : p.currency + ' '}${naira.toLocaleString('en-NG')}`
}

// One place that decides what the owner sees for every state of the business
function describe(sub: Subscription, billing: Billing | null): View {
  const now = Date.now()
  const paidUntil = sub.paidUntil ? new Date(sub.paidUntil).getTime() : 0
  const paidDate = formatDate(sub.paidUntil)
  const locked = billing?.locked === true
  const grace = billing?.phase === 'grace'

  if (sub.isFounding) {
    return {
      title: 'Founding customer',
      detail: 'Your business is a founding customer and is not asked to pay right now. Thank you for backing Chopdesk from the start.',
      tone: 'good',
      subscribeLabel: null,
      card: false,
      cancel: false,
    }
  }

  if (sub.status === 'trialing') {
    const end = sub.trialEndsAt ? new Date(sub.trialEndsAt).getTime() : 0
    if (end > now) {
      const days = Math.max(1, Math.ceil((end - now) / 86400000))
      return {
        title: 'Free trial',
        detail: `${days} ${days === 1 ? 'day' : 'days'} left. Your trial ends on ${formatDate(sub.trialEndsAt)}. Subscribing starts your paid month today.`,
        tone: 'info',
        subscribeLabel: 'Subscribe',
        card: false,
        cancel: false,
      }
    }
    return {
      title: 'Free trial ended',
      detail: 'Subscribe to keep taking orders and running shifts. Your reports and records are safe.',
      tone: 'bad',
      subscribeLabel: 'Subscribe',
      card: false,
      cancel: false,
    }
  }

  if (sub.status === 'canceled') {
    if (paidUntil > now) {
      return {
        title: 'Subscription cancelled',
        detail: `Your business keeps full access until ${paidDate}. It will not renew after that.`,
        tone: 'warn',
        subscribeLabel: 'Subscribe again',
        card: false,
        cancel: false,
      }
    }
    return {
      title: 'Subscription ended',
      detail: 'Subscribe to start taking orders again. Your reports and records are safe.',
      tone: 'bad',
      subscribeLabel: 'Subscribe again',
      card: false,
      cancel: false,
    }
  }

  if (sub.status === 'past_due') {
    return {
      title: 'Payment failed',
      detail: sub.hasCardPlan
        ? 'We could not charge your card. Update your card so the next attempt works.'
        : 'Your last payment did not go through. Subscribe to keep your business running.',
      tone: 'bad',
      subscribeLabel: sub.hasCardPlan ? null : 'Subscribe',
      card: sub.hasCardPlan,
      cancel: false,
    }
  }

  // status is active
  if (locked) {
    return {
      title: 'Subscription ended',
      detail: 'Subscribe to start taking orders again. Your reports and records are safe.',
      tone: 'bad',
      subscribeLabel: sub.hasCardPlan ? null : 'Subscribe',
      card: sub.hasCardPlan,
      cancel: false,
    }
  }
  if (grace) {
    return {
      title: 'Payment is late',
      detail: 'Your paid time has run out. Orders will stop soon unless a payment goes through.',
      tone: 'warn',
      subscribeLabel: sub.hasCardPlan ? null : 'Subscribe',
      card: sub.hasCardPlan,
      cancel: false,
    }
  }
  if (sub.hasCardPlan) {
    return {
      title: 'Subscription active',
      detail: `Your card is charged ${PRICE_LABEL} automatically each month. Next payment around ${paidDate}.`,
      tone: 'good',
      subscribeLabel: null,
      card: true,
      cancel: true,
    }
  }
  return {
    title: `Paid until ${paidDate}`,
    detail:
      'This was a one-off payment, so it will not renew by itself. Subscribe by card to have it renew automatically. You are charged today and your paid time moves one month further.',
    tone: 'good',
    subscribeLabel: 'Subscribe by card',
    card: false,
    cancel: false,
  }
}

export default function SubscriptionPage() {
  const router = useRouter()
  const toast = useToast()
  const [session, setSession] = useState<UserSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [sub, setSub] = useState<Subscription | null>(null)
  const [billing, setBilling] = useState<Billing | null>(null)
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [busy, setBusy] = useState<'subscribe' | 'card' | 'cancel' | 'refresh' | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState('')

  // Reads everything fresh from the server. Returns the payments, or null if it could not load.
  const refresh = useCallback(async (orgId: string): Promise<PaymentRow[] | null> => {
    const [s, b, p] = await Promise.all([fetchSubscription(orgId), fetchBilling(orgId), fetchPayments(orgId)])
    if (!s) return null
    setSub(s)
    setBilling(b)
    setPayments(p)
    return p
  }, [])

  useEffect(() => {
    const s = getSession()
    if (!s) {
      router.replace('/auth/login')
      return
    }
    setSession(s)
    if (s.role !== 'owner') {
      setLoading(false)
      return
    }

    // Coming back from Paystack, the address carries the payment reference.
    // The webhook can take a few seconds, so wait for it to show up here.
    const params = new URLSearchParams(window.location.search)
    const reference = params.get('reference') || params.get('trxref')
    let stopped = false

    ;(async () => {
      let rows = await refresh(s.org_id)
      if (stopped) return
      setLoading(false)
      if (!reference) return

      setConfirming(true)
      window.history.replaceState(null, '', '/dashboard/subscription/')
      for (let i = 0; i < 8 && !stopped; i++) {
        if (rows?.some((p) => p.reference === reference)) break
        await new Promise((resolve) => setTimeout(resolve, 3000))
        if (stopped) return
        rows = await refresh(s.org_id)
      }
      if (stopped) return
      setConfirming(false)
      if (rows?.some((p) => p.reference === reference)) toast('Payment received. Thank you!', 'success')
      else setMessage('Your payment can take a few minutes to show here. Tap Refresh in a moment.')
    })()

    return () => {
      stopped = true
    }
    // toast is left out on purpose so the page does not reload itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, refresh])

  // If the person comes back from the payment page with the Back button, let the buttons work again
  useEffect(() => {
    const onShow = () => setBusy(null)
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])

  const orgId = session?.org_id ?? ''

  const onSubscribe = async () => {
    if (!orgId || busy) return
    setBusy('subscribe')
    setMessage('')
    const result = await startCheckout(orgId)
    if ('url' in result) {
      window.location.href = result.url
      return
    }
    setBusy(null)
    setMessage(result.error)
  }

  const onCard = async () => {
    if (!orgId || busy) return
    setBusy('card')
    setMessage('')
    const result = await manageSubscription(orgId, 'card_link')
    if ('url' in result) {
      window.location.href = result.url
      return
    }
    setBusy(null)
    setMessage('error' in result ? result.error : 'Something went wrong. Please try again.')
  }

  const onCancel = async () => {
    if (!orgId || busy) return
    setBusy('cancel')
    setMessage('')
    const result = await manageSubscription(orgId, 'cancel')
    if ('error' in result) {
      setBusy(null)
      setMessage(result.error)
      return
    }
    setConfirmCancel(false)
    toast('Subscription cancelled. You keep access until the paid date.', 'info')
    await refresh(orgId)
    setBusy(null)
  }

  const onRefresh = async () => {
    if (!orgId || busy) return
    setBusy('refresh')
    setMessage('')
    const rows = await refresh(orgId)
    if (!rows) setMessage('Could not load. Check your internet and try again.')
    setBusy(null)
  }

  if (loading) {
    return <Spinner fullScreen />
  }

  if (session && session.role !== 'owner') {
    return (
      <div className="mx-auto max-w-xl space-y-2 p-4 pb-28 sm:p-6 sm:pb-28">
        <h1 className="t-h1 text-text-primary">Subscription</h1>
        <p className="t-body text-text-secondary">Only the owner can manage the subscription. Please ask the owner.</p>
      </div>
    )
  }

  const view = sub ? describe(sub, billing) : null
  const Icon = view ? TONE_ICON[view.tone] : Clock
  const paidDate = formatDate(sub?.paidUntil ?? null)

  return (
    <div className="mx-auto max-w-xl space-y-6 p-4 pb-28 sm:p-6 sm:pb-28">
      <div>
        <h1 className="t-h1 text-text-primary">Subscription</h1>
        <p className="t-body text-text-secondary">{session?.org_name}</p>
      </div>

      {confirming && (
        <div className="card flex items-center gap-3">
          <Spinner size="sm" />
          <p className="t-body text-text-primary">Confirming your payment...</p>
        </div>
      )}

      {view && sub ? (
        <div className="card">
          <div className="flex items-start gap-3">
            <Icon size={22} className={`mt-0.5 shrink-0 ${TONE_COLOR[view.tone]}`} />
            <div className="min-w-0">
              <h2 className="t-h2 text-text-primary">{view.title}</h2>
              <p className="t-body mt-1 text-text-secondary">{view.detail}</p>
            </div>
          </div>

          <p className="t-small mt-4 text-text-muted">
            Plan: Chopdesk Monthly, {PRICE_LABEL} per month, up to {sub.maxPeople} people.
          </p>

          <div className="mt-4 space-y-2">
            {view.subscribeLabel && (
              <button onClick={onSubscribe} disabled={busy !== null} className="btn-primary w-full">
                <CreditCard size={18} /> {busy === 'subscribe' ? 'Opening payment...' : view.subscribeLabel}
              </button>
            )}
            {view.card && (
              <button onClick={onCard} disabled={busy !== null} className="btn-secondary w-full">
                <CreditCard size={18} /> {busy === 'card' ? 'Opening...' : 'Update card'}
              </button>
            )}
            {view.subscribeLabel && (
              <button
                onClick={() => window.open(subscribeLink(session?.org_name ?? ''), '_blank', 'noopener,noreferrer')}
                className="t-label flex h-11 min-h-0 w-full items-center justify-center gap-1.5 text-text-muted"
              >
                <MessageCircle size={16} /> Prefer bank transfer? Chat with us
              </button>
            )}
            {view.cancel && !confirmCancel && (
              <button
                onClick={() => setConfirmCancel(true)}
                disabled={busy !== null}
                className="t-label flex h-11 min-h-0 w-full items-center justify-center text-danger"
              >
                Cancel subscription
              </button>
            )}
          </div>

          {confirmCancel && (
            <div className="mt-3 rounded-lg bg-bg-subtle p-4">
              <p className="t-body font-medium text-text-primary">Cancel the monthly subscription?</p>
              <p className="t-small mt-1 text-text-secondary">
                You keep full access until {paidDate}. After that, orders pause until you subscribe again. Your reports
                and records stay safe.
              </p>
              <div className="mt-3 flex gap-2">
                <button onClick={onCancel} disabled={busy !== null} className="btn-secondary flex-1 text-danger">
                  {busy === 'cancel' ? 'Cancelling...' : 'Yes, cancel'}
                </button>
                <button
                  onClick={() => setConfirmCancel(false)}
                  disabled={busy !== null}
                  className="btn-primary flex-1"
                >
                  Keep it
                </button>
              </div>
            </div>
          )}

          {message && <p className="t-small mt-3 text-text-secondary">{message}</p>}
        </div>
      ) : (
        <div className="card">
          <p className="t-body text-text-secondary">
            {message || 'Could not load your subscription. Check your internet and try again.'}
          </p>
          <button onClick={onRefresh} disabled={busy !== null} className="btn-secondary mt-3 w-full">
            <RefreshCw size={18} className={busy === 'refresh' ? 'animate-spin' : ''} /> Try again
          </button>
        </div>
      )}

      {view && (
        <section>
          <p className="t-label mb-3 text-text-secondary">Payments</p>
          {payments.length === 0 ? (
            <p className="t-body text-text-muted">No payments yet.</p>
          ) : (
            <div className="space-y-2">
              {payments.map((p) => (
                <div key={p.reference} className="card flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="t-body font-medium text-text-primary">{formatMoney(p)}</p>
                    <p className="t-small text-text-muted">{formatDate(p.paidAt)}</p>
                  </div>
                  <span className="t-small text-success">Paid</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {view && (
        <button
          onClick={onRefresh}
          disabled={busy !== null}
          className="t-label flex h-11 min-h-0 w-full items-center justify-center gap-1.5 text-text-muted"
        >
          <RefreshCw size={16} className={busy === 'refresh' ? 'animate-spin' : ''} /> Refresh
        </button>
      )}
    </div>
  )
}
