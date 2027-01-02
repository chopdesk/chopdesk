'use client'

// Seasonal strip for Home. A message in the announcements table wins,
// then holidays, then New Year, then the new month. Otherwise it is hidden.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

const DAY = 86_400_000
const PARTY = '\u{1F389} '

// Month-day of holidays that fall on the same date every year
const FIXED: Record<string, string> = {
  '03-08': 'Happy International Women\u2019s Day',
  '05-01': 'Happy Workers\u2019 Day',
  '05-27': 'Happy Children\u2019s Day',
  '06-12': 'Happy Democracy Day',
  '10-01': 'Happy Independence Day',
  '12-25': 'Merry Christmas',
  '12-26': 'Merry Christmas',
}

function easterSunday(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1)
}

export function seasonal(time = Date.now()): string | null {
  const date = new Date(time + 3_600_000).toISOString().slice(0, 10) // Lagos date
  const [year, month, day] = date.split('-').map(Number)
  // Good Friday to Easter Monday
  const fromEaster = (Date.parse(date) - easterSunday(year)) / DAY
  if (fromEaster >= -2 && fromEaster <= 1) return PARTY + 'Happy Easter'
  const holiday = FIXED[date.slice(5)]
  if (holiday) return PARTY + holiday
  if (month === 12 && day >= 27) return `${PARTY}Happy New Year ${year + 1}`
  if (month === 1 && day <= 15) return `${PARTY}Happy New Year ${year}`
  if (day <= 3) return PARTY + 'Happy New Month'
  return null
}

export default function NewYearMarquee() {
  const [posted, setPosted] = useState<string | null>(null)

  useEffect(() => {
    const today = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)
    supabase.from('announcements').select('message')
      .lte('starts_on', today).gte('ends_on', today)
      .order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => setPosted(data?.[0]?.message ?? null))
  }, [])

  const message = posted ?? seasonal()
  if (!message) return null

  const half = Array.from({ length: 8 }, (_, i) => (
    <span key={i} className="shrink-0 pr-8 text-sm font-semibold">{message}</span>
  ))

  return (
    <div className="overflow-hidden border-b border-border bg-primary-light py-2 text-primary">
      <style>{`
        @keyframes cd-marquee { to { transform: translateX(-50%); } }
        .cd-marquee { animation: cd-marquee 40s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .cd-marquee { animation: none; } }
      `}</style>
      <p className="sr-only">{message}</p>
      {/* Two identical halves, so the loop has no visible jump */}
      <div aria-hidden className="cd-marquee flex w-max whitespace-nowrap">
        <div className="flex">{half}</div>
        <div className="flex">{half}</div>
      </div>
    </div>
  )
}
