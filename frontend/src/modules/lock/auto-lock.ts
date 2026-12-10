import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { useLockNow } from './api'

/**
 * Locks Life OS once it has been hidden for `minutes`. A timer covers the hidden period; browsers may pause
 * timers in background tabs, so coming back after the time has passed also locks before anything shows.
 */
export function useAutoLock(minutes: number) {
  const lockNow = useLockNow()
  const location = useLocation()
  const here = useRef('')
  useEffect(() => {
    here.current = location.pathname + location.search
  }, [location.pathname, location.search])

  useEffect(() => {
    const limit = minutes * 60_000
    let timer: ReturnType<typeof setTimeout> | undefined
    let hiddenAt: number | null = null
    let locking = false

    const lock = () => {
      if (locking) return
      locking = true
      clearTimeout(timer)
      void lockNow(here.current)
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
