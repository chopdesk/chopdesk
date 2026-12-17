import Link from 'next/link'

const links = [
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/refund-policy', label: 'Refunds' },
]

export default function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted ${className}`}>
      {links.map((link) => (
        <Link key={link.href} href={link.href} target="_blank" className="underline">
          {link.label}
        </Link>
      ))}
    </div>
  )
}
