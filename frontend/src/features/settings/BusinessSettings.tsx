import { useState, type FormEvent } from 'react'
import { Building2, ShieldCheck, Sliders } from 'lucide-react'
import { toast } from 'sonner'
import { Actions, Heading, TextField } from '@/components/controls'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  businessSettingsSchema,
  currencies,
  currencyConfig,
  orgRoleLabels,
  orgRoles,
  paperFromBusiness,
  rolePermissions,
  sampleBusiness,
  type BusinessSettings,
  type Currency,
  type OrgRole,
} from '@shared'
import { useWorkspace } from '@/store'

export type BusinessActions = {
  onSaveBusiness?: (settings: BusinessSettings) => Promise<boolean> | boolean
  members?: { userId: string; displayName: string; email?: string; role: OrgRole }[]
  onInviteMember?: (email: string, role: OrgRole) => Promise<boolean> | boolean
  onUpdateMemberRole?: (userId: string, role: OrgRole) => Promise<boolean> | boolean
}

async function readLogo(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 102400) {
    throw Error('Choose a PNG, JPEG or WebP logo up to 100 KB.')
  }
  const result = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('Unable to read this file.'))
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = result
  await image.decode()
  if (image.width > 2400 || image.height > 2400) throw Error('Scale the logo to at most 2400 pixels per side.')
  return result
}

