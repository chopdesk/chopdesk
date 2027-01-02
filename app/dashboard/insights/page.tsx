'use client'

import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { getSession } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { loadInsights, naira, type Insights } from '@/lib/insights'
import Spinner from '@/components/Spinner'

const PERIODS = [{ days: 1, label: 'Today' }, { days: 7, label: '7 days' }, { days: 30, label: '30 days' }]
const KEEP_MS = 3 * 60 * 60 * 1000 // reuse a summary for 3 hours, to stay in the free limit
const card = 'rounded-lg border border-border bg-white p-4'

function AiSummary({ data, cacheKey, days }: { data: Insights; cacheKey: string; days: number }) {
  const [text, setText] = useState('')
  const [shown, setShown] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    async function run() {
      try {
        const saved = JSON.parse(localStorage.getItem(cacheKey) || 'null')
        if (saved && Date.now() - saved.at < KEEP_MS) return setText(saved.text)
      } catch {
        // no saved copy
      }
      const { findings, byDay, ...totals } = data
      const { data: reply, error } = await supabase.functions.invoke('insights-summary', {
        body: { days, ...totals, findings, byDay: days > 1 ? byDay : undefined },
      })
      if (!live) return
      if (error || !reply?.text) return setFailed(true)
      setText(reply.text)
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), text: reply.text }))
      } catch {
        // storage blocked
      }
    }
    run()
    return () => { live = false }
    // Runs once per period: the parent remounts this when the period changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Type the summary out
  useEffect(() => {
    if (shown >= text.length) return
    const timer = setTimeout(() => setShown((n) => n + 3), 20)
    return () => clearTimeout(timer)
  }, [shown, text])

  return (
    <section className={card}>
      <h2 className="mb-2 flex items-center gap-2 font-semibold text-primary"><Sparkles size={18} /> AI summary</h2>
      <p className="whitespace-pre-line text-text-primary">
        {failed ? 'The AI summary is not available right now.' : text ? text.slice(0, shown) : 'Reading your numbers...'}
      </p>
    </section>
  )
}

export default function InsightsPage() {
  const [days, setDays] = useState(7)
  const [result, setResult] = useState<{ days: number; org: string; data: Insights | null }>()

  useEffect(() => {
    let live = true
    const org = getSession()?.org_id
    if (!org) return
    loadInsights(org, days)
      .then((data) => live && setResult({ days, org, data }))
      .catch(() => live && setResult({ days, org, data: null }))
    return () => { live = false }
  }, [days])

  const ready = result?.days === days
  const data = ready ? result.data : null
  const best = data ? Math.max(1, ...data.byDay.map((d) => d.sales)) : 1

  return (
    <div className="mx-auto max-w-lg space-y-4 p-4 pb-8">
      <div className="flex gap-2">
        {PERIODS.map((p) => (
          <button key={p.days} onClick={() => setDays(p.days)} aria-pressed={days === p.days}
            className={`press flex-1 rounded-lg border py-2 text-sm font-medium ${days === p.days ? 'border-primary bg-primary text-white' : 'border-border bg-white text-text-secondary'}`}>
            {p.label}
          </button>
        ))}
      </div>

      {!ready && <Spinner />}
      {ready && !data && <p className="text-center text-danger">Could not load. Check your connection and reopen this page.</p>}
      {data && data.orders === 0 && data.expenses === 0 && <p className={`${card} text-center text-text-secondary`}>No sales or expenses in this period yet.</p>}

      {data && (data.orders > 0 || data.expenses > 0) && (
        <>
          <AiSummary key={`${result!.org}:${days}`} cacheKey={`chopdesk_ai_${result!.org}_${days}`} data={data} days={days} />

          <div className="grid grid-cols-2 gap-3">
            {[
              ['Sales', naira(data.sales), data.change === null ? '' : `${data.change > 0 ? '+' : ''}${data.change}% vs before`],
              ['Orders', String(data.orders), `${naira(data.average)} each`],
              ['Expenses', naira(data.expenses), ''],
              ['Sales minus expenses', naira(data.net), ''],
            ].map(([label, value, note]) => (
              <div key={label} className={card}>
                <p className="text-sm text-text-secondary">{label}</p>
                <p className="text-xl font-semibold text-text-primary">{value}</p>
                <p className="text-xs text-text-secondary">{note}</p>
              </div>
            ))}
          </div>

          {data.findings.length > 0 && (
            <section className={card}>
              <h2 className="mb-2 font-semibold text-text-primary">What to act on</h2>
              <ul className="list-disc space-y-1 pl-5 text-text-primary">{data.findings.map((f) => <li key={f}>{f}</li>)}</ul>
            </section>
          )}

          {days > 1 && (
            <section className={card}>
              <h2 className="mb-3 font-semibold text-text-primary">Sales by day</h2>
              <div className="flex h-28 items-end gap-1">
                {data.byDay.map((d) => (
                  <div key={d.date} title={`${d.date}: ${naira(d.sales)}`} className="flex-1 rounded-t bg-primary" style={{ height: `${Math.max(2, (d.sales / best) * 100)}%` }} />
                ))}
              </div>
              <p className="mt-2 flex justify-between text-xs text-text-secondary">
                <span>{data.byDay[0].date.slice(5)}</span><span>Best day: {naira(best)}</span><span>Today</span>
              </p>
            </section>
          )}

          <section className={card}>
            <h2 className="mb-2 font-semibold text-text-primary">Best sellers</h2>
            {data.top.map((item) => (
              <p key={item.name} className="flex justify-between py-1 text-text-primary">
                <span>{item.name} <span className="text-text-secondary">× {item.qty}</span></span>
                <span className="font-medium">{naira(item.sales)}</span>
              </p>
            ))}
            <p className="mt-2 border-t border-border pt-2 text-sm text-text-secondary">
              Cash {naira(data.cash)} · Transfer {naira(data.transfer)}
            </p>
          </section>
        </>
      )}
    </div>
  )
}
