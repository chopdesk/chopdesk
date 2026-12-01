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
      body: { org_id: orgId, return_url: `${window.location.origin}/dashboard/` },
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
