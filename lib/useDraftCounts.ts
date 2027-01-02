'use client'

// Keeps typed counts on the phone, so leaving the page or a reload
// does not lose them.
import { useCallback, useMemo, useSyncExternalStore, type SetStateAction } from 'react'

type Counts = Record<string, string>

const PREFIX = 'chopdesk_draft_'
const MAX_AGE_MS = 12 * 60 * 60 * 1000 // older drafts belong to another day

// Also holds the value when the phone blocks storage
const memory = new Map<string, string>()
const listeners = new Set<() => void>()

function read(key: string): string {
  try {
    const raw = memory.get(key) ?? localStorage.getItem(key)
    if (!raw) return '{}'
    const { savedAt, counts } = JSON.parse(raw)
    return Date.now() - savedAt < MAX_AGE_MS ? JSON.stringify(counts) : '{}'
  } catch {
    return '{}'
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function clearDraft(key: string) {
  memory.delete(PREFIX + key)
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    // storage blocked
  }
  listeners.forEach((notify) => notify())
}

/** Like useState for a set of counts. Pass null until the key is known. */
export function useDraftCounts(key: string | null) {
  const raw = useSyncExternalStore(
    subscribe,
    () => (key ? read(PREFIX + key) : '{}'),
    () => '{}'
  )
  const counts = useMemo<Counts>(() => JSON.parse(raw), [raw])

  const setCounts = useCallback(
    (next: SetStateAction<Counts>) => {
      if (!key) return
      const previous: Counts = JSON.parse(read(PREFIX + key))
      const result = typeof next === 'function' ? next(previous) : next
      const value = JSON.stringify({ savedAt: Date.now(), counts: result })
      memory.set(PREFIX + key, value)
      try {
        localStorage.setItem(PREFIX + key, value)
      } catch {
        // storage blocked: kept in memory only
      }
      listeners.forEach((notify) => notify())
    },
    [key]
  )

  return [counts, setCounts] as const
}
