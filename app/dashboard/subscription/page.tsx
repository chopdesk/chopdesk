'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Check, CheckCircle2, ChevronRight, Clock, CreditCard, Lock, MessageCircle, RefreshCw } from 'lucide-react'
import { getSession, type UserSession } from '@/lib/auth'
import {
  priceLabel,
  announceBilling,
  clearCheckoutStarted,
  fetchBilling,
  fetchPayments,
  fetchSubscription,
  formatDate,
  manageSubscription,
  planFeatures,
  subscribeLink,
  type Billing,
  type PaymentRow,
  type Subscription,
} from '@/lib/billing'
import { useToast } from '@/lib/toast'
import { useCheckout } from '@/components/billing/useCheckout'
import {
  ConfirmingScreen,
  DelayedScreen,
  RedirectScreen,
  SuccessScreen,
} from '@/components/billing/BillingScreens'

type Tone = 'good' | 'warn' | 'bad' | 'info'

type View = {
  title: string
  detail: string
  tone: Tone
  subscribeLabel: string | null // big button: pay by card
  card: boolean // owner has a card on file
  cardPrimary: boolean // the card needs fixing, so Update card is the big button
  cancel: boolean
}

const TONE_ICON = { good: CheckCircle2, warn: AlertTriangle, bad: AlertTriangle, info: Clock }
const TONE_COLOR = { good: 'text-success', warn: 'text-warning', bad: 'text-danger', info: 'text-primary' }
const TONE_BAND = { good: 'bg-success/10', warn: 'bg-accent-light', bad: 'bg-danger/10', info: 'bg-primary-light' }

const POLL_TRIES = 12
const POLL_GAP_MS = 2500

type Flow = null | 'confirming' | 'success' | 'delayed'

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
  const base = { card: false, cardPrimary: false, cancel: false, subscribeLabel: null as string | null }

  if (sub.isFounding) {
    return {
      ...base,
      title: 'Founding customer',
      detail: 'You are not asked to pay right now. Thank you for backing Chopdesk from the start.',
      tone: 'good',
    }
  }

  if (sub.status === 'trialing') {
    const end = sub.trialEndsAt ? new Date(sub.trialEndsAt).getTime() : 0
    if (end > now) {
      const days = Math.max(1, Math.ceil((end - now) / 86400000))
      return {
        ...base,
        title: `${days} ${days === 1 ? 'day' : 'days'} left in your free trial`,
        detail: `Your trial ends on ${formatDate(sub.trialEndsAt)}. Subscribe now and your paid month starts today.`,
        tone: 'info',
        subscribeLabel: 'Subscribe now',
      }
    }
    return {
      ...base,
      title: 'Your free trial has ended',
      detail: 'Subscribe to keep taking orders and running shifts. Your reports and records are safe.',
      tone: 'bad',
      subscribeLabel: 'Subscribe now',
    }
  }

  if (sub.status === 'canceled') {
    if (paidUntil > now) {
      return {
        ...base,
        title: 'Subscription cancelled',
        detail: `You keep full access until ${paidDate}. It will not renew after that.`,
        tone: 'warn',
        subscribeLabel: 'Subscribe again',
      }
    }
    return {
      ...base,
      title: 'Your subscription has ended',
      detail: 'Subscribe to start taking orders again. Your reports and records are safe.',
      tone: 'bad',
      subscribeLabel: 'Subscribe again',
    }
  }

  if (sub.status === 'past_due') {
    return {
      ...base,
      title: 'Your last payment failed',
      detail: sub.hasCardPlan
        ? 'We could not charge your card. Update your card so the next try works.'
        : 'Your last payment did not go through. Subscribe to keep your business running.',
      tone: 'bad',
      subscribeLabel: sub.hasCardPlan ? null : 'Subscribe now',
      card: sub.hasCardPlan,
      cardPrimary: sub.hasCardPlan,
    }
  }

  // status is active
  if (locked) {
    return {
      ...base,
      title: 'Your subscription has ended',
      detail: 'Subscribe to start taking orders again. Your reports and records are safe.',
      tone: 'bad',
      subscribeLabel: sub.hasCardPlan ? null : 'Subscribe now',
      card: sub.hasCardPlan,
      cardPrimary: sub.hasCardPlan,
    }
  }
  if (grace) {
    return {
      ...base,
      title: 'Your payment is late',
      detail: 'Your paid time has run out. Orders will stop soon unless a payment goes through.',
      tone: 'warn',
      subscribeLabel: sub.hasCardPlan ? null : 'Subscribe now',
      card: sub.hasCardPlan,
      cardPrimary: sub.hasCardPlan,
    }
  }
  if (sub.hasCardPlan) {
    return {
      ...base,
      title: 'Your subscription is active',
      detail: `Your card is charged ${priceLabel(billing?.priceKobo)} each month. Next payment around ${paidDate}.`,
      tone: 'good',
      card: true,
      cancel: true,
    }
  }
  return {
    ...base,
    title: `Paid until ${paidDate}`,
    detail:
      'This was a one-off payment, so it will not renew by itself. Subscribe by card and it renews every month. You pay today and your paid time moves one month further.',
    tone: 'good',
    subscribeLabel: 'Subscribe by card',
  }
}

