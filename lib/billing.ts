// lib/billing.ts
import { supabase } from './supabase'

export type BillingPhase = 'founding' | 'trial' | 'trial_ended' | 'active' | 'grace' | 'expired'

export type Billing = {
  phase: BillingPhase
  locked: boolean
  endsAt: string | null
  daysLeft: number | null
  priceKobo: number
  launch: LaunchOffer | null
}

/** The launch-price offer: how many slots are left and which number this business would be. */
export type LaunchOffer = {
  isLaunch: boolean
  slotsLeft: number
  slotsTotal: number
  yourNumber: number | null
  rateEndsAt: string | null
}

// Until Paystack is connected, owners subscribe by chatting on WhatsApp
const BILLING_WHATSAPP = '2349050778673'
export const PRICE_LABEL = '\u20A610,000'
export const PRICE_PER_DAY_LABEL = '\u20A6333'

/** The price every business pays unless a launch rate is set on it: NGN 10,000 */
export const STANDARD_PRICE_KOBO = 1_000_000

/** Shows a price in kobo as naira, like N10,000. Falls back to the standard price if the server did not say. */
export function priceLabel(kobo?: number | null): string {
  const k = typeof kobo === 'number' && kobo > 0 ? kobo : STANDARD_PRICE_KOBO
  return '\u20A6' + Math.round(k / 100).toLocaleString('en-NG')
}

/** Rough price per day, for the line under the price */
export function pricePerDayLabel(kobo?: number | null): string {
  const k = typeof kobo === 'number' && kobo > 0 ? kobo : STANDARD_PRICE_KOBO
  return '\u20A6' + Math.round(k / 100 / 30).toLocaleString('en-NG')
}

/** What the owner gets for the price. Short, plain, and true to what the app does today. */
export function planFeatures(maxPeople = 5): string[] {
  return [
    'Orders, stock and shifts for your whole kitchen',
    'Take orders by voice',
    `Up to ${maxPeople} people on one price`,
    'Reports and records that always stay yours',
  ]
}

/** 12 December 2026 */
export function formatDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

const PHASES: BillingPhase[] = ['founding', 'trial', 'trial_ended', 'active', 'grace', 'expired']
const CACHE_KEY = 'chopdesk_billing'

export function subscribeLink(orgName: string, priceKobo?: number | null): string {
  const text = `Hi, I want to subscribe ${orgName || 'my kitchen'} to Chopdesk (${priceLabel(priceKobo)} per month).`
  return `https://wa.me/${BILLING_WHATSAPP}?text=${encodeURIComponent(text)}`
}

function parse(data: unknown): Billing | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  const phase = d.phase
  if (typeof phase !== 'string' || !PHASES.includes(phase as BillingPhase)) return null
  return {
    phase: phase as BillingPhase,
    locked: d.locked === true,
    endsAt: typeof d.ends_at === 'string' ? d.ends_at : null,
    daysLeft: typeof d.days_left === 'number' ? d.days_left : null,
    priceKobo: typeof d.plan_amount_kobo === 'number' && d.plan_amount_kobo > 0 ? d.plan_amount_kobo : STANDARD_PRICE_KOBO,
    launch: null,
  }
}

function parseLaunch(data: unknown): { offer: LaunchOffer; amountKobo: number } | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  if (typeof d.amount_kobo !== 'number' || d.amount_kobo <= 0) return null
  return {
    amountKobo: d.amount_kobo,
    offer: {
      isLaunch: d.is_launch === true,
      slotsLeft: typeof d.slots_left === 'number' ? d.slots_left : 0,
      slotsTotal: typeof d.slots_total === 'number' ? d.slots_total : 0,
      yourNumber: typeof d.your_number === 'number' ? d.your_number : null,
      rateEndsAt: typeof d.rate_ends_at === 'string' ? d.rate_ends_at : null,
    },
  }
}

/** Asks the server for the billing state of a business. Returns null if it cannot be reached. */
export async function fetchBilling(orgId: string): Promise<Billing | null> {
  try {
    const [billingRes, offerRes] = await Promise.all([
      supabase.rpc('my_billing', { p_org: orgId }),
      supabase.rpc('my_launch_offer', { p_org: orgId }),
    ])
    if (billingRes.error) return null
    const billing = parse(billingRes.data)
    if (!billing) return null
    const found = offerRes.error ? null : parseLaunch(offerRes.data)
    // Only a business that is not paying right now is shown the offer price.
    // A paying business keeps the price it already pays.
    const notPaying = billing.phase === 'trial' || billing.phase === 'trial_ended' || billing.phase === 'expired'
    if (found && notPaying) {
      return { ...billing, priceKobo: found.amountKobo, launch: found.offer }
    }
    return billing
  } catch {
    return null
  }
}

/** Last known answer, so the lock screen can show instantly while the app re-checks. */
export function readBillingCache(orgId: string): Billing | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as { orgId?: string; billing?: Billing }
    const b = saved.billing
    if (saved.orgId !== orgId || !b) return null
    if (!PHASES.includes(b.phase) || typeof b.locked !== 'boolean') return null
    return b
  } catch {
    return null
  }
}

