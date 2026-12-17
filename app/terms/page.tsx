import type { Metadata } from 'next'
import LegalPage from '@/components/LegalPage'

export const metadata: Metadata = { title: 'Terms & Conditions | Chopdesk' }

export default function TermsPage() {
  return (
    <LegalPage title="Terms &amp; Conditions">
      <p>These terms apply when you use Chopdesk. By creating an account or using the service, you agree to them.</p>

      <h2>The service</h2>
      <p>Chopdesk is restaurant management software for orders, stock, shifts, expenses and staff. Chopdesk does not collect, hold or settle payments from your customers. Payment methods recorded in the app are for your own records.</p>

      <h2>Accounts</h2>
      <p>Give accurate details and keep your password private. The business owner is responsible for who is invited, what staff do in the account, and removing people who should no longer have access.</p>

      <h2>Free trial, fees and renewal</h2>
      <p>The free trial length and the subscription price are shown in the app before you pay. Fees are in Naira and are processed by Paystack. A monthly card subscription renews automatically until you cancel it.</p>
      <p>If a subscription is not paid, access to the business account may be locked until payment is made. We will give notice before changing the price of an existing subscription, except where a time-limited price ends on the date already stated to you.</p>

      <h2>Cancellation and refunds</h2>
      <p>These are covered in our <a className="underline" href="/refund-policy">Cancellation &amp; Refund Policy</a>.</p>

      <h2>Your data</h2>
      <p>The records you enter about your business remain yours. You allow us to store and process them to provide the service, as described in our <a className="underline" href="/privacy">Privacy Policy</a>.</p>

      <h2>Acceptable use</h2>
      <p>Do not use Chopdesk for unlawful activity, try to access another business&apos;s data, disrupt the service, or copy or resell it without our written permission.</p>

      <h2>Availability and accuracy</h2>
      <p>We work to keep Chopdesk available and correct, but we cannot promise it will never be interrupted or free of errors. Reports depend on what you and your staff enter, so check important figures and cash yourself.</p>

      <h2>Liability</h2>
      <p>To the extent the law allows, we are not liable for indirect losses such as lost profit, and our total liability is limited to the fees you paid in the three months before the claim. Nothing here removes rights you have under Nigerian consumer protection law.</p>

      <h2>Suspension and changes</h2>
      <p>We may suspend accounts that break these terms. We may update these terms, and the date above will change when we do. Continuing to use Chopdesk after a change means you accept it.</p>

      <h2>Law</h2>
      <p>These terms are governed by the laws of the Federal Republic of Nigeria.</p>
    </LegalPage>
  )
}