function Skeleton() {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="space-y-3 bg-bg-subtle px-5 py-8 md:px-8">
        <div className="skeleton h-4 w-24" />
        <div className="skeleton h-8 w-3/4" />
        <div className="skeleton h-4 w-full" />
        <div className="skeleton mt-4 h-14 w-full" />
      </div>
    </div>
  )
}

// A short question that must be answered, so it sits on top of the page
function ConfirmSheet({
  title,
  body,
  yes,
  no,
  busy,
  onYes,
  onNo,
}: {
  title: string
  body: string
  yes: string
  no: string
  busy: boolean
  onYes: () => void
  onNo: () => void
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 md:items-center" onClick={onNo}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-[20px] bg-white px-6 pt-6 md:rounded-[20px]"
        style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        <h2 className="t-h2 text-text-primary">{title}</h2>
        <p className="t-body mt-2 text-text-secondary">{body}</p>
        <button onClick={onNo} disabled={busy} className="btn-primary mt-6 h-14 w-full text-[15px]">
          {no}
        </button>
        <button
          onClick={onYes}
          disabled={busy}
          className="t-label mt-1 flex h-12 w-full items-center justify-center text-danger disabled:opacity-50"
        >
          {busy ? 'Please wait...' : yes}
        </button>
      </div>
    </div>
  )
}

