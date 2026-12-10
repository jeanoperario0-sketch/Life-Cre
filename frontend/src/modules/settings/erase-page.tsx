import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/shared/form-field'
import { FormError } from '@/components/shared/form-dialog'
import { errorMessage } from '@/components/shared/states'
import { getLocalClient } from '@/local/client'
import { ApiError } from '@/services/api-client'
import { clearMemberData, LOCK_QUERY_KEY } from '@/services/query-client'
import { useEraseDevice } from './api'
import { forgetPersistentStorageRequest } from './storage'

const CONFIRM_WORD = 'ERASE'
const CONFIRM_MESSAGE = 'Type ERASE to confirm.'

/**
 * Erase (public layout, reachable while locked from "Forgot your PIN?"). The typed word is checked here and again
 * in the worker. Afterwards a fresh worker starts on empty storage and the member lands on setup.
 */
export function ErasePage() {
  const erase = useEraseDevice()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  const [fieldError, setFieldError] = useState<string>()
  const [formError, setFormError] = useState<string>()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setFieldError(undefined)
    setFormError(undefined)
    if (typed !== CONFIRM_WORD) {
      setFieldError(CONFIRM_MESSAGE)
      inputRef.current?.focus()
      return
    }
    erase.mutate(undefined, {
      onSuccess: () => {
        clearMemberData(queryClient)
        // The old lock state must not route the member anywhere: the fresh worker answers again.
        queryClient.removeQueries({ queryKey: LOCK_QUERY_KEY })
        forgetPersistentStorageRequest()
        getLocalClient()?.retry()
        toast.success('Life OS was erased on this device.')
        navigate('/setup', { replace: true })
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'validation_failed') {
          setFieldError(error.fields?.confirm?.[0] ?? CONFIRM_MESSAGE)
          inputRef.current?.focus()
          return
        }
        // A restore is still running in the worker: nothing was erased, and restarting now would cut the restore off.
        if (error instanceof ApiError && error.code === 'restore_running') {
          setFormError(error.message)
          return
        }
        // The worker may have closed its database part-way: a fresh worker reopens whatever is left.
        getLocalClient()?.retry()
        setFormError(errorMessage(error))
      },
    })
  }

  return (
    <div className="grid gap-5">
      <h1 id="page-title" tabIndex={-1} className="font-heading text-3xl font-extrabold tracking-tight outline-none">
        Erase Life OS
      </h1>
      <p>
        Erasing deletes everything Life OS keeps on this device: your journal, your entries, your settings and your PIN. It can&apos;t be
        undone.
      </p>
      <p className="rounded-lg border-l-4 border-sun bg-muted px-3 py-2.5 text-sm">
        If you forget your PIN, your journal can&apos;t be recovered by anyone. If you have a backup file, you can restore it after you set up
        again, with the PIN you used when you made it.
      </p>
      <form onSubmit={submit} noValidate className="grid gap-4 rounded-xl bg-card p-5 shadow-raised">
        <FormError message={formError} />
        <FormField label="Type ERASE to confirm" error={fieldError}>
          <Input
            ref={inputRef}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="font-mono tracking-widest"
          />
        </FormField>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="destructive" disabled={erase.isPending}>
            {erase.isPending ? 'Erasing…' : 'Erase everything'}
          </Button>
          <Link to="/today" className="font-bold underline underline-offset-2">
            Keep my data
          </Link>
        </div>
      </form>
    </div>
  )
}
