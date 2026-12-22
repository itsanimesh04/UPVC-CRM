import { useState, type FormEvent } from 'react'
import { Building2, LogIn, MailCheck, UserPlus } from 'lucide-react'
import { Heading, TextField } from '@/components/controls'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { orgRoleLabels } from '@shared'
import type { OrgInvite, OrgSummary } from '@/adapters/supabaseAdapter'

export function AuthGate({
  onSignIn,
  onSignUp,
}: {
  onSignIn: (email: string, password: string) => Promise<void>
  onSignUp: (email: string, password: string, displayName: string) => Promise<void>
}) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    setInfo('')
    setBusy(true)
    try {
      if (mode === 'signin') {
        await onSignIn(email.trim(), password)
      } else {
        await onSignUp(email.trim(), password, displayName.trim())
        setInfo('Account created. If email confirmation is enabled, check your inbox before signing in.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <div className="w-full max-w-md rounded-xl border bg-background p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-2 text-2xl font-bold tracking-tight">
          <img src="/sill.svg" alt="" className="size-7" />
          Sill
        </div>
        <h1 className="text-lg font-semibold">
          {mode === 'signin' ? 'Sign in to your fabrication workspace' : 'Create a fabricator account'}
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Multi-tenant quoting with organization isolation, server-verified totals and immutable revisions.
        </p>

        <form onSubmit={submit} className="mt-5 space-y-4">
          {mode === 'signup' && (
            <TextField
              label="Full name"
              required
              value={displayName}
              maxLength={80}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          )}
          <TextField
            label="Work email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <TextField
            label="Password"
            type="password"
            required
            minLength={8}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          {info && (
            <p role="status" className="text-xs text-emerald-700">
              {info}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {mode === 'signin' ? <LogIn /> : <UserPlus />}
            {busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </Button>
        </form>

        <div className="mt-4 border-t pt-4 text-center text-xs text-muted-foreground">
          {mode === 'signin' ? (
            <button type="button" className="text-primary hover:underline" onClick={() => setMode('signup')}>
              Need an account? Sign up
            </button>
          ) : (
            <button type="button" className="text-primary hover:underline" onClick={() => setMode('signin')}>
              Already have an account? Sign in
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export function OrgOnboarding({
  orgs,
  invites,
  onSelectOrg,
  onCreateOrg,
  onAcceptInvite,
  onSignOut,
}: {
  orgs: OrgSummary[]
  invites: OrgInvite[]
  onSelectOrg: (orgId: string) => Promise<void>
  onCreateOrg: (name: string) => Promise<void>
  onAcceptInvite: (inviteId: string) => Promise<void>
  onSignOut: () => Promise<void>
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await onCreateOrg(name.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create organization.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <div className="w-full max-w-lg space-y-5 rounded-xl border bg-background p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xl font-bold">
            <Building2 className="size-5 text-primary" /> Choose or create organization
          </div>
          <Button variant="ghost" size="sm" onClick={onSignOut}>
            Sign out
          </Button>
        </div>

        {orgs.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Your organizations
            </h2>
            <div className="divide-y rounded-lg border">
              {orgs.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  disabled={busy}
                  className="flex w-full items-center justify-between p-3 text-left text-sm hover:bg-muted"
                  onClick={() => onSelectOrg(o.id)}
                >
                  <span className="font-semibold">{o.name}</span>
                  <Badge variant="outline">{orgRoleLabels[o.role]}</Badge>
                </button>
              ))}
            </div>
          </div>
        )}

        {invites.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Pending invitations
            </h2>
            <div className="divide-y rounded-lg border">
              {invites.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between p-3 text-sm">
                  <div>
                    <strong>{orgRoleLabels[inv.role]} invite</strong>
                    <small className="block text-xs text-muted-foreground">
                      Expires {inv.expiresAt.slice(0, 10)}
                    </small>
                  </div>
                  <Button size="sm" disabled={busy} onClick={() => onAcceptInvite(inv.id)}>
                    <MailCheck /> Accept
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={submit} className="space-y-3 border-t pt-4">
          <Heading title="New fabrication organization">
            Creates an isolated tenant with its own customer list, catalog, quotes and production orders.
          </Heading>
          <TextField
            label="Organization name"
            required
            placeholder="e.g. Acme Fenestration Pvt Ltd"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
          />
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || !name.trim()}>
            Create organization
          </Button>
        </form>
      </div>
    </div>
  )
}
