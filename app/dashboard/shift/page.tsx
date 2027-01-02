'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getSession } from '@/lib/auth'
import { getActiveShift, ensureJoined, type ActiveShift } from '@/lib/shift'
import { useToast } from '@/lib/toast'
import Spinner from '@/components/Spinner'
import VoiceCountMic from '@/components/VoiceCountMic'
import { useDraftCounts, clearDraft } from '@/lib/useDraftCounts'
import { ArrowRight, Play, Users, Utensils } from 'lucide-react'

type MenuItem = {
  id: string
  name: string
  category: string
  unit: string
  available: boolean
}

const qtyOf = (v: string | undefined) => Math.max(0, parseInt(v || '0', 10) || 0)

export default function ShiftGatePage() {
  const router = useRouter()
  const toast = useToast()

  const [loading, setLoading] = useState(true)
  const [mode, setMode] = useState<'start' | 'join' | null>(null)
  const [activeShift, setActiveShift] = useState<ActiveShift | null>(null)
  const [joining, setJoining] = useState(false)

  const [menuItems, setMenuItems] = useState<MenuItem[]>([])
  const session = getSession()
  const [openingQty, setOpeningQty] = useDraftCounts(session ? `open:${session.location_id}` : null)
  const [submitting, setSubmitting] = useState(false)

  const init = async () => {
    const userSession = getSession()
    if (!userSession) {
      router.replace('/auth/login')
      return
    }

    try {
      const shift = await getActiveShift()

      if (shift) {
        setActiveShift(shift)
        clearDraft(`open:${userSession.location_id}`); setMode('join')
        setLoading(false)
        return
      }

      const { data: menu, error: menuError } = await supabase
        .from('menu_items')
        .select('id, name, category, unit, available')
        .eq('available', true)
        .order('category')

      if (menuError) throw new Error(menuError.message)

      setMenuItems(menu || [])
      
      setMode('start')
      setLoading(false)
    } catch (err) {
      console.error(err)
      toast("Couldn't check the shift. Check your connection and try again.", 'error', { label: 'Retry', onClick: init })
      setLoading(false)
    }
  }

  useEffect(() => {
    init()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleJoin = async () => {
    const userSession = getSession()
    if (!userSession || !activeShift || joining) return
    setJoining(true)

    try {
      await ensureJoined(activeShift.id, userSession.id)
      clearDraft(`open:${userSession.location_id}`); router.push('/dashboard/orders')
    } catch (err) {
      console.error(err)
      toast("Couldn't join the shift. Try again.", 'error', { label: 'Retry', onClick: handleJoin })
      setJoining(false)
    }
  }

  const handleStartShift = async () => {
    const userSession = getSession()
    if (!userSession || submitting) return

    setSubmitting(true)

    try {
      // One database call does everything in a single transaction: it creates the
      // shift, logs opening stock for every menu item (0 if left blank) and records
      // the opener. Either all of it is saved or none of it.
      const p_stock = menuItems.map(item => ({
        item_id: item.id,
        qty: qtyOf(openingQty[item.id]),
      }))

      const { error: openError } = await supabase.rpc('open_shift', {
        p_location_id: userSession.location_id,
        p_stock,
      })

      if (openError) {
        // P0001 = a message our own database function wrote for the user
        if (openError.code === 'P0001') {
          toast(openError.message, 'warning')
          setSubmitting(false)
          init()
          return
        }
        throw new Error(openError.message)
      }

      clearDraft(`open:${userSession.location_id}`); router.push('/dashboard/orders')
    } catch (err) {
      console.error(err)
      toast("Couldn't start the shift. Check your connection and tap Start again.", 'error')
      setSubmitting(false)
    }
  }

  if (loading) {
    return <Spinner fullScreen />
  }

  // A shift is already running: join it
  if (mode === 'join' && activeShift) {
    const since = new Date(activeShift.opened_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return (
      <div className="flex min-h-full items-center justify-center bg-bg-subtle p-4">
        <div className="w-full max-w-sm rounded-[18px] bg-primary p-6 text-center text-white shadow-lg">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/15">
            <Users size={30} />
          </span>

          <div className="mx-auto mt-5 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            <span className="t-small text-white">Shift open</span>
          </div>

          <h1 className="t-h1 mt-3 text-white">Your team is selling</h1>
          <p className="t-body mt-2 text-white/75">
            This shift started at {since}. Join it to take orders with everyone else on the shift.
          </p>

          <button
            onClick={handleJoin}
            disabled={joining}
            className="press mt-6 flex h-12 w-full min-h-0 items-center justify-center gap-2 rounded-[12px] bg-accent font-semibold text-text-primary disabled:opacity-60"
          >
            {joining ? 'Joining...' : 'Join shift'}
            {!joining && <ArrowRight size={18} />}
          </button>
        </div>
      </div>
    )
  }

  // No shift is open: log opening stock and start one
  const filled = menuItems.filter(i => qtyOf(openingQty[i.id]) > 0).length
  const totalUnits = menuItems.reduce((s, i) => s + qtyOf(openingQty[i.id]), 0)

  if (menuItems.length === 0) {
    return (
      <div className="flex min-h-full items-center justify-center bg-bg-subtle p-4">
        <div className="w-full max-w-sm rounded-[18px] bg-white p-6 text-center shadow-lg">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary-light text-primary">
            <Utensils size={30} />
          </span>
          <h1 className="t-h2 mt-5 text-text-primary">Your menu is empty</h1>
          <p className="t-body mt-2 text-text-secondary">Add the foods you sell, then come back to start a shift.</p>
          <button onClick={() => router.push('/dashboard/menu')} className="btn-primary mt-6 w-full">
            Go to menu
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-full bg-bg-subtle pb-36">
      <VoiceCountMic
        mode="shift"
        items={menuItems}
        values={openingQty}
        onSet={(itemId, qty) => setOpeningQty(prev => ({ ...prev, [itemId]: String(qty) }))}
      />
      <div className="mx-auto w-full max-w-3xl space-y-4 p-4 md:p-6">
        {/* Hero */}
        <div className="rounded-[18px] bg-primary p-5 text-white md:flex md:items-center md:justify-between md:gap-8 md:p-6">
          <div className="md:flex-1">
            <p className="t-small uppercase tracking-widest text-white/60">New shift</p>
            <h1 className="t-h1 mt-1 text-white">What did you cook today?</h1>
            <p className="t-body mt-2 text-white/75">
              Enter how many of each you have now. Leave anything you did not make at 0. You can add more stock once selling starts.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/20 pt-4 md:mt-0 md:min-w-[14rem] md:border-l md:border-t-0 md:pl-8 md:pt-0">
            <div className="text-center">
              <p className="t-h2 text-white">{filled}</p>
              <p className="t-small text-white/60">{filled === 1 ? 'Item' : 'Items'}</p>
            </div>
            <div className="text-center">
              <p className="t-h2 text-white">{totalUnits}</p>
              <p className="t-small text-white/60">{totalUnits === 1 ? 'Unit' : 'Units'}</p>
            </div>
          </div>
        </div>

        {/* Items */}
        <div className="space-y-2">
          {menuItems.map((item, i) => {
            const qty = qtyOf(openingQty[item.id])
            const showCategory = i === 0 || menuItems[i - 1].category !== item.category
            return (
              <div key={item.id}>
                {showCategory && (
                  <p className="t-small px-1 pb-1 pt-3 font-medium uppercase tracking-wide text-text-muted">
                    {item.category}
                  </p>
                )}
                <div
                  className={`flex items-center justify-between gap-3 rounded-[14px] border bg-white p-3 transition-colors ${
                    qty > 0 ? 'border-primary bg-primary-light' : 'border-border'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="t-body truncate font-medium text-text-primary">{item.name}</p>
                    <p className="t-small text-text-muted">{item.unit}</p>
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={openingQty[item.id] || ''}
                    onChange={e => setOpeningQty(prev => ({ ...prev, [item.id]: e.target.value }))}
                    onFocus={e => e.target.select()}
                    placeholder="0"
                    aria-label={'Opening quantity for ' + item.name}
                    className="h-12 w-24 shrink-0 rounded-[10px] border border-border bg-white text-center text-lg font-semibold text-text-primary"
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Start button */}
      <div className="fixed bottom-[var(--bottom-nav-h)] left-0 right-0 z-20 bg-gradient-to-t from-bg-subtle via-bg-subtle to-transparent p-4 pt-8 md:bottom-0 md:left-16 lg:left-56">
        <div className="mx-auto max-w-3xl">
          <button
            onClick={handleStartShift}
            disabled={submitting}
            className="btn-primary flex w-full items-center justify-center gap-2 shadow-lg"
          >
            {submitting ? (
              'Starting shift...'
            ) : (
              <>
                <Play size={18} /> Start shift
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
