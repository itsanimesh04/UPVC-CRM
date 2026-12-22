import { useState } from 'react'
import { CheckCircle2, ClipboardCheck, FileDiff, Lock, Printer, Send, Unlock, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Heading, TextField } from '@/components/controls'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  diffRevisions,
  formatCurrency,
  priceQuote,
  quoteFromRevision,
  rolePermissions,
  type Quote,
  type QuoteRevision,
} from '@shared'
import { useWorkspace } from '@/store'

export type RevisionActions = {
  onIssue?: (note: string, allowIncomplete: boolean) => Promise<boolean> | boolean
  onDecide?: (
    revisionId: string,
    decision: 'approved' | 'rejected',
    note: string,
    customerRef: string,
  ) => Promise<boolean> | boolean
  onUnlock?: () => Promise<boolean> | boolean
  onConvertOrder?: (revisionId?: string) => void
  onPreviewRevision?: (snapshotQuote: Quote) => void
  onOpenPricing?: () => void
}

const approvalBadgeVariant: Record<QuoteRevision['approval']['state'], 'default' | 'secondary' | 'destructive' | 'outline'> = {
  pending: 'secondary',
  approved: 'default',
  rejected: 'destructive',
  superseded: 'outline',
}

export function RevisionsDialog({
  onIssue,
  onDecide,
  onUnlock,
  onConvertOrder,
  onPreviewRevision,
  onOpenPricing,
  close,
}: RevisionActions & { close(): void }) {
  const { draft, role, business, issueQuoteRevision, decideQuoteRevision, unlockQuoteDraft } = useWorkspace()
  const perms = rolePermissions(role)
  const revisions = [...(draft.revisions ?? [])].sort((a, b) => b.revision - a.revision)
  const currentAmounts = priceQuote(draft)
  const [note, setNote] = useState('')
  const [allowProvisional, setAllowProvisional] = useState(false)
  const [decidingId, setDecidingId] = useState<string | null>(null)
  const [decisionNote, setDecisionNote] = useState('')
  const [customerRef, setCustomerRef] = useState('')
  const [compareLeft, setCompareLeft] = useState(revisions[1]?.id ?? '')
  const [compareRight, setCompareRight] = useState(revisions[0]?.id ?? '')
  const [busy, setBusy] = useState(false)

  const leftRev = revisions.find((r) => r.id === compareLeft) ?? revisions[1]
  const rightRev = revisions.find((r) => r.id === compareRight) ?? revisions[0]
  const diff = leftRev && rightRev && leftRev.id !== rightRev.id ? diffRevisions(leftRev, rightRev) : null

  async function handleIssue() {
    if (busy) return
    setBusy(true)
    try {
      const ok = onIssue ? await onIssue(note, allowProvisional) : issueQuoteRevision(note, allowProvisional)
      if (ok) {
        setNote('')
        setAllowProvisional(false)
        setCompareLeft('')
        setCompareRight('')
        toast.success('Revision issued and snapshot locked')
      } else {
        const err = useWorkspace.getState().storageError
        if (err) toast.error(err)
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleDecision(revId: string, decision: 'approved' | 'rejected') {
    if (busy) return
    setBusy(true)
    try {
      const ok = onDecide
        ? await onDecide(revId, decision, decisionNote, customerRef)
        : decideQuoteRevision(revId, decision, decisionNote, customerRef)
      if (ok) {
        setDecidingId(null)
        setDecisionNote('')
        setCustomerRef('')
        toast.success(decision === 'approved' ? 'Revision approved' : 'Changes requested on revision')
      } else {
        const err = useWorkspace.getState().storageError
        if (err) toast.error(err)
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleUnlock() {
    if (busy) return
    setBusy(true)
    try {
      const ok = onUnlock ? await onUnlock() : unlockQuoteDraft()
      if (ok) toast.success('Unlocked draft for next revision')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Heading title="Quotation revisions &amp; approvals">
        {draft.number} · {draft.title}. Issued revisions freeze designs, catalog rules, rates and totals so later
        catalog edits cannot alter past quotes.
      </Heading>

      {draft.lockedRevisionId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-accent p-3 text-[13px]">
          <span className="flex items-center gap-2 font-medium text-accent-foreground">
            <Lock className="size-4" /> Latest issued revision is locked for customer review.
          </span>
          {perms.canEditQuotes && (
            <Button size="sm" variant="outline" disabled={busy} onClick={handleUnlock}>
              <Unlock /> Start next draft revision
            </Button>
          )}
        </div>
      )}

      {perms.canEditQuotes && (
        <section className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold">Issue revision R{revisions.length + 1}</h3>
              <p className="text-xs text-muted-foreground">
                Current draft total: <b>{formatCurrency(currentAmounts.total, business.currency)}</b>
                {currentAmounts.missing.length > 0 && ` (${currentAmounts.missing.length} missing rates)`}
              </p>
            </div>
            <Button
              size="sm"
              disabled={busy || (currentAmounts.missing.length > 0 && !allowProvisional)}
              onClick={handleIssue}
            >
              <Send /> Issue R{revisions.length + 1}
            </Button>
          </div>
          <TextField
            label="Revision summary / change note"
            placeholder="e.g. Initial proposal or updated solar grey glass"
            value={note}
            maxLength={400}
            onChange={(e) => setNote(e.target.value)}
          />
          {currentAmounts.missing.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-amber-50 p-2 text-xs text-amber-950">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={allowProvisional}
                  onChange={(e) => setAllowProvisional(e.target.checked)}
                />
                Allow issuing with {currentAmounts.missing.length} missing rate(s) as provisional
              </label>
              {onOpenPricing && (
                <button type="button" className="font-semibold underline" onClick={onOpenPricing}>
                  Complete rates
                </button>
              )}
            </div>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h3 className="font-semibold">Issued revisions ({revisions.length})</h3>
        {!revisions.length ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            No revisions issued yet. Issue R1 to lock a snapshot for customer approval.
          </p>
        ) : (
          <div className="divide-y rounded-lg border">
            {revisions.map((rev) => (
              <div key={rev.id} className="space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{rev.label}</span>
                    <Badge variant={approvalBadgeVariant[rev.approval.state]}>{rev.approval.state}</Badge>
                    {rev.provisional && <Badge variant="outline">Provisional</Badge>}
                    <span className="text-xs text-muted-foreground">
                      {rev.createdAt.slice(0, 10)} · {rev.createdBy}
                    </span>
                  </div>
                  <strong className="tabular-nums">
                    {formatCurrency(rev.computed.total, business.currency)}
                  </strong>
                </div>
                {rev.note && <p className="text-xs text-muted-foreground">{rev.note}</p>}
                {rev.approval.decidedAt && (
                  <p className="text-xs text-muted-foreground">
                    Decision by {rev.approval.decidedBy} on {rev.approval.decidedAt.slice(0, 10)}
                    {rev.approval.customerReference ? ` · Ref: ${rev.approval.customerReference}` : ''}
                    {rev.approval.decisionNote ? ` · "${rev.approval.decisionNote}"` : ''}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {onPreviewRevision && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onPreviewRevision(quoteFromRevision(draft, rev))}
                    >
                      <Printer /> View snapshot
                    </Button>
                  )}
                  {rev.approval.state === 'pending' && perms.canApproveRevisions && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDecidingId(decidingId === rev.id ? null : rev.id)}
                    >
                      <ClipboardCheck /> Record decision
                    </Button>
                  )}
                  {rev.approval.state === 'approved' && perms.canConvertOrder && onConvertOrder && (
                    <Button size="sm" onClick={() => onConvertOrder(rev.id)}>
                      Create order from {rev.label}
                    </Button>
                  )}
                </div>
                {decidingId === rev.id && (
                  <div className="mt-2 space-y-2 rounded-md bg-muted p-3">
                    <div className="two-fields">
                      <TextField
                        label="Customer PO / Approval ref"
                        placeholder="PO-2026-88"
                        value={customerRef}
                        maxLength={120}
                        onChange={(e) => setCustomerRef(e.target.value)}
                      />
                      <TextField
                        label="Decision note"
                        placeholder="Approved as quoted"
                        value={decisionNote}
                        maxLength={400}
                        onChange={(e) => setDecisionNote(e.target.value)}
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => handleDecision(rev.id, 'rejected')}
                      >
                        <XCircle /> Reject / Request changes
                      </Button>
                      <Button size="sm" disabled={busy} onClick={() => handleDecision(rev.id, 'approved')}>
                        <CheckCircle2 /> Approve revision
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {revisions.length >= 2 && (
        <section className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <FileDiff className="size-4 text-primary" />
            <h3 className="font-semibold">Compare revisions</h3>
          </div>
          <div className="two-fields">
            <label className="grid gap-1 text-xs font-medium">
              Baseline revision
              <select
                aria-label="Baseline revision"
                className="h-9 rounded-md border border-input bg-white px-2"
                value={leftRev?.id ?? ''}
                onChange={(e) => setCompareLeft(e.target.value)}
              >
                {revisions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.createdAt.slice(0, 10)})
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-medium">
              Compared revision
              <select
                aria-label="Compared revision"
                className="h-9 rounded-md border border-input bg-white px-2"
                value={rightRev?.id ?? ''}
                onChange={(e) => setCompareRight(e.target.value)}
              >
                {revisions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.createdAt.slice(0, 10)})
                  </option>
                ))}
              </select>
            </label>
          </div>
          {diff && (
            <div className="space-y-2 text-xs">
              <p className="font-medium">
                Net total delta:{' '}
                <span className={diff.totalDelta >= 0 ? 'text-primary' : 'text-emerald-700'}>
                  {diff.totalDelta >= 0 ? '+' : ''}
                  {formatCurrency(diff.totalDelta, business.currency)}
                </span>
              </p>
              <div className="divide-y rounded border">
                {diff.entries.map((entry) => (
                  <div key={entry.code} className="flex flex-wrap items-center justify-between gap-2 p-2">
                    <div>
                      <b className="mr-2">{entry.code}</b>
                      <Badge variant="outline">{entry.change}</Badge>
                      <span className="ml-2 text-muted-foreground">{entry.detail}</span>
                    </div>
                    <span className="tabular-nums">
                      {entry.beforeCost !== null ? formatCurrency(entry.beforeCost, business.currency) : '—'} →{' '}
                      {entry.afterCost !== null ? formatCurrency(entry.afterCost, business.currency) : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="flex justify-end gap-2 border-t pt-3">
        {perms.canConvertOrder && onConvertOrder && !draft.revisions?.some((r) => r.approval.state === 'approved') && (
          <Button variant="outline" onClick={() => onConvertOrder(undefined)}>
            Convert quote to order
          </Button>
        )}
        <Button onClick={close}>Done</Button>
      </div>
    </>
  )
}
