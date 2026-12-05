// deno-lint-ignore-file no-explicit-any
// paystack-webhook (billing step 3, hardened)
// Receives events from Paystack. Runs on Deno inside Supabase, not in the Next.js app.
//
// Events handled:
//   charge.success             asks Paystack to verify the payment, then apply_payment
//   subscription.create        apply_billing_event (stores the Paystack codes)
//   invoice.payment_failed     apply_billing_event (active becomes past_due)
//   subscription.disable       apply_billing_event (becomes canceled)
//   subscription.not_renew     apply_billing_event (becomes canceled)
// Every other event is accepted and ignored.
//
// A payment is only trusted after we ask Paystack about it ourselves (transaction verify).
// The exact amount is then checked inside the database: apply_payment compares it
// with the business's plan_amount_kobo.
//
// Needs the secret PAYSTACK_SECRET_KEY (typed by Judah with `supabase secrets set`).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are given to the function by Supabase itself.

import { createClient } from 'npm:@supabase/supabase-js@2'

type Db = ReturnType<typeof createClient>

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const BILLING_EVENTS = new Set([
  'subscription.create',
  'invoice.payment_failed',
  'subscription.disable',
  'subscription.not_renew',
])

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function hmacSha512Hex(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body))
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

// Compare two strings without stopping at the first difference.
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

function metaOrgId(d: Record<string, any>): string | null {
  const m = d?.metadata?.org_id
  return typeof m === 'string' && UUID_RE.test(m) ? m : null
}

function customerCodeOf(d: Record<string, any>): string | null {
  const c = d?.customer?.customer_code
  return typeof c === 'string' && c ? c : null
}

type Verified =
  | { kind: 'ok'; tx: Record<string, any> }
  | { kind: 'rejected'; reason: string }
  | { kind: 'retry'; reason: string }

// Ask Paystack about this payment. The event we received is never trusted on its own.
async function verifyTransaction(secret: string, reference: string): Promise<Verified> {
  let res: Response
  try {
    res = await fetch(
      'https://api.paystack.co/transaction/verify/' + encodeURIComponent(reference),
      { headers: { Authorization: `Bearer ${secret}` } },
    )
  } catch (e) {
    return { kind: 'retry', reason: 'could not reach Paystack: ' + String(e) }
  }
  if (res.status === 400 || res.status === 404) {
    return { kind: 'rejected', reason: 'Paystack does not know this reference' }
  }
  const body = await res.json().catch(() => null)
  if (!res.ok || body?.status !== true || !body?.data) {
    return { kind: 'retry', reason: 'Paystack verify failed with status ' + res.status }
  }
  return { kind: 'ok', tx: body.data }
}

