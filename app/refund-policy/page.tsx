import type { Metadata } from 'next'
import LegalPage from '@/components/LegalPage'

export const metadata: Metadata = { title: 'Cancellation & Refund Policy | Chopdesk' }

export default function RefundPolicyPage() {
  return (
    <LegalPage title="Cancellation &amp; Refund Policy">
      <p>This policy covers subscription fees paid for Chopdesk.</p>

      <h2>Cancelling</h2>
      <p>The business owner can cancel a monthly card subscription at any time from the Subscription page in the app, or by contacting us. Cancelling stops future charges. Access continues until the end of the period already paid for, plus a 3-day grace period.</p>

      <h2>Refunds</h2>
      <p>Fees already paid are not refunded for unused time or a partly used period.</p>
      <p>We will refund in full a duplicate charge, a charge of the wrong amount, or a charge made after you had successfully cancelled. Nothing here removes rights you have under Nigerian consumer protection law.</p>

      <h2>How to request a refund</h2>
      <p>Contact us within 30 days of the charge with your business name, account email, payment date and Paystack reference. We will reply within 5 business days. Approved refunds go back through Paystack to the original payment method, and the time to arrive depends on your bank.</p>
    </LegalPage>
  )
}
