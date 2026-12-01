'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Clock, CreditCard, FileText, Lock, MessageCircle, RefreshCw } from 'lucide-react'
import { getSession } from '@/lib/auth'
import {
  PRICE_LABEL,
  fetchBilling,
  readBillingCache,
  startCheckout,
  subscribeLink,
  writeBillingCache,
  type Billing,
} from '@/lib/billing'

// When a business is locked, these pages still work. Reports are never held hostage,
// and Close Shift stays open so a shift left open can always be finished.
const OWNER_PAGES = ['/dashboard/shifts', '/dashboard/order-history', '/dashboard/shift/close', '/dashboard/subscription']
const STAFF_PAGES = ['/dashboard/shift/close']

function trialText(days: number | null): string {
  if (days === null || days <= 1) return 'Your free trial ends within a day.'
  return `Your free trial ends in ${days} days.`
}

function graceText(days: number | null): string {
  if (days === null || days <= 1) return 'Payment is late. Orders stop within a day.'
  return `Payment is late. Orders stop in ${days} days.`
}

function Banner({
  text,
  note,
  busy,
  onSubscribe,
}: {
  text: string
  note: string
  busy: boolean
  onSubscribe: () => void
}) {
  return (
    <div className="px-4 pt-3 md:px-6">
      <div className="rounded-lg border border-border bg-accent-light px-4 py-3">
        <div className="flex items-center gap-3">
          <Clock size={18} className="shrink-0 text-warning" />
          <p className="t-body min-w-0 flex-1 text-text-primary">{text}</p>
          <button
            onClick={onSubscribe}
            disabled={busy}
            className="t-label press h-9 min-h-0 shrink-0 rounded-full bg-primary px-4 text-white"
          >
            {busy ? 'Opening...' : 'Subscribe'}
          </button>
        </div>
        {note && <p className="t-small mt-2 text-text-secondary">{note}</p>}
      </div>
    </div>
  )
}

type LockScreenProps = {
  owner: boolean
  trial: boolean
  orgName: string
  checking: boolean
  note: string
  starting: boolean
  onSubscribe: () => void
  onWhatsApp: () => void
  onReports: () => void
  onCheck: () => void
}

function LockScreen({
  owner,
  trial,
  orgName,
  checking,
  note,
  starting,
  onSubscribe,
  onWhatsApp,
  onReports,
  onCheck,
}: LockScreenProps) {
  const [shown, setShown] = useState(false)

  // Two frames so the spring entrance also plays on iPhone
  useEffect(() => {
    let r2 = 0
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setShown(true))
    })
    return () => {
      cancelAnimationFrame(r1)
      cancelAnimationFrame(r2)
    }
  }, [])

  return (
    <div className="flex min-h-[70dvh] items-center justify-center p-4">
      <div
        className={`w-full max-w-sm rounded-lg border border-border bg-white p-6 text-center shadow-lg transition-[transform,opacity] motion-reduce:transition-none ${
          shown ? 'translate-y-0 opacity-100 duration-500 ease-spring' : 'translate-y-6 opacity-0'
        }`}
      >
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary-light text-primary">
          <Lock size={28} />
        </span>

        {owner ? (
          <>
            <h2 className="t-h2 mt-5 text-text-primary">
              {trial ? 'Your free trial has ended' : 'Your subscription has ended'}
            </h2>
            <p className="t-body mt-2 text-text-secondary">
              Subscribe to keep taking orders and running shifts. Your reports and records are safe.
            </p>

            <div className="mt-5 rounded-lg bg-bg-subtle px-4 py-4">
              <p className="t-h1 text-text-primary">
                {PRICE_LABEL}
                <span className="t-body font-normal text-text-secondary"> per month</span>
              </p>
              <p className="t-small mt-1 text-text-secondary">One price for your whole business. Up to 5 people.</p>
            </div>

            <button onClick={onSubscribe} disabled={starting} className="btn-primary mt-5 w-full">
              <CreditCard size={18} /> {starting ? 'Opening payment...' : 'Subscribe'}
            </button>
            <p className="t-small mt-2 text-text-muted">Pay safely by card. It renews every month.</p>
            <button
              onClick={onWhatsApp}
              className="t-label mt-1 flex h-11 min-h-0 w-full items-center justify-center gap-1.5 text-text-muted"
            >
              <MessageCircle size={16} /> Prefer bank transfer? Chat with us
            </button>

            <button onClick={onReports} className="btn-secondary mt-4 w-full">
              <FileText size={18} /> View reports
            </button>

            <button
              onClick={onCheck}
              disabled={checking}
              className="t-label mt-1 flex h-11 min-h-0 w-full items-center justify-center gap-1.5 text-text-muted"
            >
              <RefreshCw size={16} className={checking ? 'animate-spin' : ''} /> I have paid. Check again
            </button>
          </>
        ) : (
          <>
            <h2 className="t-h2 mt-5 text-text-primary">Orders are paused</h2>
            <p className="t-body mt-2 text-text-secondary">
              {orgName ? `${orgName} needs` : 'This business needs'} to renew its subscription. Please ask the owner to
              renew. Your sales records are safe.
            </p>

            <button onClick={onCheck} disabled={checking} className="btn-primary mt-6 w-full">
              <RefreshCw size={18} className={checking ? 'animate-spin' : ''} /> Check again
            </button>
          </>
        )}

        {note && <p className="t-small mt-3 text-text-secondary">{note}</p>}
      </div>
    </div>
  )
}