export default function SubscriptionPage() {
  const router = useRouter()
  const toast = useToast()
  const [session, setSession] = useState<UserSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [sub, setSub] = useState<Subscription | null>(null)
  const [billing, setBilling] = useState<Billing | null>(null)
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [busy, setBusy] = useState<'card' | 'cancel' | 'refresh' | null>(null)
  const [leavingForCard, setLeavingForCard] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [flow, setFlow] = useState<Flow>(null)
  const [paidRef, setPaidRef] = useState('')
  const [message, setMessage] = useState('')

  const orgId = session?.org_id ?? ''
  const checkout = useCheckout(orgId, billing?.phase ?? null)

  // Reads everything fresh from the server. Returns the payments, or null if it could not load.
  // The rest of the app is told too, so the lock screen never shows right after a payment.
  const refresh = useCallback(async (id: string): Promise<PaymentRow[] | null> => {
    const [s, b, p] = await Promise.all([fetchSubscription(id), fetchBilling(id), fetchPayments(id)])
    if (!s) return null
    setSub(s)
    setBilling(b)
    setPayments(p)
    if (b) announceBilling(id, b)
    return p
  }, [])

  // Waits for the webhook to record the payment. Returns true once it shows up.
  const waitForPayment = useCallback(
    async (id: string, reference: string, isStopped: () => boolean): Promise<boolean> => {
      for (let i = 0; i < POLL_TRIES && !isStopped(); i++) {
        const rows = await refresh(id)
        if (isStopped()) return false
        if (rows?.some((p) => p.reference === reference)) return true
        await new Promise((resolve) => setTimeout(resolve, POLL_GAP_MS))
      }
      return false
    },
    [refresh]
  )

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

    // Coming back from Paystack, the address says what happened
    const params = new URLSearchParams(window.location.search)
    const reference = params.get('reference') || params.get('trxref') || ''
    const cancelled = params.get('cancelled') === '1'
    const cleanUrl = () => window.history.replaceState(null, '', '/dashboard/subscription/')

    let stopped = false
    const isStopped = () => stopped

    ;(async () => {
      if (reference) {
        setPaidRef(reference)
        setFlow('confirming')
        const found = await waitForPayment(s.org_id, reference, isStopped)
        if (stopped) return
        setLoading(false)
        if (found) clearCheckoutStarted()
        cleanUrl()
        setFlow(found ? 'success' : 'delayed')
        return
      }
      const rows = await refresh(s.org_id)
      if (stopped) return
      setLoading(false)
      if (!rows) setMessage('Could not load. Check your internet and try again.')
      if (cancelled) {
        cleanUrl()
        clearCheckoutStarted()
        toast('Payment cancelled. You were not charged.', 'info')
      }
    })()

    return () => {
      stopped = true
    }
    // toast is left out on purpose so the page does not reload itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, refresh, waitForPayment])

  // Coming back from Paystack's card page with the Back button: let the page work again
  useEffect(() => {
    const reset = () => setLeavingForCard(false)
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) reset()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') reset()
    }
    window.addEventListener('pageshow', onShow)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('pageshow', onShow)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const onCard = async () => {
    if (!orgId || busy) return
    setBusy('card')
    setMessage('')
    const result = await manageSubscription(orgId, 'card_link')
    if ('url' in result) {
      setLeavingForCard(true)
      window.location.assign(result.url)
      setBusy(null)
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
      setConfirmCancel(false)
      setMessage(result.error)
      return
    }
    setConfirmCancel(false)
    await refresh(orgId)
    setBusy(null)
    toast('Subscription cancelled. You keep access until the paid date.', 'info')
  }

  const onRefresh = async () => {
    if (!orgId || busy) return
    setBusy('refresh')
    setMessage('')
    const rows = await refresh(orgId)
    if (!rows) setMessage('Could not load. Check your internet and try again.')
    setBusy(null)
  }

  // "Check again" on the screen that says we are still confirming
  const onCheckAgain = async () => {
    if (!orgId || !paidRef || busy) return
    setBusy('refresh')
    const rows = await refresh(orgId)
    setBusy(null)
    if (rows?.some((p) => p.reference === paidRef)) {
      clearCheckoutStarted()
      setFlow('success')
    } else {
      toast('Not confirmed yet. Please try again in a minute.', 'info')
    }
  }

  const openHelp = () => window.open(subscribeLink(session?.org_name ?? '', billing?.priceKobo), '_blank', 'noopener,noreferrer')

  /* ---------- Full-screen moments ---------- */

  if (checkout.stage === 'redirecting') return <RedirectScreen />
  if (leavingForCard) {
    return <RedirectScreen title="Opening Paystack" note="Update your card there. When you are done, come back to Chopdesk." />
  }
  if (flow === 'confirming') return <ConfirmingScreen />
  if (flow === 'delayed') {
    return <DelayedScreen checking={busy === 'refresh'} onCheck={onCheckAgain} onLater={() => setFlow(null)} onHelp={openHelp} />
  }
  if (flow === 'success') {
    const row = payments.find((p) => p.reference === paidRef)
    return (
      <SuccessScreen
        orgName={session?.org_name ?? ''}
        amountText={row ? formatMoney(row) : priceLabel(billing?.priceKobo)}
        paidUntil={sub?.paidUntil ?? null}
        onContinue={() => router.push('/dashboard/orders')}
      />
    )
  }

  /* ---------- The page ---------- */

  if (loading) return <Skeleton />

  if (session && session.role !== 'owner') {
    return (
      <div className="mx-auto max-w-2xl px-5 py-10 text-center md:px-8">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-bg-subtle text-text-secondary">
          <Lock size={24} />
        </span>
        <h2 className="t-h2 mt-4 text-text-primary">Only the owner can manage this</h2>
        <p className="t-body mt-1 text-text-secondary">Please ask the owner to open the Subscription page.</p>
      </div>
    )
  }

  if (!sub) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-10 text-center md:px-8">
        <h2 className="t-h2 text-text-primary">We could not load your subscription</h2>
        <p className="t-body mt-1 text-text-secondary">{message || 'Check your internet and try again.'}</p>
        <button onClick={onRefresh} disabled={busy !== null} className="btn-primary mt-6 h-14 w-full text-[15px] sm:w-auto sm:px-10">
          <RefreshCw size={17} className={busy === 'refresh' ? 'animate-spin' : ''} /> Try again
        </button>
      </div>
    )
  }

  const view = describe(sub, billing)
  const Icon = TONE_ICON[view.tone]
  const paidDate = formatDate(sub.paidUntil)
  const working = busy !== null || checkout.stage !== 'idle'
  const section = 'border-b border-border px-5 py-6 md:px-8'
  const row = 'press press-flat flex min-h-[60px] w-full items-center gap-4 px-5 py-3 text-left md:px-8'

  return (
    <div className="min-h-full bg-white">
      <div className="mx-auto max-w-2xl">
        {/* Where things stand, and the one thing to do about it */}
        <section className={`${TONE_BAND[view.tone]} px-5 pb-7 pt-6 md:px-8`}>
          <p className="t-small text-text-secondary">{session?.org_name}</p>
          <div className="mt-3 flex items-start gap-3">
            <Icon size={26} className={`mt-1 shrink-0 ${TONE_COLOR[view.tone]}`} />
            <h2 className="text-[26px] font-semibold leading-tight tracking-tight text-text-primary">{view.title}</h2>
          </div>
          <p className="t-body mt-2 text-text-secondary md:pl-[38px]">{view.detail}</p>

          {view.subscribeLabel && (
            <div className="mt-6 md:pl-[38px]">
              <button onClick={checkout.start} disabled={working} className="btn-primary h-14 w-full text-[15px] md:w-auto md:px-10">
                <CreditCard size={18} />
                {checkout.stage === 'starting' ? 'Opening payment...' : `${view.subscribeLabel} for ${priceLabel(billing?.priceKobo)} a month`}
              </button>
              <p className="t-small mt-2 text-text-secondary">Secure card payment by Paystack. Cancel any time.</p>
              {billing?.launch?.isLaunch && (
                <p className="t-body mt-3 rounded-lg bg-primary-light px-4 py-3 text-text-primary">
                  <span className="font-medium">Launch price: {billing.launch.slotsLeft} of {billing.launch.slotsTotal} slots left.</span>
                  {billing.launch.yourNumber ? ` You would be kitchen #${billing.launch.yourNumber}.` : ''} Your launch price is locked for 12 months.
                </p>
              )}
            </div>
          )}

          {view.cardPrimary && (
            <div className="mt-6 md:pl-[38px]">
              <button onClick={onCard} disabled={working} className="btn-primary h-14 w-full text-[15px] md:w-auto md:px-10">
                <CreditCard size={18} /> {busy === 'card' ? 'Opening...' : 'Update my card'}
              </button>
            </div>
          )}

          {(checkout.error || message) && <p className="t-body mt-3 text-danger md:pl-[38px]">{checkout.error || message}</p>}
        </section>

        {/* What they are paying for */}
        {!sub.isFounding && (
          <section className={section}>
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="t-h3 text-text-primary">Chopdesk Monthly</h3>
              <p className="t-h3 text-text-primary">
                {priceLabel(billing?.priceKobo)} <span className="t-body font-normal text-text-secondary">a month</span>
              </p>
            </div>
            <ul className="mt-4 space-y-3">
              {planFeatures(sub.maxPeople).map((f) => (
                <li key={f} className="flex items-center gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-light text-primary">
                    <Check size={14} strokeWidth={3} />
                  </span>
                  <span className="t-body text-text-primary">{f}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Card and cancel */}
        {((view.card && !view.cardPrimary) || view.cancel) && (
          <section className="divide-y divide-border border-b border-border">
            {view.card && !view.cardPrimary && (
              <button onClick={onCard} disabled={working} className={row}>
                <CreditCard size={20} className="shrink-0 text-text-secondary" />
                <span className="min-w-0 flex-1">
                  <span className="t-body block font-medium text-text-primary">{busy === 'card' ? 'Opening...' : 'Update card'}</span>
                  <span className="t-small block text-text-secondary">Change the card we charge each month</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-text-muted" />
              </button>
            )}
            {view.cancel && (
              <button onClick={() => setConfirmCancel(true)} disabled={working} className={row}>
                <span className="min-w-0 flex-1 pl-9">
                  <span className="t-body block font-medium text-danger">Cancel subscription</span>
                  <span className="t-small block text-text-secondary">You keep access until {paidDate}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-text-muted" />
              </button>
            )}
          </section>
        )}

        {/* Receipts */}
        <section className="pt-6">
          <h3 className="t-h3 px-5 text-text-primary md:px-8">Payments</h3>
          {payments.length === 0 ? (
            <p className="t-body px-5 py-4 text-text-secondary md:px-8">
              No payments yet. Your receipts will show here after your first payment.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border border-y border-border">
              {payments.map((p) => (
                <li key={p.reference} className="flex items-center justify-between gap-3 px-5 py-4 md:px-8">
                  <div className="min-w-0">
                    <p className="t-body font-medium text-text-primary">{formatMoney(p)}</p>
                    <p className="t-small text-text-secondary">{formatDate(p.paidAt)}</p>
                  </div>
                  <span className="t-label rounded-full bg-success/10 px-3 py-1.5 text-success">Paid</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Help */}
        <section className="flex flex-wrap items-center gap-x-6 px-5 pb-6 pt-4 md:px-8">
          <button onClick={openHelp} className="t-label flex h-11 items-center gap-2 text-text-secondary">
            <MessageCircle size={16} /> Questions about payment? Chat with us
          </button>
          <button onClick={onRefresh} disabled={busy !== null} className="t-label flex h-11 items-center gap-2 text-text-secondary">
            <RefreshCw size={16} className={busy === 'refresh' ? 'animate-spin' : ''} /> Refresh
          </button>
        </section>
      </div>

      {confirmCancel && (
        <ConfirmSheet
          title="Cancel your subscription?"
          body={`You keep full access until ${paidDate}. After that, orders pause until you subscribe again. Your reports and records stay safe.`}
          yes="Yes, cancel it"
          no="Keep my subscription"
          busy={busy === 'cancel'}
          onYes={onCancel}
          onNo={() => (busy ? undefined : setConfirmCancel(false))}
        />
      )}
    </div>
  )
}