async function handleCharge(db: Db, secret: string, d: Record<string, any>): Promise<Response> {
  const reference = typeof d.reference === 'string' ? d.reference : ''
  if (d.status !== 'success' || !reference) {
    console.warn('paystack-webhook: ignored a charge that is not a success', reference)
    return json({ ok: true, ignored: 'not a successful payment' })
  }

  // 1. Ask Paystack. From here on we use ONLY what Paystack tells us, not the event.
  const check = await verifyTransaction(secret, reference)
  if (check.kind === 'retry') {
    // 500 makes Paystack send the event again later.
    console.error('paystack-webhook: could not verify', reference, check.reason)
    return json({ error: 'could not verify payment' }, 500)
  }
  if (check.kind === 'rejected') {
    console.error('paystack-webhook: payment rejected', reference, check.reason)
    return json({ ok: true, ignored: 'payment not verified' })
  }
  const tx = check.tx

  const amount = Number(tx.amount)
  const currency = typeof tx.currency === 'string' ? tx.currency : ''
  if (
    tx.status !== 'success' ||
    tx.reference !== reference ||
    !Number.isInteger(amount) ||
    currency !== 'NGN'
  ) {
    console.error('paystack-webhook: verified payment failed the basic checks', reference)
    return json({ ok: true, ignored: 'payment failed checks' })
  }

  // 2. Which business paid? First payment: metadata.org_id (set by our own create-checkout).
  //    Renewals: the Paystack customer code.
  const customerCode = customerCodeOf(tx)
  let orgId = metaOrgId(tx)
  if (!orgId && customerCode) {
    const { data, error } = await db
      .from('organizations')
      .select('id')
      .eq('paystack_customer_code', customerCode)
      .limit(2)
    if (error) {
      console.error('paystack-webhook: lookup failed', error.message)
      return json({ error: 'database error' }, 500)
    }
    if (data && data.length === 1) orgId = (data[0] as { id: string }).id
  }

  if (!orgId) {
    // Retrying will not help, so answer 200. The reference is in the log to fix by hand.
    console.error('paystack-webhook: no business matched for payment', reference)
    return json({ ok: true, ignored: 'no business matched' })
  }

  // 3. The database checks the exact amount and currency, and saves the payment.
  const { data: result, error } = await db.rpc('apply_payment', {
    p_org: orgId,
    p_reference: reference,
    p_amount_kobo: amount,
    p_currency: currency,
    p_customer_code: customerCode,
  })

  if (error) {
    // 500 makes Paystack send the event again. apply_payment is safe to repeat.
    console.error('paystack-webhook: apply_payment failed', error.message)
    return json({ error: 'database error' }, 500)
  }

  if (result !== 'applied' && result !== 'duplicate') {
    // Money arrived but was NOT applied (wrong amount, wrong currency, unknown business).
    // The reference is in the log so it can be sorted out by hand.
    console.error('paystack-webhook: payment NOT applied', reference, 'result', result)
  } else {
    console.log('paystack-webhook: payment', reference, 'result', result)
  }
  return json({ ok: true, result })
}

async function handleBillingEvent(
  db: Db,
  type: string,
  d: Record<string, any>,
): Promise<Response> {
  // The subscription code sits in a different place depending on the event.
  const rawCode = d.subscription_code ?? d.subscription?.subscription_code
  const subscriptionCode = typeof rawCode === 'string' && rawCode ? rawCode : null
  const customerCode = customerCodeOf(d)

  const { data: result, error } = await db.rpc('apply_billing_event', {
    p_event: type,
    p_org: metaOrgId(d),
    p_customer_code: customerCode,
    p_subscription_code: subscriptionCode,
  })

  if (error) {
    console.error('paystack-webhook: apply_billing_event failed', type, error.message)
    return json({ error: 'database error' }, 500)
  }

  if (result === 'no_org') {
    console.error('paystack-webhook: no business matched for', type, subscriptionCode, customerCode)
    // subscription.create can arrive before the payment saved the customer code.
    // Answer 500 so Paystack sends it again later. Other events: nothing to retry.
    if (type === 'subscription.create') {
      return json({ error: 'business not found yet' }, 500)
    }
    return json({ ok: true, ignored: 'no business matched' })
  }

  console.log('paystack-webhook:', type, 'result', result)
  return json({ ok: true, result })
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return json({ error: 'method not allowed' }, 405)
  }

  const secret = Deno.env.get('PAYSTACK_SECRET_KEY')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!secret || !supabaseUrl || !serviceKey) {
    console.error('paystack-webhook: missing secret or Supabase settings')
    return json({ error: 'not configured' }, 500)
  }

  // The signature is made from the RAW body, so read it as text before parsing.
  const raw = await req.text()
  const sent = (req.headers.get('x-paystack-signature') ?? '').toLowerCase()
  const expected = await hmacSha512Hex(secret, raw)
  if (!sent || !safeEqual(sent, expected)) {
    return json({ error: 'bad signature' }, 401)
  }

  let event: any
  try {
    event = JSON.parse(raw)
  } catch {
    return json({ error: 'bad json' }, 400)
  }

  const type = typeof event?.event === 'string' ? event.event : ''
  const data = event?.data ?? {}

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  if (type === 'charge.success') return await handleCharge(db, secret, data)
  if (BILLING_EVENTS.has(type)) return await handleBillingEvent(db, type, data)

  return json({ ok: true, ignored: type || 'unknown' })
})
