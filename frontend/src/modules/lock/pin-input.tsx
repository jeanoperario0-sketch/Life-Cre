import type { ComponentProps } from 'react'
import { Input } from '@/components/ui/input'

/** PIN entry: numeric keypad on phones, never offered to password managers or autofill. */
export function PinInput(props: ComponentProps<typeof Input>) {
  return (
    <Input
      type="password"
      inputMode="numeric"
      autoComplete="off"
      pattern="[0-9]*"
      maxLength={12}
      spellCheck={false}
      className="h-12 font-mono text-lg tracking-[0.3em] md:text-lg"
      {...props}
    />
  )
}
