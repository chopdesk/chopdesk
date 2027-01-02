import { supabase } from '@/lib/supabase'

export type Order = {
  total: number
  transfer_amount: number
  items_json: { name: string; qty: number; subtotal: number }[]
  created_at: string
}
export type Expense = { description: string; amount: number; created_at: string }

const DAY = 86_400_000
const LAGOS = 3_600_000 // UTC+1 all year
export const naira = (n: number) => '\u20A6' + Math.round(n).toLocaleString()

// Lagos date and hour, whatever the phone is set to
const dateOf = (t: number) => new Date(t + LAGOS).toISOString().slice(0, 10)
const hourOf = (t: number) => new Date(t + LAGOS).getUTCHours()
const clock = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`
const sum = <T,>(list: T[], pick: (x: T) => number) => list.reduce((a, x) => a + Number(pick(x) || 0), 0)

export function analyse(orders: Order[], expenses: Expense[], days: number, now = Date.now()) {
  const start = Date.parse(dateOf(now) + 'T00:00:00+01:00') - (days - 1) * DAY
  const within = (iso: string, back = 0) => {
    const t = Date.parse(iso)
    return t >= start - back && t <= now - back
  }
  const current = orders.filter((o) => within(o.created_at))
  // The period before, cut off at the same time of day, so the comparison is fair
  const before = orders.filter((o) => within(o.created_at, days * DAY))
  const spent = expenses.filter((e) => within(e.created_at))

  const sales = sum(current, (o) => o.total)
  const prevSales = sum(before, (o) => o.total)
  const expenseTotal = sum(spent, (e) => e.amount)
  const transfer = sum(current, (o) => o.transfer_amount)
  const change = prevSales > 0 ? Math.round(((sales - prevSales) / prevSales) * 100) : null

  const byDay = Array.from({ length: days }, (_, i) => {
    const date = dateOf(start + i * DAY)
    return { date, sales: sum(current.filter((o) => dateOf(Date.parse(o.created_at)) === date), (o) => o.total) }
  })

  const items = new Map<string, { name: string; qty: number; sales: number }>()
  current.forEach((o) =>
    o.items_json.forEach((line) => {
      const item = items.get(line.name) || { name: line.name, qty: 0, sales: 0 }
      item.qty += Number(line.qty)
      item.sales += Number(line.subtotal)
      items.set(line.name, item)
    })
  )
  const ranked = [...items.values()].sort((a, b) => b.sales - a.sales)

  const hours = new Array<number>(24).fill(0)
  current.forEach((o) => hours[hourOf(Date.parse(o.created_at))]++)
  const peak = current.length ? hours.indexOf(Math.max(...hours)) : null

  const findings: string[] = []
  if (change !== null && change !== 0) {
    findings.push(`Sales are ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% on the period before.`)
  }
  if (ranked[0] && sales > 0) {
    findings.push(`${ranked[0].name} brings in ${Math.round((ranked[0].sales / sales) * 100)}% of sales. Keep it in stock.`)
  }
  if (peak !== null && current.length >= 5) {
    findings.push(`Busiest hour is ${clock(peak)} to ${clock((peak + 1) % 24)}. Have food ready before then.`)
  }
  if (expenseTotal > sales) findings.push('Expenses are higher than sales. Check what was bought.')
  if (days > 1 && ranked.length > 3) {
    const slow = ranked[ranked.length - 1]
    findings.push(`${slow.name} sold least (${slow.qty}). Consider making less of it.`)
  }

  return {
    sales,
    orders: current.length,
    average: current.length ? sales / current.length : 0,
    expenses: expenseTotal,
    net: sales - expenseTotal,
    change,
    cash: sales - transfer,
    transfer,
    byDay,
    top: ranked.slice(0, 5),
    peak: peak === null ? null : clock(peak),
    findings,
  }
}

export type Insights = ReturnType<typeof analyse>

// Supabase returns at most 1000 rows at a time, so read in pages
async function fetchAll<T>(table: 'orders' | 'expenses', columns: string, orgId: string, since: string) {
  const all: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .eq('org_id', orgId)
      .gte('created_at', since)
      .order('created_at')
      .range(from, from + 999)
    if (error) throw error
    all.push(...(data as unknown as T[]))
    if (data.length < 1000) return all
  }
}

export async function loadInsights(orgId: string, days: number) {
  const since = new Date(Date.now() - days * 2 * DAY).toISOString()
  const [orders, expenses] = await Promise.all([
    fetchAll<Order>('orders', 'total, transfer_amount, items_json, created_at', orgId, since),
    fetchAll<Expense>('expenses', 'description, amount, created_at', orgId, since),
  ])
  return analyse(orders, expenses, days)
}
