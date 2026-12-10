'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Check, Clock, Lock, RefreshCw } from 'lucide-react'
import Logo from '@/components/brand/Logo'
import { formatDate, planFeatures, priceLabel, pricePerDayLabel } from '@/lib/billing'

// Every step of paying uses one of these full screens, so the owner is never
// dropped into a half-empty page. They cover the whole app on purpose.

const SAFE_TOP = 'max(1.25rem, env(safe-area-inset-top))'
const SAFE_BOTTOM = 'max(1.25rem, env(safe-area-inset-bottom))'

function Shell({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[60] overflow-y-auto bg-white">
      {children}
    </div>
  )
}

// Two frames later, so entrance transitions also play on iPhone
function useShown(): boolean {
  const [shown, setShown] = useState(false)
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
  return shown
}

function Spinner() {
  return <span className="block h-12 w-12 animate-spin rounded-full border-[3px] border-white/25 border-t-white" />
}

// Plain full-teal screen with everything centred: used for "waiting" and "done" moments
function CenterScreen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Shell label={label}>
      <div
        className="flex min-h-full flex-col items-center bg-primary px-6 text-center text-white"
        style={{ paddingTop: SAFE_TOP, paddingBottom: SAFE_BOTTOM }}
      >
        <div className="self-start md:self-center">
          <Logo size={30} tone="light" />
        </div>
        <div className="flex w-full max-w-md flex-1 flex-col items-center justify-center py-10">{children}</div>
      </div>
    </Shell>
  )
}

/* ---------- Locked: the owner needs to pay ---------- */

type PaywallProps = {
  variant: 'trial_ended' | 'ended'
  priceKobo?: number | null
  launch?: { isLaunch: boolean; slotsLeft: number; slotsTotal: number; yourNumber: number | null } | null
  busy: boolean
  error: string
  checking: boolean
  note: string
  onPay: () => void
  onTransfer: () => void
  onReports: () => void
  onCheck: () => void
}

export function PaywallScreen({ variant, priceKobo, launch, busy, error, checking, note, onPay, onTransfer, onReports, onCheck }: PaywallProps) {
  const trial = variant === 'trial_ended'
  const link = 't-label flex h-11 items-center px-1 text-text-secondary underline decoration-border-strong underline-offset-4'

  return (
    <Shell label={trial ? 'Your free trial has ended' : 'Your subscription has ended'}>
      <div className="grid min-h-full md:grid-cols-2">
        <section
          className="flex flex-col bg-primary px-6 pb-10 text-white md:justify-between md:px-12 md:pb-12 md:pt-12"
          style={{ paddingTop: SAFE_TOP }}
        >
          <Logo size={30} tone="light" />

          <div className="mt-10 md:mt-0">
            <h1 className="text-[32px] font-semibold leading-[1.1] tracking-tight md:text-[44px]">
              {trial ? 'Your free trial has ended' : 'Your subscription has ended'}
            </h1>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-white/80">
              {trial
                ? 'Subscribe to keep taking orders. Your reports and records are safe, and you can still view them.'
                : 'Subscribe again to keep taking orders. Your reports and records are safe, and you can still view them.'}
            </p>
          </div>

          <div className="mt-9 md:mt-0">
            <p className="flex items-baseline gap-2">
              <span className="text-[56px] font-semibold leading-none tracking-tight md:text-[72px]">{priceLabel(priceKobo)}</span>
              <span className="text-lg text-white/70">a month</span>
            </p>
            <p className="mt-2 text-[15px] text-accent">That is about {pricePerDayLabel(priceKobo)} a day for your whole kitchen.</p>
            {launch?.isLaunch && (
              <p className="mt-3 inline-block rounded-full bg-white/15 px-3 py-1 text-[13px] font-medium text-white">
                Launch price: {launch.slotsLeft} of {launch.slotsTotal} slots left
                {launch.yourNumber ? ` - you would be kitchen #${launch.yourNumber}` : ''}
              </p>
            )}
          </div>
        </section>

        <section className="flex flex-col bg-white px-6 pt-8 md:px-12 md:pt-12">
          <h2 className="t-h3 text-text-primary">What you get</h2>
          <ul className="mt-3 divide-y divide-border">
            {planFeatures().map((f) => (
              <li key={f} className="flex items-center gap-3 py-3.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-light text-primary">
                  <Check size={14} strokeWidth={3} />
                </span>
                <span className="t-body text-text-primary">{f}</span>
              </li>
            ))}
          </ul>

          <div
            className="sticky bottom-0 z-10 -mx-6 mt-auto border-t border-border bg-white px-6 pt-4 md:static md:mx-0 md:border-0 md:px-0 md:pt-8"
            style={{ paddingBottom: SAFE_BOTTOM }}
          >
            {error && <p className="t-body mb-3 text-danger">{error}</p>}
            <button onClick={onPay} disabled={busy} className="btn-primary h-14 w-full text-[15px]">
              <Lock size={17} /> {busy ? 'Opening payment...' : `Pay ${priceLabel(priceKobo)} securely`}
            </button>
            <p className="t-small mt-2 text-center text-text-secondary">
              Card payment by Paystack. Cancel any time.
            </p>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5">
              <button onClick={onReports} className={link}>
                View reports
              </button>
              <button onClick={onTransfer} className={link}>
                Pay by bank transfer
              </button>
              <button onClick={onCheck} disabled={checking} className={link}>
                {checking ? 'Checking...' : 'I have already paid'}
              </button>
            </div>
            {note && <p className="t-small mt-1 text-center text-text-secondary">{note}</p>}
          </div>
        </section>
      </div>
    </Shell>
  )
}

/* ---------- Locked: staff cannot pay, so they are told who can ---------- */

