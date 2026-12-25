import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import { getSession } from '@/lib/auth'

// Keeps a page's last data in memory so revisiting a tab is instant.
// Keyed by user and location, and cleared when the app is closed or reloaded.
const cache = new Map<string, unknown>()

export function useCachedState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const session = typeof window === 'undefined' ? null : getSession()
  const id = `${session?.id}:${session?.location_id}:${key}`
  const [value, setValue] = useState<T>(() => (cache.has(id) ? (cache.get(id) as T) : initial))

  const set = useCallback(
    (next: SetStateAction<T>) =>
      setValue((prev) => {
        const result = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
        cache.set(id, result)
        return result
      }),
    [id]
  )

  return [value, set]
}
