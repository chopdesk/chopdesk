// New Year strip for Home. Shows every year from 25 December to 15 January.
function greeting(): string | null {
  const now = new Date(Date.now() + 3_600_000) // Lagos time
  const month = now.getUTCMonth()
  const day = now.getUTCDate()
  const year = now.getUTCFullYear()
  if (month === 11 && day >= 25) return `Happy New Year ${year + 1}`
  if (month === 0 && day <= 15) return `Happy New Year ${year}`
  return null
}

export default function NewYearMarquee() {
  const message = greeting()
  if (!message) return null

  const half = Array.from({ length: 8 }, (_, i) => (
    <span key={i} className="shrink-0 pr-8 text-sm font-semibold">
      {'\u{1F389}'} {message}
    </span>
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