export default function BillingGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || ''
  // trailingSlash is on, so compare without the slash
  const path = pathname.replace(/\/+$/, '') || '/'
  const router = useRouter()

  const [session] = useState(() => getSession())
  const orgId = session?.org_id ?? ''
  const orgName = session?.org_name ?? ''
  const owner = session?.role === 'owner'

  const [billing, setBilling] = useState<Billing | null>(() => (orgId ? readBillingCache(orgId) : null))
  const [checking, setChecking] = useState(false)
  const [note, setNote] = useState('')
  const [starting, setStarting] = useState(false)

  const check = useCallback(
    async (manual: boolean): Promise<Billing | null> => {
      if (!orgId) return null
      if (manual) setChecking(true)
      const fresh = await fetchBilling(orgId)
      if (manual) setChecking(false)
      if (fresh) {
        writeBillingCache(orgId, fresh)
        setBilling(fresh)
      }
      return fresh
    },
    [orgId]
  )

  // Check when the app opens and whenever the person comes back to it
  useEffect(() => {
    check(false)
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        check(false)
        // coming back from the payment page: let the button work again
        setStarting(false)
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [check])

  const recheck = async () => {
    setNote('')
    const fresh = await check(true)
    if (!fresh) setNote('Could not check. Please check your internet and try again.')
    else if (fresh.locked) setNote(owner ? 'Still waiting for your payment.' : 'Still paused. Please ask the owner.')
  }

  // Card payment: ask the server for a Paystack checkout address, then go there
  const subscribe = async () => {
    if (starting) return
    setNote('')
    if (!orgId) {
      setNote('Please sign in again.')
      return
    }
    setStarting(true)
    const result = await startCheckout(orgId)
    if ('url' in result) {
      window.location.href = result.url
      return
    }
    setStarting(false)
    setNote(result.error)
  }

  // Backup for people who want to pay by bank transfer
  const whatsapp = () => window.open(subscribeLink(orgName), '_blank', 'noopener,noreferrer')

  const pages = owner ? OWNER_PAGES : STAFF_PAGES
  const pageStaysOpen = pages.some((p) => path === p || path.startsWith(p + '/'))

  if (billing?.locked && !pageStaysOpen) {
    return (
      <LockScreen
        owner={owner}
        trial={billing.phase === 'trial_ended'}
        orgName={orgName}
        checking={checking}
        note={note}
        starting={starting}
        onSubscribe={subscribe}
        onWhatsApp={whatsapp}
        onReports={() => router.push('/dashboard/shifts')}
        onCheck={recheck}
      />
    )
  }

  let banner = ''
  if (owner && billing && path !== '/dashboard/subscription') {
    if (billing.locked) banner = 'Orders are paused until you subscribe.'
    else if (billing.phase === 'trial' && (billing.daysLeft ?? 99) <= 3) banner = trialText(billing.daysLeft)
    else if (billing.phase === 'grace') banner = graceText(billing.daysLeft)
  }

  return (
    <>
      {banner && <Banner text={banner} note={note} busy={starting} onSubscribe={subscribe} />}
      {children}
    </>
  )
}
