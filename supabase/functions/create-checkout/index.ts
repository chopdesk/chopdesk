// create-checkout (billing step 3)
// Called by the app when an owner taps Subscribe. Runs on Deno inside Supabase.
// Checks the caller is a signed-in OWNER of the business, then starts a Paystack
// transaction with the monthly plan and the business id in the metadata.
// Returns { url } for the app to open. The money side is finished by paystack-webhook.
//
// Deploy with --no-verify-jwt. The login check is done below with auth.getUser().
// Needs the secret PAYSTACK_SECRET_KEY. SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY are given to the function by Supabase itself.

import { createClient } from 'npm:@supabase/supabase-js@2'

const PLAN_CODE = 'PLN_a6kobbj37f8d826'
const STANDARD_AMOUNT_KOBO = 1_000_000 // NGN 10,000. A business on any other price must have its own paystack_plan_code.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const secret = Deno.env.get('PAYSTACK_SECRET_KEY')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!secret || !supabaseUrl || !anonKey || !serviceKey) {
    console.error('create-checkout: missing secret or Supabase settings')
    return json({ error: 'Payments are not set up yet.' }, 500)
  }

  // 1. Who is calling?
  const authHeader = req.headers.get('Authorization') ?? ''
  const token = authHeader.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Please sign in again.' }, 401)

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser(token)
  const email = userData?.user?.email
  if (userError || !userData?.user || !email) {
    return json({ error: 'Please sign in again.' }, 401)
  }

  // 2. Which business, and is the caller its owner?
  // deno-lint-ignore no-explicit-any
  let body: any = {}
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Bad request.' }, 400)
  }
  const orgId = typeof body?.org_id === 'string' ? body.org_id : ''
  if (!UUID_RE.test(orgId)) return json({ error: 'Bad request.' }, 400)

  const { data: isOwner, error: ownerError } = await userClient.rpc('is_org_owner', { p_org: orgId })
  if (ownerError) {
    console.error('create-checkout: owner check failed', ownerError.message)
    return json({ error: 'Could not check your access. Try again.' }, 500)
  }
  if (isOwner !== true) return json({ error: 'Only the owner can subscribe.' }, 403)

  // 3. Should this business be paying at all right now?
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: org, error: orgError } = await admin
    .from('organizations')
    .select('is_founding, subscription_status, paystack_subscription_code, plan_amount_kobo, paystack_plan_code')
    .eq('id', orgId)
    .maybeSingle()
  if (orgError || !org) {
    console.error('create-checkout: business lookup failed', orgError?.message)
    return json({ error: 'Could not find this business.' }, 500)
  }
  if (org.is_founding) {
    return json({ error: 'This business is a founding customer and does not need to pay.' }, 400)
  }
  if (org.paystack_subscription_code && org.subscription_status !== 'canceled') {
    return json(
      { error: 'This business already has a monthly subscription. Contact support if the card needs changing.' },
      409,
    )
  }

  // 3b. The database picks this business's price and Paystack plan: the launch price
  // while launch slots last, the standard price after. It also holds a slot for a short time.
  const { data: priced, error: priceError } = await admin.rpc('reserve_checkout_price', { p_org: orgId })
  if (priceError || !priced) {
    console.error('create-checkout: could not set the price for', orgId, priceError?.message)
    return json({ error: 'Could not work out the price for this business. Please contact support.' }, 500)
  }
  const amountKobo = Number(priced.amount_kobo)
  const planCode = String(priced.plan_code ?? '')
  if (!Number.isInteger(amountKobo) || amountKobo <= 0 || !planCode) {
    console.error('create-checkout: bad price or plan for', orgId)
    return json({ error: 'This business needs its plan set up. Please contact support.' }, 500)
  }

  // 4. Optional: where Paystack sends the owner back to after paying.
  let callbackUrl: string | undefined
  if (typeof body?.return_url === 'string') {
    try {
      const u = new URL(body.return_url)
      if (u.protocol === 'https:' || u.protocol === 'http:') callbackUrl = u.toString()
    } catch {
      // ignore a bad address; Paystack will use its own page
    }
  }

  // 4b. Optional: where Paystack sends the owner if they close the payment page without paying.
  let cancelUrl: string | undefined
  if (typeof body?.cancel_url === 'string') {
    try {
      const u = new URL(body.cancel_url)
      if (u.protocol === 'https:' || u.protocol === 'http:') cancelUrl = u.toString()
    } catch {
      // ignore a bad address
    }
  }
  // 5. Start the Paystack transaction. The plan code makes it a monthly subscription.
  let paystackRes: Response
  try {
    paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        amount: amountKobo,
        currency: 'NGN',
        plan: planCode,
        callback_url: callbackUrl,
        metadata: { org_id: orgId, cancel_action: cancelUrl },
      }),
    })
  } catch (e) {
    console.error('create-checkout: could not reach Paystack', String(e))
    return json({ error: 'Could not reach Paystack. Try again.' }, 502)
  }

  // deno-lint-ignore no-explicit-any
  const result: any = await paystackRes.json().catch(() => null)
  const url = result?.data?.authorization_url
  if (!paystackRes.ok || result?.status !== true || typeof url !== 'string') {
    console.error('create-checkout: Paystack refused', paystackRes.status, result?.message)
    return json({ error: 'Paystack could not start the payment. Try again.' }, 502)
  }

  console.log('create-checkout: started payment', result?.data?.reference, 'for', orgId)
  return json({ url, reference: result.data.reference })
})
