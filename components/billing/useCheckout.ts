'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { markCheckoutStarted, startCheckout, type BillingPhase } from '@/lib/billing'

export type CheckoutStage = 'idle' | 'starting' | 'redirecting'

const REDIRECT_TIMEOUT_MS = 25000

/**
 * Starts a card payment. One place for the whole journey, so the lock screen,
 * the top banner and the Subscription page all behave the same:
 * idle -> starting (asking our server) -> redirecting (leaving for Paystack).
 */
export function useCheckout(orgId: string, phase: BillingPhase | null) {
  const [stage, setStageState] = useState<CheckoutStage>('idle')
  const [error, setError] = useState('')
  const stageRef = useRef<CheckoutStage>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const setStage = useCallback((next: CheckoutStage) => {
    stageRef.current = next
    setStageState(next)
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }, [])

  useEffect(() => {
    // The person came back (Back button, or closed the payment page): never leave them stuck
    const reset = () => {
      if (stageRef.current === 'redirecting') setStage('idle')
    }
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) reset()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') reset()
    }
    window.addEventListener('pageshow', onShow)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('pageshow', onShow)
      document.removeEventListener('visibilitychange', onVisible)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [setStage])

  const start = useCallback(async () => {
    if (stageRef.current !== 'idle') return
    setError('')
    if (!orgId) {
      setError('Please sign in again.')
      return
    }
    setStage('starting')
    const result = await startCheckout(orgId)
    if (!('url' in result)) {
      setStage('idle')
      setError(result.error)
      return
    }
    markCheckoutStarted(orgId, phase)
    setStage('redirecting')
    timer.current = setTimeout(() => {
      if (stageRef.current === 'redirecting') {
        setStage('idle')
        setError('The payment page is taking too long to open. Please try again.')
      }
    }, REDIRECT_TIMEOUT_MS)
    window.location.assign(result.url)
  }, [orgId, phase, setStage])

  return { stage, error, start, clearError: () => setError('') }
}