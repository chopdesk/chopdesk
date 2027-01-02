// Seasonal scrolling strip for Home. It hides itself after the date below.
const SHOW = Date.now() < new Date('2027-01-16T00:00:00+01:00').getTime()

const MESSAGE = 'Happy New Year 2027'

const half = Array.from({ length: 8 }, (_, i) => (
  <span key={i} className="flex shrink-0 items-center gap-6 pr-6">
    <span className="text-sm font-semibold">{MESSAGE}</span>
    <span className="h-1 w-1 bg-current opacity-50" />
  </span>
))

export default function NewYearMarquee() {
  if (!SHOW) return null

  return (
    <div className="overflow-hidden border-b border-border bg-primary-light py-2 text-primary">
      <style>{`
        @keyframes cd-marquee { to { transform: translateX(-50%); } }
        .cd-marquee { animation: cd-marquee 40s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .cd-marquee { animation: none; } }
      `}</style>
      <p className="sr-only">{MESSAGE}</p>
      {/* Two identical halves, so the loop has no visible jump */}
      <div aria-hidden className="cd-marquee flex w-max whitespace-nowrap">
        <div className="flex">{half}</div>
        <div className="flex">{half}</div>
      </div>
    </div>
  )
}
