import { useSearchParams } from 'react-router'
import { useMember } from '@/app/guards'
import { currentMonth, isMonth } from './money'

/** The month in the URL (?month=2026-12), never after the member's current month. */
export function useMonth(): [string, (month: string) => void, string] {
  const me = useMember()
  const [params, setParams] = useSearchParams()
  const now = currentMonth(me.time_zone)
  const raw = params.get('month')
  const month = isMonth(raw) && raw <= now ? raw : now
  const setMonth = (next: string) =>
    setParams(
      (p) => {
        const copy = new URLSearchParams(p)
        if (next === now) copy.delete('month')
        else copy.set('month', next)
        return copy
      },
      { replace: true },
    )
  return [month, setMonth, now]
}
