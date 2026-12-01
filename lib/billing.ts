// lib/billing.ts
import { supabase } from './supabase'

export type BillingPhase = 'founding' | 'trial' | 'trial_ended' | 'active' | 'grace' | 'expired'

export type Billing = {
  phase: BillingPhase
  locked: boolean
  endsAt: string | null
  daysLeft: number | null
}

// Until Paystack is connected, owners subscribe by chatting on WhatsApp
const BILLING_WHATSAPP = '2349050778673'
export const PRICE_LABEL = '₦10,000'

const PHASES: BillingPhase[] = ['founding', 'trial', 'trial_ended', 'active', 'grace', 'expired']
const CACHE_KEY = 'chopdesk_billing'

export function subscribeLink(orgName: string): string {
  const text = `Hi, I want to subscribe ${orgName || 'my kitchen'} to Chopdesk (${PRICE_LABEL} per month).`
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
  }
}

/** Asks the server for the billing state of a business. Returns null if it cannot be reached. */
export async function fetchBilling(orgId: string): Promise<Billing | null> {
  try {
    const { data, error } = await supabase.rpc('my_billing', { p_org: orgId })
    if (error) return null
    return parse(data)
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
      body: { org_id: orgId, return_url: `${window.location.origin}/dashboard/subscription/` },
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