export function BusinessSettingsDialog({
  onSaveBusiness,
  members = [],
  onInviteMember,
  onUpdateMemberRole,
  close,
}: BusinessActions & { close(): void }) {
  const { business, role, mode, activeOrgName, draft, editQuote, saveBusiness } = useWorkspace()
  const perms = rolePermissions(role)
  const [tab, setTab] = useState<'company' | 'defaults' | 'team'>('company')
  const [form, setForm] = useState<BusinessSettings>(() => structuredClone(business))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<OrgRole>('estimator')

  const update = (patch: Partial<BusinessSettings>) => setForm((f) => ({ ...f, ...patch }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!perms.canEditBusinessSettings || busy) return
    const parsed = businessSettingsSchema.safeParse(form)
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }
    setBusy(true)
    try {
      const ok = onSaveBusiness ? await onSaveBusiness(parsed.data) : saveBusiness(parsed.data)
      if (!ok) {
        setError(useWorkspace.getState().storageError ?? 'Could not save business settings.')
        return
      }
      toast.success('Business settings saved')
      close()
    } finally {
      setBusy(false)
    }
  }

  async function handleInvite() {
    if (!onInviteMember || !inviteEmail.trim() || busy) return
    setBusy(true)
    try {
      const ok = await onInviteMember(inviteEmail.trim(), inviteRole)
      if (ok) {
        setInviteEmail('')
        toast.success('Invitation sent')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Heading title="Business settings">
        {activeOrgName} · Organization defaults for quotes, orders, tax, branding and team roles.
      </Heading>
      <div className="shop-tabs">
        <button type="button" aria-pressed={tab === 'company'} onClick={() => setTab('company')}>
          <Building2 className="mr-1.5 inline size-4" /> Company profile
        </button>
        <button type="button" aria-pressed={tab === 'defaults'} onClick={() => setTab('defaults')}>
          <Sliders className="mr-1.5 inline size-4" /> Quote &amp; pricing defaults
        </button>
        <button type="button" aria-pressed={tab === 'team'} onClick={() => setTab('team')}>
          <ShieldCheck className="mr-1.5 inline size-4" /> Team &amp; roles
        </button>
      </div>

      <form onSubmit={submit} className="space-y-4">
        {tab === 'company' && (
          <div className="space-y-4">
            <div className="two-fields">
              <TextField
                label="Trading / Company name"
                required
                disabled={!perms.canEditBusinessSettings}
                value={form.company}
                maxLength={72}
                onChange={(e) => update({ company: e.target.value })}
              />
              <TextField
                label="Legal entity name"
                disabled={!perms.canEditBusinessSettings}
                value={form.legalName}
                maxLength={100}
                onChange={(e) => update({ legalName: e.target.value })}
              />
              <TextField
                label="Tax ID / GSTIN"
                disabled={!perms.canEditBusinessSettings}
                value={form.gstin}
                maxLength={32}
                onChange={(e) => update({ gstin: e.target.value })}
              />
              <TextField
                label="Contact line"
                disabled={!perms.canEditBusinessSettings}
                value={form.contact}
                maxLength={180}
                onChange={(e) => update({ contact: e.target.value })}
              />
              <TextField
                label="Authorized signer"
                disabled={!perms.canEditBusinessSettings}
                value={form.signer}
                maxLength={72}
                onChange={(e) => update({ signer: e.target.value })}
              />
              <TextField
                label="Website"
                disabled={!perms.canEditBusinessSettings}
                value={form.website}
                maxLength={120}
                onChange={(e) => update({ website: e.target.value })}
              />
            </div>
            <TextField
              label="Workshop / Registered address"
              disabled={!perms.canEditBusinessSettings}
              value={form.address}
              maxLength={240}
              onChange={(e) => update({ address: e.target.value })}
            />
            <div className="flex flex-wrap items-center gap-3">
              <label className="min-w-0 flex-1 text-[13px] font-medium">
                Default company logo (PNG/JPG/WebP ≤ 100 KB)
                <input
                  type="file"
                  aria-label="Business logo"
                  disabled={!perms.canEditBusinessSettings}
                  className="mt-1 block w-full text-xs"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    try {
                      update({ logo: await readLogo(file) })
                      setError('')
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Invalid logo')
                    }
                  }}
                />
              </label>
              {form.logo && (
                <>
                  <img src={form.logo} alt="Business logo preview" className="h-12 max-w-28 object-contain" />
                  <Button type="button" size="sm" variant="outline" onClick={() => update({ logo: undefined })}>
                    Remove logo
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'defaults' && (
          <div className="space-y-4">
            <div className="two-fields">
              <label className="grid gap-1 text-[13px] font-medium">
                Currency
                <select
                  aria-label="Business currency"
                  disabled={!perms.canEditBusinessSettings}
                  className="h-9 rounded-md border border-input bg-white px-2"
                  value={form.currency}
                  onChange={(e) => update({ currency: e.target.value as Currency })}
                >
                  {currencies.map((c) => (
                    <option key={c} value={c}>
                      {currencyConfig[c].label}
                    </option>
                  ))}
                </select>
              </label>
              <TextField
                label="Default validity (days)"
                type="number"
                min={1}
                max={365}
                disabled={!perms.canEditBusinessSettings}
                value={form.validityDays}
                onChange={(e) => update({ validityDays: Number(e.target.value) || 14 })}
              />
              <TextField
                label="Quote number prefix"
                disabled={!perms.canEditBusinessSettings}
                value={form.quotePrefix}
                maxLength={8}
                onChange={(e) => update({ quotePrefix: e.target.value })}
              />
              <TextField
                label="Order number prefix"
                disabled={!perms.canEditBusinessSettings}
                value={form.orderPrefix}
                maxLength={8}
                onChange={(e) => update({ orderPrefix: e.target.value })}
              />
              <TextField
                label="QR label prefix"
                disabled={!perms.canEditBusinessSettings}
                value={form.labelPrefix}
                maxLength={10}
                onChange={(e) => update({ labelPrefix: e.target.value })}
              />
              <label className="grid gap-1 text-[13px] font-medium">
                Default area unit
                <select
                  aria-label="Default area unit"
                  disabled={!perms.canEditBusinessSettings}
                  className="h-9 rounded-md border border-input bg-white px-2"
                  value={form.areaUnit}
                  onChange={(e) => update({ areaUnit: e.target.value === 'ft²' ? 'ft²' : 'm²' })}
                >
                  <option value="m²">m²</option>
                  <option value="ft²">ft²</option>
                </select>
              </label>
              <TextField
                label="Default wastage (%)"
                type="number"
                step="0.01"
                min={0}
                max={100}
                disabled={!perms.canEditBusinessSettings}
                value={form.defaultWaste}
                onChange={(e) => update({ defaultWaste: Number(e.target.value) || 0 })}
              />
              <TextField
                label="Default markup (%)"
                type="number"
                step="0.01"
                min={0}
                max={100}
                disabled={!perms.canEditBusinessSettings}
                value={form.defaultMarkup}
                onChange={(e) => update({ defaultMarkup: Number(e.target.value) || 0 })}
              />
              <TextField
                label="Default tax (%)"
                type="number"
                step="0.01"
                min={0}
                max={100}
                disabled={!perms.canEditBusinessSettings}
                value={form.defaultTax}
                onChange={(e) => update({ defaultTax: Number(e.target.value) || 0 })}
              />
            </div>
            <label className="grid gap-1 text-[13px] font-medium">
              Default payment &amp; quotation terms
              <textarea
                aria-label="Default payment terms"
                rows={3}
                maxLength={600}
                disabled={!perms.canEditBusinessSettings}
                className="rounded-md border border-input bg-white p-2 text-sm font-normal"
                value={form.terms}
                onChange={(e) => update({ terms: e.target.value })}
              />
            </label>
            {perms.canEditQuotes && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const parsed = businessSettingsSchema.safeParse(form)
                  if (!parsed.success) {
                    setError(parsed.error.issues[0].message)
                    return
                  }
                  editQuote({ ...draft, paper: paperFromBusiness(parsed.data, draft.paper) })
                  toast.success('Applied business branding & terms to current draft')
                }}
              >
                Apply branding &amp; terms to current quote ({draft.number})
              </Button>
            )}
          </div>
        )}

        {tab === 'team' && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <span>Your current role</span>
                <Badge>{orgRoleLabels[role]}</Badge>
              </div>
              <p className="mt-2 text-muted-foreground">
                {mode === 'demo'
                  ? 'Local demo runs with Owner privileges. Connect Supabase to enforce multi-tenant authentication and role permissions.'
                  : 'Permissions are enforced by Postgres Row-Level Security and Edge Functions.'}
              </p>
            </div>

            {mode === 'supabase' && (
              <div className="space-y-2 rounded-lg border p-3">
                <h3 className="text-sm font-semibold">Organization members ({members.length})</h3>
                <div className="divide-y">
                  {members.map((m) => (
                    <div key={m.userId} className="flex items-center justify-between py-2">
                      <div>
                        <strong>{m.displayName}</strong>
                        {m.email && <span className="ml-2 text-muted-foreground">{m.email}</span>}
                      </div>
                      {perms.canManageTeam && onUpdateMemberRole ? (
                        <select
                          aria-label={`Role for ${m.displayName}`}
                          className="h-7 rounded border border-input bg-white px-2"
                          value={m.role}
                          onChange={(e) => onUpdateMemberRole(m.userId, e.target.value as OrgRole)}
                        >
                          {orgRoles.map((r) => (
                            <option key={r} value={r}>
                              {orgRoleLabels[r]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge variant="outline">{orgRoleLabels[m.role]}</Badge>
                      )}
                    </div>
                  ))}
                </div>
                {perms.canManageTeam && onInviteMember && (
                  <div className="flex flex-wrap items-end gap-2 border-t pt-3">
                    <TextField
                      label="Invite teammate email"
                      type="email"
                      placeholder="estimator@example.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                    <label className="grid gap-1 font-medium">
                      Role
                      <select
                        aria-label="Invite role"
                        className="h-9 rounded-md border border-input bg-white px-2"
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value as OrgRole)}
                      >
                        {orgRoles
                          .filter((r) => r !== 'owner')
                          .map((r) => (
                            <option key={r} value={r}>
                              {orgRoleLabels[r]}
                            </option>
                          ))}
                      </select>
                    </label>
                    <Button type="button" size="sm" disabled={busy || !inviteEmail.trim()} onClick={handleInvite}>
                      Send invite
                    </Button>
                  </div>
                )}
              </div>
            )}

            <table className="w-full rounded-lg border text-left text-xs">
              <thead className="bg-muted">
                <tr>
                  <th className="p-2">Role</th>
                  <th className="p-2">Quotes</th>
                  <th className="p-2">Approvals</th>
                  <th className="p-2">Orders</th>
                  <th className="p-2">Catalog &amp; Settings</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {orgRoles.map((r) => {
                  const p = rolePermissions(r)
                  return (
                    <tr key={r}>
                      <td className="p-2 font-medium">{orgRoleLabels[r]}</td>
                      <td className="p-2">{p.canEditQuotes ? 'Edit' : 'Read'}</td>
                      <td className="p-2">{p.canApproveRevisions ? 'Approve' : 'View'}</td>
                      <td className="p-2">{p.canUpdateProduction ? 'Update shop' : 'View'}</td>
                      <td className="p-2">{p.canEditCatalog ? 'Manage' : 'Read'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <Actions cancel={close} submit={perms.canEditBusinessSettings ? 'Save settings' : 'Done'}>
          {perms.canEditBusinessSettings && (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto"
              onClick={() => setForm(structuredClone(sampleBusiness))}
            >
              Reset defaults
            </Button>
          )}
        </Actions>
      </form>
    </>
  )
}
