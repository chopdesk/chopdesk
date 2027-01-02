'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Clock } from 'lucide-react'
import { getSession } from '@/lib/auth'
import {
  priceLabel,
  clearCheckoutStarted,
  fetchBilling,
  fetchSubscription,
  listenBilling,
  readBillingCache,
  readCheckoutStarted,
  subscribeLink,
  writeBillingCache,
  type Billing,
} from '@/lib/billing'
import { useCheckout } from '@/components/billing/useCheckout'
import { PausedScreen, PaywallScreen, RedirectScreen, SuccessScreen } from '@/components/billing/BillingScreens'

// When a business is locked, these pages still work. Reports are never held hostage,
// and Close Shift stays open so a shift left open can always be finished.
const OWNER_PAGES = ['/dashboard/shifts', '/dashboard/more', '/dashboard/order-history', '/dashboard/shift/close', '/dashboard/subscription']
const STAFF_PAGES = ['/dashboard/shift/close', '/dashboard/more']
const SUBSCRIPTION_PAGE = '/dashboard/subscription'

function trialText(days: number | null): string {
  if (days === null || days <= 1) return 'Your free trial ends within a day.'
  return `Your free trial ends in ${days} days.`
}

function graceText(days: number | null): string {
  if (days === null || days <= 1) return 'Payment is late. Orders stop within a day.'
  return `Payment is late. Orders stop in ${days} days.`
}

function Banner({ text, error, busy, priceKobo, onSubscribe }: { text: string; error: string; busy: boolean; priceKobo?: number | null; onSubscribe: () => void }) {
  return (
    <div className="border-b border-border bg-accent-light px-4 py-2.5 md:px-6">
      <div className="mx-auto flex max-w-5xl items-center gap-3">
        <Clock size={18} className="shrink-0 text-warning" />
        <p className="t-body min-w-0 flex-1 text-text-primary">{text}</p>
        <button
          onClick={onSubscribe}
          disabled={busy}
          className="t-label press h-9 min-h-0 shrink-0 rounded-full bg-primary px-4 text-white"
        >
          {busy ? 'Opening...' : `Subscribe for ${priceLabel(priceKobo)}`}
        </button>
      </div>
      {error && <p className="t-small mx-auto mt-1 max-w-5xl text-danger">{error}</p>}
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
  const [celebrate, setCelebrate] = useState<{ paidUntil: string | null } | null>(null)

  const checkout = useCheckout(orgId, billing?.phase ?? null)

  const check = useCallback(
    async (manual: boolean): Promise<Billing | null> => {
      if (!orgId) return null
      if (manual) setChecking(true)
      const fresh = await fetchBilling(orgId)
      if (manual) setChecking(false)
      if (fresh) {
        writeBillingCache(orgId, fresh)
        setBilling(fresh)

        // The owner paid and came back a different way (not through the Subscription page): welcome them
        const left = owner ? readCheckoutStarted(orgId) : null
        const onSubscriptionPage = window.location.pathname.replace(/\/+$/, '') === SUBSCRIPTION_PAGE
        if (left && fresh.phase === 'active' && left.phase !== 'active' && !onSubscriptionPage) {
          clearCheckoutStarted()
          const sub = await fetchSubscription(orgId)
          setCelebrate({ paidUntil: sub?.paidUntil ?? null })
        }
      }
      return fresh
    },
    [orgId, owner, setCelebrate]
  )

  // Check when the app opens and whenever the person comes back to it
  useEffect(() => {
    check(false)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check(false)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [check])

  // The Subscription page tells us the moment a payment is confirmed
  useEffect(() => listenBilling(setBilling), [])

  const recheck = async () => {
    setNote('')
    const fresh = await check(true)
    if (!fresh) setNote('Could not check. Please check your internet and try again.')
    else if (fresh.locked) setNote(owner ? 'We have not seen your payment yet.' : 'Still paused. Please ask the owner.')
  }

  // Backup for people who want to pay by bank transfer
  const whatsapp = () => window.open(subscribeLink(orgName, billing?.priceKobo), '_blank', 'noopener,noreferrer')

  if (checkout.stage === 'redirecting') return <RedirectScreen />

  const pages = owner ? OWNER_PAGES : STAFF_PAGES
  const pageStaysOpen = pages.some((p) => path === p || path.startsWith(p + '/'))

  if (billing?.locked && !pageStaysOpen) {
    return owner ? (
      <PaywallScreen
        variant={billing.phase === 'trial_ended' ? 'trial_ended' : 'ended'}
        priceKobo={billing.priceKobo}
        launch={billing.launch}
        busy={checkout.stage !== 'idle'}
        error={checkout.error}
        checking={checking}
        note={note}
        onPay={checkout.start}
        onTransfer={whatsapp}
        onReports={() => router.push('/dashboard/shifts')}
        onCheck={recheck}
      />
    ) : (
      <PausedScreen
        orgName={orgName}
        checking={checking}
        note={note}
        onCheck={recheck}
        onCloseShift={() => router.push('/dashboard/shift/close')}
      />
    )
  }

  let banner = ''
  if (owner && billing && path !== SUBSCRIPTION_PAGE) {
    if (billing.locked) banner = 'Orders are paused until you subscribe.'
    else if (billing.phase === 'trial' && (billing.daysLeft ?? 99) <= 3) banner = trialText(billing.daysLeft)
    else if (billing.phase === 'grace') banner = graceText(billing.daysLeft)
  }

  return (
    <>
      {banner && <Banner text={banner} error={checkout.error} busy={checkout.stage !== 'idle'} priceKobo={billing?.priceKobo} onSubscribe={checkout.start} />}
      {children}
      {celebrate && (
        <SuccessScreen
          orgName={orgName}
          amountText={priceLabel(billing?.priceKobo)}
          paidUntil={celebrate.paidUntil}
          onContinue={() => {
            setCelebrate(null)
            router.push('/dashboard/orders')
          }}
        />
      )}
    </>
  )
}