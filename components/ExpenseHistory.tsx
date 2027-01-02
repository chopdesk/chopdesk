'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getSession } from '@/lib/auth'
import Spinner from '@/components/Spinner'

type Row = {
  id: string
  description: string
  amount: number
  payment_method: string
  created_at: string
}

const PAGE = 50
const naira = (n: number) => '\u20A6' + n.toLocaleString()
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-NG', {
    timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  })

// Every past expense for this business, newest first, grouped by day
export default function ExpenseHistory() {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async (from: number) => {
    const session = getSession()
    if (!session) return
    const { data, error } = await supabase
      .from('expenses')
      .select('id, description, amount, payment_method, created_at')
      .eq('org_id', session.org_id)
      .order('created_at', { ascending: false })
      .range(from, from + PAGE - 1)

    setLoading(false)
    setFailed(!!error)
    if (error) return
    setRows((old) => (from === 0 ? data : [...old, ...data]))
    setHasMore(data.length === PAGE)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(0)
  }, [load])

  const retry = () => {
    setLoading(true)
    load(rows.length)
  }

  const days = new Map<string, Row[]>()
  rows.forEach((row) => days.set(day(row.created_at), [...(days.get(day(row.created_at)) || []), row]))
  const groups = [...days]

  if (loading && rows.length === 0) return <Spinner fullScreen />

  return (
    <div className="mx-auto max-w-lg space-y-4 p-4">
      {rows.length === 0 && !failed && (
        <p className="rounded-lg border border-border bg-white p-6 text-center text-text-secondary">
          No expenses recorded yet.
        </p>
      )}

      {groups.map(([label, items], index) => (
        <section key={label}>
          <div className="mb-2 flex justify-between px-1 text-sm font-semibold text-text-secondary">
            <h2>{label}</h2>
            {/* The oldest day may be only partly loaded, so no total until it is complete */}
            {!(hasMore && index === groups.length - 1) && (
              <span>{naira(items.reduce((sum, e) => sum + e.amount, 0))}</span>
            )}
          </div>
          <div className="divide-y divide-border rounded-lg border border-border bg-white">
            {items.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium text-text-primary">{e.description}</p>
                  <p className="text-sm text-text-secondary">
                    {e.payment_method === 'cash' ? 'Cash' : 'Transfer'}
                  </p>
                </div>
                <p className="shrink-0 font-semibold text-text-primary">{naira(e.amount)}</p>
              </div>
            ))}
          </div>
        </section>
      ))}

      {failed && <p className="text-center text-danger">Could not load expenses. Check your connection.</p>}

      {(hasMore || failed) && (
        <button onClick={retry} disabled={loading} className="btn-secondary w-full">
          {loading ? 'Loading...' : failed ? 'Try again' : 'Load more'}
        </button>
      )}
    </div>
  )
}