export function writeBillingCache(orgId: string, billing: Billing): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ orgId, billing }))
  } catch {
    // storage unavailable - the lock screen still works, just without the local copy
  }
}
/** Asks the server to start a Paystack card payment. Returns the address to open, or a message to show. */
export async function startCheckout(orgId: string): Promise<{ url: string } | { error: string }> {
  const fallback = 'Could not start the payment. Please try again.'
  try {
    const { data, error } = await supabase.functions.invoke('create-checkout', {
      body: {
        org_id: orgId,
        return_url: `${window.location.origin}/dashboard/subscription/`,
        // where Paystack sends the owner if they close the payment page without paying
        cancel_url: `${window.location.origin}/dashboard/subscription/?cancelled=1`,
      },
    })
    if (error) {
      // the server's own message (for example "Only the owner can subscribe.") is in the response body
      const response = (error as { context?: unknown }).context
      if (response instanceof Response) {
        const body = (await response.json().catch(() => null)) as { error?: unknown } | null
        if (body && typeof body.error === 'string') return { error: body.error }
      }
      return { error: fallback }
    }
    const url = (data as { url?: unknown } | null)?.url
    if (typeof url === 'string' && url.startsWith('https://')) return { url }
    return { error: fallback }
  } catch {
    return { error: 'Could not reach the server. Check your internet and try again.' }
  }
}

/** Turns a failed Edge Function call into a sentence for the screen. */
async function functionError(error: unknown, fallback: string): Promise<string> {
  const response = (error as { context?: unknown } | null)?.context
  if (response instanceof Response) {
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    if (body && typeof body.error === 'string') return body.error
  }
  return fallback
}

export type Subscription = {
  status: 'trialing' | 'active' | 'past_due' | 'canceled'
  isFounding: boolean
  trialEndsAt: string | null
  paidUntil: string | null
  hasCardPlan: boolean
  maxPeople: number
}

/** The owner's subscription facts. Returns null for anyone who is not the owner, or if the server cannot be reached. */
export async function fetchSubscription(orgId: string): Promise<Subscription | null> {
  try {
    const { data, error } = await supabase.rpc('my_subscription', { p_org: orgId })
    if (error || !data || typeof data !== 'object') return null
    const d = data as Record<string, unknown>
    const status = d.status
    if (status !== 'trialing' && status !== 'active' && status !== 'past_due' && status !== 'canceled') return null
    return {
      status,
      isFounding: d.is_founding === true,
      trialEndsAt: typeof d.trial_ends_at === 'string' ? d.trial_ends_at : null,
      paidUntil: typeof d.paid_until === 'string' ? d.paid_until : null,
      hasCardPlan: d.has_card_plan === true,
      maxPeople: typeof d.max_people === 'number' ? d.max_people : 5,
    }
  } catch {
    return null
  }
}

export type PaymentRow = { reference: string; amountKobo: number; currency: string; paidAt: string }

/** The last payments for a business. Owners only (the database enforces it). */
export async function fetchPayments(orgId: string): Promise<PaymentRow[]> {
  try {
    const { data, error } = await supabase
      .from('billing_payments')
      .select('reference, amount_kobo, currency, paid_at')
      .eq('org_id', orgId)
      .order('paid_at', { ascending: false })
      .limit(12)
    if (error || !data) return []
    return data.map((r) => ({
      reference: String(r.reference),
      amountKobo: Number(r.amount_kobo),
      currency: String(r.currency),
      paidAt: String(r.paid_at),
    }))
  } catch {
    return []
  }
}

/** card_link: returns Paystack's page to change the card. cancel: stops the monthly charge. */
export async function manageSubscription(
  orgId: string,
  action: 'card_link' | 'cancel'
): Promise<{ url: string } | { ok: true } | { error: string }> {
  const fallback = 'Something went wrong. Please try again.'
  try {
    const { data, error } = await supabase.functions.invoke('manage-subscription', {
      body: { org_id: orgId, action },
    })
    if (error) return { error: await functionError(error, fallback) }
    if (action === 'card_link') {
      const url = (data as { url?: unknown } | null)?.url
      if (typeof url === 'string' && url.startsWith('https://')) return { url }
      return { error: fallback }
    }
    return { ok: true }
  } catch {
    return { error: 'Could not reach the server. Check your internet and try again.' }
  }
}

// ---- "Did this person just go to pay?" memory ----
// Saved just before the owner leaves for Paystack, so the app can welcome them back
// properly even if they return a different way (Back button, reopening the app).
const CHECKOUT_KEY = 'chopdesk_checkout'
const CHECKOUT_MAX_AGE_MS = 3 * 60 * 60 * 1000

export function markCheckoutStarted(orgId: string, phase: BillingPhase | null): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(CHECKOUT_KEY, JSON.stringify({ orgId, phase, at: Date.now() }))
  } catch {
    // storage unavailable - the return page still works from the payment reference
  }
}

export function readCheckoutStarted(orgId: string): { phase: BillingPhase | null } | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(CHECKOUT_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as { orgId?: string; phase?: string | null; at?: number }
    if (saved.orgId !== orgId || typeof saved.at !== 'number') return null
    if (Date.now() - saved.at > CHECKOUT_MAX_AGE_MS) return null
    const phase = PHASES.includes(saved.phase as BillingPhase) ? (saved.phase as BillingPhase) : null
    return { phase }
  } catch {
    return null
  }
}

export function clearCheckoutStarted(): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(CHECKOUT_KEY)
  } catch {
    // ignore
  }
}

// ---- Tell the rest of the app the billing state changed ----
// The Subscription page learns about a payment first. This lets the lock screen know straight away,
// so the owner is never shown a lock screen right after paying.
const BILLING_EVENT = 'chopdesk:billing'

export function announceBilling(orgId: string, billing: Billing): void {
  if (typeof window === 'undefined') return
  writeBillingCache(orgId, billing)
  window.dispatchEvent(new CustomEvent<Billing>(BILLING_EVENT, { detail: billing }))
}

export function listenBilling(handler: (billing: Billing) => void): () => void {
  const onEvent = (e: Event) => handler((e as CustomEvent<Billing>).detail)
  window.addEventListener(BILLING_EVENT, onEvent)
  return () => window.removeEventListener(BILLING_EVENT, onEvent)
}