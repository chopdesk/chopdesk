'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getSession, type UserSession } from '@/lib/auth'
import { getActiveShift, type ActiveShift } from '@/lib/shift'
import { useToast } from '@/lib/toast'
import Spinner from '@/components/Spinner'
import { useCachedState } from '@/lib/pageCache'
import { Package, Receipt, Users, TrendingUp } from 'lucide-react'

export default function DashboardPage() {
  const router = useRouter()
  const toast = useToast()
  const [loading, setLoading] = useState(true)
  const [seen, setSeen] = useCachedState('dash.seen', false)
  useEffect(() => {
    if (!loading) setSeen(true)
  }, [loading, setSeen])
  const [session, setSession] = useCachedState<UserSession | null>('dash.session', null)
  const [activeShift, setActiveShift] = useCachedState<ActiveShift | null>('dash.activeShift', null)
  const [stats, setStats] = useCachedState('dash.stats', {
    todayOrders: 0,
    todayRevenue: 0,
    activeStaff: 0,
    lowStockItems: 0,
  })

  const loadDashboard = async () => {
    try {
      setLoading(true)
      const orgId = getSession()?.org_id
      if (!orgId) return

      // "Today" in Lagos time (UTC+1, no daylight saving): midnight to midnight
      const lagosNow = new Date(new Date().getTime() + 60 * 60 * 1000)
      const lagosDate = lagosNow.toISOString().split('T')[0]
      const dayStart = new Date(lagosDate + 'T00:00:00+01:00')
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000)

      const { data: orders } = await supabase
        .from('orders')
        .select('total')
        .eq('org_id', orgId)
        .gte('created_at', dayStart.toISOString())
        .lt('created_at', dayEnd.toISOString())

      const orderCount = orders?.length || 0
      const totalRevenue = orders?.reduce((sum, o) => sum + o.total, 0) || 0

      const { count: staffCount } = await supabase
        .from('memberships')
        .select('*', { count: 'exact', head: true })
        .eq('org_id', orgId)
        .eq('status', 'active')

      // Find the current shift, and — if one's open — its low-stock items.
      // (Stock is now scoped per shift, so this only means something while
      // a shift is actually running.)
      const shift = await getActiveShift()
      setActiveShift(shift)

      let lowStockCount = 0
      if (shift) {
        const { data: settingRows } = await supabase
          .from('settings')
          .select('key, value')
          .eq('org_id', orgId)
        const high = parseInt(settingRows?.find(s => s.key === 'stock_threshold_high')?.value || '30')
        const { data: stockRows } = await supabase
          .from('shift_stock')
          .select('quantity, opening_qty')
          .eq('shift_id', shift.id)
          .eq('org_id', orgId)
        // Same rule as the Stock page: anything that is not "Good" counts as low
        lowStockCount = (stockRows || []).filter(r =>
          r.opening_qty === 0 || (r.quantity / r.opening_qty) * 100 <= high
        ).length
      }

      setStats({
        todayOrders: orderCount || 0,
        todayRevenue: totalRevenue,
        activeStaff: staffCount || 0,
        lowStockItems: lowStockCount,
      })
    } catch (error) {
      console.error('Error loading dashboard:', error)
      toast("Couldn't load your dashboard. Check your connection and try again.", 'error', { label: 'Retry', onClick: loadDashboard })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const userSession = getSession()
    if (!userSession) {
      router.replace('/auth/login')
      return
    }
    setSession(userSession)
    loadDashboard()
  }, [router])

  if (loading && !seen) {
    return <Spinner fullScreen />
  }

  return (
    <div className="min-h-full bg-bg-subtle">
      <div className="mx-auto w-full max-w-5xl space-y-4 p-4 md:space-y-6 md:p-6">
        {/* Welcome Section */}
        <div className="bg-white rounded-2xl p-4 shadow-sm">
          <h1 className="text-xl font-bold text-text-primary">
            Welcome back, {session?.first_name || 'there'}!
          </h1>
          <p className="text-sm text-text-secondary">
            {new Date().toLocaleDateString('en-NG', {
              timeZone: 'Africa/Lagos',
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            })}
          </p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          <div className="bg-white rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <Receipt size={20} className="text-primary" />
              <span className="text-xs text-text-secondary">Today</span>
            </div>
            <p className="text-2xl font-bold text-text-primary mt-1">{stats.todayOrders}</p>
            <p className="text-xs text-text-secondary">Orders</p>
          </div>

          <div className="bg-white rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <TrendingUp size={20} className="text-success" />
              <span className="text-xs text-text-secondary">Today</span>
            </div>
            <p className="text-2xl font-bold text-text-primary mt-1">₦{stats.todayRevenue.toLocaleString()}</p>
            <p className="text-xs text-text-secondary">Revenue</p>
          </div>

          <div className="bg-white rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <Users size={20} className="text-blue-500" />
              <span className="text-xs text-text-secondary">Active</span>
            </div>
            <p className="text-2xl font-bold text-text-primary mt-1">{stats.activeStaff}</p>
            <p className="text-xs text-text-secondary">Staff</p>
          </div>

          <div className="bg-white rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <Package size={20} className="text-warning" />
              <span className="text-xs text-text-secondary">Low Stock</span>
            </div>
            <p className="text-2xl font-bold text-text-primary mt-1">{stats.lowStockItems}</p>
            <p className="text-xs text-text-secondary">Items</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
        {/* Shift Control — adapts to whether a shift is currently open */}
        <button
          onClick={() => router.push(activeShift ? '/dashboard/shift/close' : '/dashboard/shift')}
          className={`press col-span-2 p-4 rounded-xl text-left hover:shadow-lg lg:order-3 lg:col-span-1 ${
            activeShift
              ? 'bg-white border border-danger text-danger'
              : 'bg-white border border-primary text-primary'
          }`}
        >
          <p className="font-semibold">{activeShift ? 'Close Shift' : 'Start Shift'}</p>
          <p className="text-sm opacity-80">
            {activeShift
              ? 'End the current shift and get the summary'
              : 'Log opening stock and begin selling'}
          </p>
        </button>

        <button
  onClick={() => router.push('/dashboard/shifts')}
  className="press col-span-2 rounded-xl border border-border p-3 text-center text-sm text-text-secondary lg:order-4 lg:col-span-3"
>
  View Shift History
</button>

        {/* Quick Actions */}
        <div className="contents">
          <button
            onClick={() => router.push('/dashboard/orders')}
            className="press p-4 rounded-xl text-left bg-primary text-white hover:shadow-lg lg:order-1"
          >
            <p className="font-semibold">Take Order</p>
            <p className="text-sm opacity-80">Start a new order</p>
          </button>

          <button
            onClick={() => router.push('/dashboard/stock')}
            className="press p-4 rounded-xl text-left bg-white border border-primary text-primary hover:shadow-lg lg:order-2"
          >
            <p className="font-semibold">Manage Stock</p>
            <p className="text-sm opacity-80">View and update stock</p>
          </button>
        </div>
        </div>
      </div>
    </div>
  )
}