// paystack-webhook (billing step 3)
// Receives events from Paystack. Runs on Deno inside Supabase, not in the Next.js app.
// This version handles charge.success only. Other events are accepted and ignored.
//
// Needs these secrets: PAYSTACK_SECRET_KEY (typed by Judah with `supabase secrets set`).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are given to the function by Supabase itself.

import { createClient } from 'npm:@supabase/supabase-js@2'

// A real subscription payment is NGN 10,000 = 1,000,000 kobo. Anything smaller is ignored.
const MIN_AMOUNT_KOBO = 1_000_000

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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

  // deno-lint-ignore no-explicit-any
  let event: any
  try {
    event = JSON.parse(raw)
  } catch {
    return json({ error: 'bad json' }, 400)
  }

  if (event?.event !== 'charge.success') {
    return json({ ok: true, ignored: String(event?.event ?? 'unknown') })
  }

  const d = event.data ?? {}
  const reference = typeof d.reference === 'string' ? d.reference : ''
  const amount = Number(d.amount)
  const currency = typeof d.currency === 'string' ? d.currency : ''
  const customerCode =
    typeof d.customer?.customer_code === 'string' ? d.customer.customer_code : null

  if (
    d.status !== 'success' ||
    !reference ||
    !Number.isInteger(amount) ||
    currency !== 'NGN' ||
    amount < MIN_AMOUNT_KOBO
  ) {
    console.warn('paystack-webhook: ignored a payment that is not a subscription payment', reference)
    return json({ ok: true, ignored: 'not a subscription payment' })
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Which business paid? First payment: metadata.org_id. Renewals: the customer code.
  let orgId: string | null = null
  const metaOrg = d.metadata?.org_id
  if (typeof metaOrg === 'string' && UUID_RE.test(metaOrg)) {
    orgId = metaOrg
  } else if (customerCode) {
    const { data, error } = await supabase
      .from('organizations')
      .select('id')
      .eq('paystack_customer_code', customerCode)
      .limit(2)
    if (error) {
      console.error('paystack-webhook: lookup failed', error.message)
      return json({ error: 'database error' }, 500)
    }
    if (data && data.length === 1) orgId = data[0].id
  }

  if (!orgId) {
    // Retrying will not help, so answer 200. The reference is in the log to fix by hand.
    console.error('paystack-webhook: no business matched for payment', reference)
    return json({ ok: true, ignored: 'no business matched' })
  }

  const { data: result, error } = await supabase.rpc('apply_payment', {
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

  console.log('paystack-webhook: payment', reference, 'result', result)
  return json({ ok: true, result })
})
