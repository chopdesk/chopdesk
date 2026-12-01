// manage-subscription (billing step 3, Subscription page)
// Called by the app when an owner taps "Update card" or "Cancel subscription".
// Runs on Deno inside Supabase. Checks the caller is a signed-in OWNER of the business.
//
//   action "card_link"  returns { url }: Paystack's page to change the card
//   action "cancel"     stops the monthly auto-charge and marks the business canceled
//                       (access stays until paid_until plus the 3 grace days)
//
// Deploy with --no-verify-jwt. The login check is done below with auth.getUser().
// Needs the secret PAYSTACK_SECRET_KEY. SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY are given to the function by Supabase itself.

import { createClient } from 'npm:@supabase/supabase-js@2'

const PAYSTACK = 'https://api.paystack.co'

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

// One call to Paystack. ok is true only when Paystack says status: true.
// deno-lint-ignore no-explicit-any
async function paystack(secret: string, path: string, init: RequestInit = {}): Promise<{ ok: boolean; body: any }> {
  try {
    const res = await fetch(PAYSTACK + path, {
      ...init,
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    })
    const body = await res.json().catch(() => null)
    return { ok: res.ok && body?.status === true, body }
  } catch (e) {
    console.error('manage-subscription: could not reach Paystack', String(e))
    return { ok: false, body: null }
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const secret = Deno.env.get('PAYSTACK_SECRET_KEY')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!secret || !supabaseUrl || !anonKey || !serviceKey) {
    console.error('manage-subscription: missing secret or Supabase settings')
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
  if (userError || !userData?.user) return json({ error: 'Please sign in again.' }, 401)

  // 2. Which business and which action, and is the caller its owner?
  // deno-lint-ignore no-explicit-any
  let body: any = {}
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Bad request.' }, 400)
  }
  const orgId = typeof body?.org_id === 'string' ? body.org_id : ''
  const action = typeof body?.action === 'string' ? body.action : ''
  if (!UUID_RE.test(orgId) || (action !== 'card_link' && action !== 'cancel')) {
    return json({ error: 'Bad request.' }, 400)
  }

  const { data: isOwner, error: ownerError } = await userClient.rpc('is_org_owner', { p_org: orgId })
  if (ownerError) {
    console.error('manage-subscription: owner check failed', ownerError.message)
    return json({ error: 'Could not check your access. Try again.' }, 500)
  }
  if (isOwner !== true) return json({ error: 'Only the owner can manage the subscription.' }, 403)

  // 3. Does this business have a card subscription to manage?
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: org, error: orgError } = await admin
    .from('organizations')
    .select('paystack_subscription_code')
    .eq('id', orgId)
    .maybeSingle()
  if (orgError || !org) {
    console.error('manage-subscription: business lookup failed', orgError?.message)
    return json({ error: 'Could not find this business.' }, 500)
  }
  const code = org.paystack_subscription_code as string | null
  if (!code) {
    return json({ error: 'There is no monthly card subscription to manage for this business.' }, 400)
  }
  const codePath = encodeURIComponent(code)

  // 4a. Update card
  if (action === 'card_link') {
    const res = await paystack(secret, `/subscription/${codePath}/manage/link`)
    const url = res.body?.data?.link
    if (!res.ok || typeof url !== 'string') {
      console.error('manage-subscription: no card link', res.body?.message)
      return json({ error: 'Could not open the card page. Try again.' }, 502)
    }
    return json({ url })
  }

  // 4b. Cancel
  const found = await paystack(secret, `/subscription/${codePath}`)
  if (!found.ok) {
    console.error('manage-subscription: could not fetch subscription', found.body?.message)
    return json({ error: 'Could not reach Paystack. Try again.' }, 502)
  }

  const state = String(found.body?.data?.status ?? '')
  const emailToken = found.body?.data?.email_token
  const alreadyOff = state === 'cancelled' || state === 'complete' || state === 'non-renewing'

  if (!alreadyOff) {
    if (typeof emailToken !== 'string' || !emailToken) {
      console.error('manage-subscription: no email_token from Paystack')
      return json({ error: 'Could not cancel. Try again.' }, 502)
    }
    const off = await paystack(secret, '/subscription/disable', {
      method: 'POST',
      body: JSON.stringify({ code, token: emailToken }),
    })
    if (!off.ok) {
      console.error('manage-subscription: disable failed', off.body?.message)
      return json({ error: 'Paystack could not cancel the subscription. Try again.' }, 502)
    }
  }

  // Mark it canceled right now, so the page is right at once. The webhook repeats this safely.
  const { error: syncError } = await admin.rpc('apply_billing_event', {
    p_event: 'subscription.disable',
    p_org: orgId,
    p_customer_code: null,
    p_subscription_code: code,
  })
  if (syncError) console.error('manage-subscription: status update failed', syncError.message)

  console.log('manage-subscription: canceled for', orgId)
  return json({ ok: true })
})
