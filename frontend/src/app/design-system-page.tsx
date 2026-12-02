import { useState } from 'react'
import { toast } from 'sonner'
import { CircleAlert, Info, MoreHorizontal, Plus } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/shared/form-field'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState, LoadingState, UnavailableNotice } from '@/components/shared/states'
import { ApiError } from '@/services/api-client'

/**
 * Development-only reference of every reusable component in its states (docs/ux/03-design-system.md).
 * Mounted only when import.meta.env.DEV is true. Sample values here are labels for a component
 * gallery, not member data, and are never persisted.
 */
const SWATCHES = [
  ['background', 'Fog'],
  ['card', 'Card'],
  ['foreground', 'Pine ink'],
  ['muted-foreground', 'Muted text'],
  ['lagoon', 'Lagoon'],
  ['sun', 'Marigold'],
  ['plum', 'Plum'],
  ['night', 'Night'],
  ['destructive', 'Danger'],
  ['ring', 'Focus ring'],
] as const

export function DesignSystemPage() {
  const [note, setNote] = useState('')
  return (
    <>
      <PageHeader eyebrow="Development only" title="Design system" description="Tokens and components as built. Source: docs/ux/03-design-system.md." />

      <section aria-labelledby="ds-color" className="mb-10">
        <h2 id="ds-color" className="mb-3 text-2xl font-semibold">Color</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {SWATCHES.map(([token, name]) => (
            <li key={token} className="overflow-hidden rounded-xl bg-card shadow-raised">
              <div className="h-14 border-b" style={{ background: `var(--${token})` }} />
              <p className="px-3 py-2 text-sm">
                <span className="block font-bold">{name}</span>
                <code className="tabular text-xs text-muted-foreground">--{token}</code>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="ds-type" className="mb-10 space-y-2">
        <h2 id="ds-type" className="mb-3 text-2xl font-semibold">Typography</h2>
        <p className="font-heading text-5xl font-extrabold tracking-[-0.035em]">Display — Bricolage Grotesque</p>
        <p className="text-lg">Body — Atkinson Hyperlegible, chosen for readability.</p>
        <p className="tabular">Data — IBM Plex Mono 07:12 · ₱128.30</p>
      </section>

      <section aria-labelledby="ds-buttons" className="mb-10 space-y-3">
        <h2 id="ds-buttons" className="text-2xl font-semibold">Buttons</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => toast.success('Saved')}>Primary</Button>
          <Button variant="secondary" onClick={() => toast('Secondary action')}>Secondary</Button>
          <Button variant="outline" onClick={() => toast('Outline action')}>Outline</Button>
          <Button variant="ghost" onClick={() => toast('Ghost action')}>Ghost</Button>
          <Button variant="destructive" onClick={() => toast('Destructive action')}>Destructive</Button>
          <Button variant="link" onClick={() => toast('Link action')}>Link</Button>
          <Button disabled>Disabled</Button>
          <Button size="icon" aria-label="Add" onClick={() => toast('Add')}>
            <Plus aria-hidden />
          </Button>
          <Button size="lg" onClick={() => toast('Large')}>Large (44 px)</Button>
        </div>
      </section>

      <section aria-labelledby="ds-inputs" className="mb-10 grid max-w-md gap-4">
        <h2 id="ds-inputs" className="text-2xl font-semibold">Inputs</h2>
        <FormField label="Email" hint="We never share it.">
          <Input type="email" autoComplete="off" />
        </FormField>
        <FormField label="Amount" error="Enter an amount greater than 0, like 12.50.">
          <Input inputMode="decimal" defaultValue="0" />
        </FormField>
        <FormField label="Note" hint={`${note.length} / 1000`}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </FormField>
        <div className="flex items-center gap-3">
          <Checkbox id="ds-check" />
          <label htmlFor="ds-check">Remember this choice</label>
        </div>
      </section>

      <section aria-labelledby="ds-overlays" className="mb-10 space-y-3">
        <h2 id="ds-overlays" className="text-2xl font-semibold">Dialogs and menus</h2>
        <div className="flex flex-wrap gap-2">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Log sleep</DialogTitle>
                <DialogDescription>Dialogs trap focus and return it to the trigger on close.</DialogDescription>
              </DialogHeader>
              <FormField label="Went to bed">
                <Input type="time" />
              </FormField>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button onClick={() => toast.success('Sleep saved')}>Save sleep</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive">Delete entry…</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
                <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => toast('Entry deleted')}>Delete entry</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More actions">
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => toast('Edit')}>Edit</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => toast('Duplicate')}>Duplicate</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => toast('Delete')}>Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </section>

      <section aria-labelledby="ds-data" className="mb-10 space-y-3">
        <h2 id="ds-data" className="text-2xl font-semibold">Cards, tables, tabs</h2>
        <Card className="max-w-md shadow-raised ring-0">
          <CardHeader>
            <CardTitle>
              <h3 className="font-heading text-lg font-semibold">Card title</h3>
            </CardTitle>
            <CardDescription>Cards group one topic. Titles are real headings.</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge>Badge</Badge> <Badge variant="secondary">Secondary</Badge> <Badge variant="outline">Outline</Badge>
          </CardContent>
        </Card>
        <Table>
          <TableCaption>Tables keep numbers in the mono face and right-aligned.</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Category</TableHead>
              <TableHead scope="col" className="text-right">Share</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Category A</TableCell>
              <TableCell className="tabular text-right">64%</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Category B</TableCell>
              <TableCell className="tabular text-right">36%</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <Tabs defaultValue="one">
          <TabsList aria-label="Example tabs">
            <TabsTrigger value="one">Entries</TabsTrigger>
            <TabsTrigger value="two">Notes</TabsTrigger>
          </TabsList>
          <TabsContent value="one" className="pt-3">Arrow keys move between tabs.</TabsContent>
          <TabsContent value="two" className="pt-3">Second panel.</TabsContent>
        </Tabs>
      </section>

      <section aria-labelledby="ds-states" className="mb-10 grid gap-4">
        <h2 id="ds-states" className="text-2xl font-semibold">Alerts and states</h2>
        <Alert>
          <Info aria-hidden />
          <AlertTitle>Information</AlertTitle>
          <AlertDescription>Neutral message.</AlertDescription>
        </Alert>
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>Something failed</AlertTitle>
          <AlertDescription>Say what happened and how to fix it.</AlertDescription>
        </Alert>
        <EmptyState title="No expenses this month" description="Empty states invite one action." action={<Button size="sm">Add expense</Button>} />
        <LoadingState label="Loading example" rows={2} />
        <ErrorState error={new ApiError({ status: 0, code: 'network_error', message: "Can't reach Life OS. Check your connection and try again." })} onRetry={() => toast('Retry')} />
        <UnavailableNotice title="Meals" description="Unavailable features are labelled, never shown as working controls." />
      </section>
    </>
  )
}
