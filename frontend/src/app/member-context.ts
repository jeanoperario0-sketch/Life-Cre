import { createContext, useContext } from 'react'
import type { Me } from '@/modules/auth/api'

/**
 * The profile the unlocked shell was rendered with. Pages read it from here, not from the query cache, so a page
 * that re-renders while a lock is clearing the cache still has its profile until the shell unmounts it.
 */
export const MemberContext = createContext<Me | null>(null)

/** Reads the profile inside AppLayout routes; RequireUnlocked and SupportRoute provide it. */
export function useMember(): Me {
  const me = useContext(MemberContext)
  if (!me) throw new Error('useMember used outside RequireUnlocked')
  return me
}
