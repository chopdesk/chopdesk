'use client'

import { useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ChartColumn, ChevronRight, CreditCard, History, LogOut, Mic, Receipt, Users, Utensils, Wallet,
} from 'lucide-react'
import { getSession, signOut, type UserSession } from '@/lib/auth'
import { InstallButton } from '@/components/InstallPrompt'
import { UpdateButton } from '@/components/UpdateManager'
import LegalLinks from '@/components/LegalLinks'

const sections = [
  {
    title: 'Records',
    items: [
      { name: 'Insights', hint: 'Sales trends and AI summary', icon: ChartColumn, href: '/dashboard/insights' },
      { name: 'Order History', hint: 'Past sales and receipts', icon: Receipt, href: '/dashboard/order-history' },
      { name: 'Shift History', hint: 'Closed shifts and stock counts', icon: History, href: '/dashboard/shifts' },
      { name: 'Expenses', hint: 'Money spent during a shift', icon: Wallet, href: '/dashboard/expenses?from=more' },
    ],
  },
  {
    title: 'Manage',
    items: [
      { name: 'Menu Items', hint: 'Food, prices and units', icon: Utensils, href: '/dashboard/menu' },
      { name: 'Team', hint: 'Staff and invites', icon: Users, href: '/dashboard/team' },
      { name: 'Voice', hint: 'Voice orders and counting', icon: Mic, href: '/dashboard/voice' },
      { name: 'Subscription', hint: 'Plan and payment', icon: CreditCard, href: '/dashboard/subscription', ownerOnly: true },
    ],
  },
]

const noSubscribe = () => () => {}

export default function MorePage() {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  // A string snapshot, so the page renders the same on the server and the phone
  const raw = useSyncExternalStore(noSubscribe, () => JSON.stringify(getSession()), () => 'null')
  const session: UserSession | null = JSON.parse(raw)
  const isOwner = session?.role === 'owner'

  const handleSignOut = async () => {
    await signOut()
    router.replace('/auth/login')
  }

  return (
    <div className="mx-auto max-w-lg space-y-5 p-4 pb-8">
      <div className="flex items-center gap-3 rounded-lg border border-border bg-white p-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-primary text-lg font-semibold text-white">
          {(session?.org_name || 'C').charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold text-text-primary">{session?.org_name}</p>
          <p className="truncate text-sm text-text-secondary">
            {session?.first_name} {session?.surname}{' \u00B7 '}{isOwner ? 'Owner' : 'Staff'}
          </p>
          <p className="truncate text-sm text-text-secondary">{session?.email}</p>
        </div>
      </div>

      {sections.map((section) => (
        <section key={section.title}>
          <h2 className="mb-2 px-1 text-sm font-semibold text-text-secondary">{section.title}</h2>
          <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
            {section.items
              .filter((item) => isOwner || !('ownerOnly' in item))
              .map(({ name, hint, icon: Icon, href }) => (
                <Link key={href} href={href} className="press press-flat flex items-center gap-3 px-4 py-3">
                  <Icon size={20} className="shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-text-primary">{name}</span>
                    <span className="block text-sm text-text-secondary">{hint}</span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-text-secondary" />
                </Link>
              ))}
          </div>
        </section>
      ))}

      <section>
        <h2 className="mb-2 px-1 text-sm font-semibold text-text-secondary">Settings</h2>
        <div className="rounded-lg border border-border bg-white p-3">
          <InstallButton />
          <UpdateButton />
        </div>
      </section>

      {confirming ? (
        <div className="rounded-lg border border-border bg-white p-4">
          <p className="mb-3 text-center font-medium text-text-primary">Sign out of this phone?</p>
          <div className="flex gap-3">
            <button onClick={() => setConfirming(false)} className="btn-secondary flex-1">
              Cancel
            </button>
            <button onClick={handleSignOut} className="press flex-1 rounded-lg bg-danger py-3 font-medium text-white">
              Sign Out
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setConfirming(true)}
          className="press flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-white py-3 font-medium text-danger"
        >
          <LogOut size={18} />
          Sign Out
        </button>
      )}

      <LegalLinks className="justify-center" />
    </div>
  )
}