export function PausedScreen({
  orgName,
  checking,
  note,
  onCheck,
  onCloseShift,
}: {
  orgName: string
  checking: boolean
  note: string
  onCheck: () => void
  onCloseShift: () => void
}) {
  return (
    <CenterScreen label="Orders are paused">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15">
        <Lock size={28} />
      </span>
      <h1 className="mt-6 text-[30px] font-semibold leading-tight tracking-tight">Orders are paused</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-white/80">
        {orgName ? `${orgName} needs` : 'This business needs'} to renew its subscription. Please ask the owner to renew.
        Your sales records are safe.
      </p>
      <button
        onClick={onCheck}
        disabled={checking}
        className="btn-primary mt-8 h-14 w-full bg-white text-[15px] text-primary [--state-layer:#12566B]"
      >
        <RefreshCw size={17} className={checking ? 'animate-spin' : ''} /> Check again
      </button>
      <button onClick={onCloseShift} className="t-label mt-2 h-11 text-white/80 underline underline-offset-4">
        Close my shift
      </button>
      {note && <p className="t-small mt-2 text-white/80">{note}</p>}
    </CenterScreen>
  )
}

/* ---------- On the way to Paystack ---------- */

export function RedirectScreen({ title = 'Taking you to Paystack', note }: { title?: string; note?: string }) {
  return (
    <CenterScreen label={title}>
      <Spinner />
      <h1 className="mt-8 text-[26px] font-semibold leading-tight tracking-tight">{title}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-white/80">
        {note ?? 'Your payment page is opening. When you finish paying, you will come straight back here.'}
      </p>
      <p className="t-small mt-6 text-white/60">Please do not close this page.</p>
    </CenterScreen>
  )
}

/* ---------- Back from Paystack, waiting for the bank to confirm ---------- */

export function ConfirmingScreen() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 8000)
    return () => clearTimeout(id)
  }, [])

  return (
    <CenterScreen label="Confirming your payment">
      <Spinner />
      <h1 className="mt-8 text-[26px] font-semibold leading-tight tracking-tight">Confirming your payment</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-white/80">
        {slow ? 'Still waiting for your bank. This can take a little longer. Please stay on this page.' : 'This takes a few seconds.'}
      </p>
    </CenterScreen>
  )
}

/* ---------- Paid ---------- */

export function SuccessScreen({
  orgName,
  amountText,
  paidUntil,
  onContinue,
}: {
  orgName: string
  amountText: string
  paidUntil: string | null
  onContinue: () => void
}) {
  const shown = useShown()
  const date = formatDate(paidUntil)
  // The one moment of motion in the whole flow: the ring settles, the tick draws, then the words arrive
  const rise = (delay: string) =>
    `transition-[opacity,transform] duration-500 ease-standard motion-reduce:transition-none ${
      shown ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'
    } ${delay}`

  return (
    <CenterScreen label="You are subscribed">
      <span
        className={`flex h-24 w-24 items-center justify-center rounded-full bg-white text-primary transition-[transform,opacity] duration-500 ease-spring motion-reduce:transition-none ${
          shown ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
        }`}
      >
        <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path
            d="M5 12.5l4.5 4.5L19 7.5"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={shown ? 0 : 1}
            style={{ transition: 'stroke-dashoffset 500ms ease-out 350ms' }}
          />
        </svg>
      </span>

      <h1 className={`mt-8 text-[32px] font-semibold leading-tight tracking-tight ${rise('delay-[500ms]')}`}>You are subscribed</h1>
      <p className={`mt-3 text-[15px] leading-relaxed text-white/80 ${rise('delay-[600ms]')}`}>
        Thank you. {orgName ? `${orgName} is` : 'Your business is'} all set and orders are open.
      </p>

      {(amountText || date) && (
        <dl className={`mt-8 w-full divide-y divide-white/20 border-y border-white/20 text-left text-[15px] ${rise('delay-[700ms]')}`}>
          {amountText && (
            <div className="flex items-center justify-between py-3">
              <dt className="text-white/75">Paid today</dt>
              <dd className="font-medium">{amountText}</dd>
            </div>
          )}
          {date && (
            <div className="flex items-center justify-between py-3">
              <dt className="text-white/75">Paid until</dt>
              <dd className="font-medium">{date}</dd>
            </div>
          )}
        </dl>
      )}

      <div className={`mt-8 w-full ${rise('delay-[800ms]')}`}>
        <button onClick={onContinue} className="btn-primary h-14 w-full bg-white text-[15px] text-primary [--state-layer:#12566B]">
          Start taking orders
        </button>
      </div>
    </CenterScreen>
  )
}

/* ---------- Paid, but we cannot see it yet ---------- */

export function DelayedScreen({
  checking,
  onCheck,
  onLater,
  onHelp,
}: {
  checking: boolean
  onCheck: () => void
  onLater: () => void
  onHelp: () => void
}) {
  return (
    <CenterScreen label="Your payment is still being confirmed">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15">
        <Clock size={28} />
      </span>
      <h1 className="mt-6 text-[28px] font-semibold leading-tight tracking-tight">We are still confirming your payment</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-white/80">
        This can take a few minutes. If your bank took the money, it will show here soon. You do not need to pay again.
      </p>
      <button
        onClick={onCheck}
        disabled={checking}
        className="btn-primary mt-8 h-14 w-full bg-white text-[15px] text-primary [--state-layer:#12566B]"
      >
        <RefreshCw size={17} className={checking ? 'animate-spin' : ''} /> Check again
      </button>
      <button onClick={onLater} className="t-label mt-2 h-11 text-white/80 underline underline-offset-4">
        Go to my subscription
      </button>
      <button onClick={onHelp} className="t-label h-11 text-white/80 underline underline-offset-4">
        Chat with us
      </button>
    </CenterScreen>
  )
}