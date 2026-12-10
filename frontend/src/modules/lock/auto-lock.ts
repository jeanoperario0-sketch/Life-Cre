import { useEffect } from 'react'
import { useLockNow } from './api'

/**
 * Locks Life OS once it has been hidden for `minutes`. A timer covers the hidden period; browsers may pause
 * timers in background tabs, so coming back after the time has passed also locks before anything shows.
 */
export function useAutoLock(minutes: number) {
  const lockNow = useLockNow()

  useEffect(() => {
    const limit = minutes * 60_000
    let timer: ReturnType<typeof setTimeout> | undefined
    let hiddenAt: number | null = null
    let locking = false

    const lock = () => {
      if (locking) return
      locking = true
      clearTimeout(timer)
      // The guard keeps the current page as `next`. A refused lock is reported; the next hide tries again.
      void lockNow().then((locked) => {
        if (!locked) locking = false
      })
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        clearTimeout(timer)
        timer = setTimeout(lock, limit)
        return
      }
      clearTimeout(timer)
      if (hiddenAt !== null && Date.now() - hiddenAt >= limit) lock()
      hiddenAt = null
    }

    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      clearTimeout(timer)
    }
  }, [minutes, lockNow])
}

/** Mount inside the unlocked app shell. */
export function AutoLock({ minutes }: { minutes: number }) {
  useAutoLock(minutes)
  return null
}
