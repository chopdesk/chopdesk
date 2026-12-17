import type { ReactNode } from 'react'
import Link from 'next/link'
import Logo from '@/components/brand/Logo'
import { brand } from '@/lib/brand'

const links = [
  { href: '/terms', label: 'Terms & Conditions' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/refund-policy', label: 'Cancellation & Refunds' },
]

export default function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-white text-text-primary">
      <main className="mx-auto w-full max-w-2xl px-6 py-10">
        <Link href="/" aria-label={brand.name} className="inline-flex">
          <Logo size={34} nameSize={26} />
        </Link>

        <h1 className="mt-8 text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-text-muted">Last updated: 17 December 2026</p>

        <div className="mt-8 leading-relaxed [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
          {children}

          <h2>Contact us</h2>
          <p>Email: <a className="underline" href="mailto:chopdesk.app@gmail.com">chopdesk.app@gmail.com</a></p>
          <p>WhatsApp: <a className="underline" href="https://wa.me/2349050778673">+234 905 077 8673</a></p>
          <p>Phone: <a className="underline" href="tel:+2349069189381">+234 906 918 9381</a></p>
        </div>

        <nav className="mt-10 border-t border-border pt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="underline">
              {link.label}
            </Link>
          ))}
        </nav>
      </main>
    </div>
  )
}
