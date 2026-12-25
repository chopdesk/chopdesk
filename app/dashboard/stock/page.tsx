'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { getSession } from '@/lib/auth'
import { getActiveShift, type ActiveShift } from '@/lib/shift'
import { useToast } from '@/lib/toast'
import NoShiftState from '@/components/NoShiftState'
import Spinner from '@/components/Spinner'
import { useCachedState } from '@/lib/pageCache'
import { Activity } from 'lucide-react'

type StockRow = {
  id: string
  item_id: string
  item_name: string
  unit: string
  opening_qty: number
  added_qty: number
  quantity: number
}

export default function StockBoard() {
  const router = useRouter()
  const toast = useToast()
  const [loading, setLoading] = useState(true)
  const [seen, setSeen] = useCachedState('stock.seen', false)
  useEffect(() => {
    if (!loading) setSeen(true)
  }, [loading, setSeen])
  const [noShift, setNoShift] = useCachedState('stock.noShift', false)
  const [stockItems, setStockItems] = useCachedState<StockRow[]>('stock.stockItems', [])
  const [activeShift, setActiveShift] = useCachedState<ActiveShift | null>('stock.activeShift', null)
  const [thresholds, setThresholds] = useCachedState('stock.thresholds', { high: 30, low: 10 })
  const [lastUpdated, setLastUpdated] = useCachedState<Date>('stock.lastUpdated', new Date())

  // Use a ref to track if we've already set up the subscription
  const subscriptionSetupDone = useRef<boolean>(false)
  const channelRef = useRef<RealtimeChannel | null>(null)

  const fetchThresholds = async () => {
    const { data } = await supabase.from('settings').select('key, value')
    if (data) {
      const high = parseInt(data.find(s => s.key === 'stock_threshold_high')?.value || '30')
      const low  = parseInt(data.find(s => s.key === 'stock_threshold_low')?.value  || '10')
      setThresholds({ high, low })
    }
  }

  const checkActiveShift = async () => {
    try {
      const shift = await getActiveShift()

      if (!shift) {
        setNoShift(true)
        setLoading(false)
        return
      }

      setNoShift(false)
      setActiveShift(shift)
      await fetchStockData(shift.id)
      setupRealtimeSubscription(shift.id)
      setLoading(false)
    } catch (err) {
      console.error(err)
      toast("Couldn't load your stock. Check your connection.", 'error', { label: 'Retry', onClick: checkActiveShift })
      setLoading(false)
    }
  }

  useEffect(() => {
    const userSession = getSession()
    if (!userSession) {
      router.replace('/auth/login')
      return
    }
    fetchThresholds()
    checkActiveShift()

    return () => {
      subscriptionSetupDone.current = false
    }
  }, [])

  const fetchStockData = async (shiftId: string) => {
    const { data } = await supabase
      .from('shift_stock')
      .select('*')
      .eq('shift_id', shiftId)
      .order('item_name')

    if (data) {
      setStockItems(data)
      setLastUpdated(new Date())
    }
  }

  const setupRealtimeSubscription = (shiftId: string) => {
    // Prevent multiple setups
    if (subscriptionSetupDone.current) {
      // Already subscribed, nothing to do
      return
    }

    // Start live stock updates for this shift

    // Create a unique channel name
    const channelName = `stock-${shiftId}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'shift_stock',
        },
        (payload) => {
          // Update stock items when a change occurs
          if (payload.new.shift_id === shiftId) {
            setStockItems(prev =>
              prev.map(item =>
                item.id === payload.new.id ? { ...item, ...payload.new } : item
              )
            )
            setLastUpdated(new Date())
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // Live stock updates are on
          subscriptionSetupDone.current = true
        } else if (status === 'CHANNEL_ERROR') {
          console.error('❌ Channel error, will retry in 5 seconds')
          subscriptionSetupDone.current = false
          setTimeout(() => {
            setupRealtimeSubscription(shiftId)
          }, 5000)
        }
      })

    // Store channel for cleanup
    channelRef.current = channel
  }

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      const channel = channelRef.current
      if (channel) {
        // Stop listening when leaving the page
        supabase.removeChannel(channel)
        channelRef.current = null
        subscriptionSetupDone.current = false
      }
    }
  }, [])

  // sold/remaining are derived, not stored — same formula used everywhere else
  const soldQty = (item: StockRow) => item.opening_qty + item.added_qty - item.quantity
  const remainingQty = (item: StockRow) => item.quantity

  const getStockStatus = (remaining: number, opening: number) => {
    if (opening === 0) return {
      color: 'text-danger',
      bg: 'bg-danger/10',
      label: 'No Stock',
      fill: 'progress-fill-low',
      pct: 0,
    }
    const pct = (remaining / opening) * 100
    if (pct > thresholds.high) return {
      color: 'text-success',
      bg: 'bg-success/10',
      label: 'Good',
      fill: 'progress-fill-high',
      pct,
    }
    if (pct >= thresholds.low) return {
      color: 'text-warning',
      bg: 'bg-warning/10',
      label: 'Low',
      fill: 'progress-fill-medium',
      pct,
    }
    return {
      color: 'text-danger',
      bg: 'bg-danger/10',
      label: 'Critical',
      fill: 'progress-fill-low',
      pct,
    }
  }

  // Summary counts
  const goodCount     = stockItems.filter(i => getStockStatus(remainingQty(i), i.opening_qty).label === 'Good').length
  const lowCount      = stockItems.filter(i => getStockStatus(remainingQty(i), i.opening_qty).label === 'Low').length
  const criticalCount = stockItems.filter(i => ['Critical', 'No Stock'].includes(getStockStatus(remainingQty(i), i.opening_qty).label)).length

  if (noShift && (!loading || seen)) {
    return <NoShiftState message="Stock is counted shift by shift. Start a shift to see what is in stock and record sales." />
  }
  if (loading && !seen) {
    return <Spinner fullScreen />
  }

  return (
    <div className="min-h-full bg-bg-subtle pb-24">
      <div className="mx-auto w-full max-w-5xl space-y-4 p-4 md:space-y-6 md:p-6">

        {/* Shift info + live badge */}
        <div className="bg-primary rounded-[18px] p-5 text-white md:flex md:items-center md:justify-between md:gap-8 md:p-6">
          <div className="flex justify-between items-start md:flex-1">
            <div>
              <p className="t-small text-white/60 uppercase tracking-widest mb-1">Active Shift</p>
              <p className="t-h1 text-white">
                Started {activeShift
                  ? new Date(activeShift.opened_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : ''}
              </p>
              <p className="t-small text-white/60 mt-1">
                {new Date().toLocaleDateString('en-NG', {
                  weekday: 'short', month: 'short', day: 'numeric'
                })}
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-white/15 px-3 py-1.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              <span className="t-small text-white">Live</span>
            </div>
          </div>

          {/* Summary row */}
          <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-white/20 md:mt-0 md:min-w-[17rem] md:border-l md:border-t-0 md:pl-8 md:pt-0">
            {[
              { label: 'Good',     value: goodCount,     color: 'text-white' },
              { label: 'Low',      value: lowCount,      color: 'text-white/70' },
              { label: 'Critical', value: criticalCount, color: 'text-white/70' },
            ].map(({ label, value, color }) => (
              <div key={label} className="text-center">
                <p className={`t-h2 ${color}`}>{value}</p>
                <p className="t-small text-white/50">{label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Last updated */}
        <div className="flex items-center gap-2 px-1">
          <Activity size={13} className="text-text-muted" />
          <p className="t-small text-text-muted">
            Updated {lastUpdated.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>

        {/* Stock items */}
        {stockItems.length === 0 ? (
          <div className="card text-center py-12">
            <p className="t-body text-text-muted">No stock data for this shift</p>
            <p className="t-small text-text-muted mt-1">Stock is set when a shift is opened</p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
            {stockItems.map((item) => {
              const remaining = remainingQty(item)
              const sold = soldQty(item)
              const status = getStockStatus(remaining, item.opening_qty)
              return (
                <div key={item.id} className="card">
                  {/* Item header */}
                  <div className="flex justify-between items-center mb-3">
                    <p className="t-h3 text-text-primary">{item.item_name}</p>
                    <span className={`${status.bg} ${status.color} t-small font-medium px-2.5 py-1 rounded-full`}>
                      {status.label}
                    </span>
                  </div>

                  {/* Stats row */}
                  <div className="grid grid-cols-3 gap-2 mb-3">
                    {[
                      { label: 'Opening',   value: item.opening_qty, highlight: false },
                      { label: 'Sold',      value: sold,              highlight: false },
                      { label: 'Remaining', value: remaining,         highlight: true  },
                    ].map(({ label, value, highlight }) => (
                      <div key={label} className="bg-bg-subtle rounded-[10px] py-2.5 text-center">
                        <p className="t-small text-text-muted mb-0.5">{label}</p>
                        <p className={`t-mono font-semibold ${highlight ? status.color : 'text-text-primary'}`}>
                          {value}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Progress bar */}
                  <div className="progress-bar">
                    <div
                      className={`progress-fill ${status.fill}`}
                      style={{ width: `${Math.min(status.pct, 100)}%` }}
                    />
                  </div>

                  {/* Percentage label */}
                  <p className="t-small text-text-muted text-right mt-1">
                    {Math.round(status.pct)}% remaining
                  </p>
                </div>
              )
            })}
          </div>
        )}

      </div>
    </div>
  )
}