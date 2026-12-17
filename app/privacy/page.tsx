import type { Metadata } from 'next'
import LegalPage from '@/components/LegalPage'

export const metadata: Metadata = { title: 'Privacy Policy | Chopdesk' }

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p>This policy explains how Chopdesk handles personal data, in line with the Nigeria Data Protection Act 2023.</p>

      <h2>What we collect</h2>
      <ul>
        <li>Account details: names, email address, phone number where given, role and business.</li>
        <li>Business records: menu, orders, stock, shifts, expenses and anything you or your staff type into them.</li>
        <li>Voice ordering: the text of recognised phrases and corrections, used to improve matching.</li>
        <li>Billing: subscription status and Paystack references. Card details are entered on Paystack and we do not store them.</li>
        <li>Technical data: sign-in information kept in your browser and basic server logs.</li>
      </ul>

      <h2>Voice and microphone</h2>
      <p>The microphone is used only when you allow it for voice features. Speech is turned into text by your browser&apos;s speech service, which may send audio to its provider (such as Google or Apple). Chopdesk does not store audio recordings.</p>

      <h2>Why we use it</h2>
      <p>To provide the service you signed up for, take subscription payments, keep accounts secure, give support, improve the product and meet legal duties. We rely on our contract with you, your consent (for the microphone), our legitimate interests and legal obligation.</p>

      <h2>Who processes it</h2>
      <p>We use Supabase (database and sign-in), Vercel (hosting) and Paystack (payments). Some of these process data outside Nigeria. We do not sell personal data. We may disclose it where the law requires.</p>

      <h2>Your staff and customers</h2>
      <p>A business that uses Chopdesk decides what it records about its staff and customers and is responsible for telling them. We process that data for the business.</p>

      <h2>Keeping and protecting data</h2>
      <p>We keep data while the account is active and afterwards only as long as needed for legal, accounting or dispute reasons. Access is limited by sign-in and role permissions. No system is completely secure.</p>

      <h2>Your rights</h2>
      <p>You may ask to access, correct, delete or receive a copy of your data, object to or restrict its use, or withdraw consent. Contact us using the details below. You may also complain to the Nigeria Data Protection Commission.</p>

      <h2>Changes</h2>
      <p>We may update this policy, and the date above will change when we do.</p>
    </LegalPage>
  )
}
