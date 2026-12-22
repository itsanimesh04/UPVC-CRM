import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  BarChart3,
  Calculator,
  ChevronDown,
  Factory,
  FileText,
  GitBranch,
  LayoutGrid,
  LibraryBig,
  LogOut,
  PanelsTopLeft,
  Pencil,
  Printer,
  Save,
  Settings2,
  Tag,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Heading, InDialogContext } from '@/components/controls'
import { cn } from '@/lib/utils'
import {
  getOpenings,
  makeDesign,
  orgRoleLabels,
  priceQuote,
  rolePermissions,
  type Design,
  type Quote,
} from '@shared'
import { setCloudBridge } from '@/adapters/cloudBridge'
import { SupabaseAdapter, type OrgInvite, type OrgMember, type OrgSummary } from '@/adapters/supabaseAdapter'
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client'
import { AuthGate, OrgOnboarding } from '@/features/auth/AuthScreen'
import { useWorkspace } from '@/store'
import { Canvas } from '@/features/designer/Canvas'
import { Inspector, ItemForm } from '@/features/designer/Inspector'
import { FrameSketch } from '@/features/designer/FrameSketch'
import { LayoutEditor, type LayoutAction } from '@/features/designer/LayoutEditor'
import type { Part } from '@/features/designer/WindowDrawing'
import { PartEditor } from '@/features/designer/PartEditor'
import { Directory, statusNames, type DirectoryPage } from '@/features/quotes/Directory'
import { Items, Breakdown, nextCode } from '@/features/quotes/Items'
import { ProjectGallery } from '@/features/quotes/ProjectGallery'
import { MissingRates, RateEditor, QuoteMaterials } from '@/features/pricing/Pricing'

type PageView =
  | { type: 'designer' }
  | { type: 'directory'; page: Exclude<DirectoryPage, { type: 'edit' }> }
  | { type: 'orders'; convert?: boolean; revisionId?: string }
  | { type: 'catalog' }
  | { type: 'pricing' }
  | { type: 'costing' }
  | { type: 'dashboard' }
  | { type: 'business' }

type Modal =
  | { type: 'revisions' }
  | { type: 'components'; initial?: Part }
  | { type: 'directory'; page: { type: 'edit' } }
  | { type: 'part'; part: Part }
  | { type: 'item'; initial: Design; adding: boolean }
  | { type: 'layout'; action: LayoutAction }
  | { type: 'create'; initial: Design }
  | { type: 'discard'; leave(): void }
  | { type: 'about' | 'breakdown' | 'missing' | 'materials' | 'sketch' }

function pageFromHash(hash: string): PageView {
  const path = hash.replace(/^#\/?/, '').toLowerCase()
  switch (path) {
    case 'quotes':
      return { type: 'directory', page: { type: 'quotes' } }
    case 'quotes/new':
      return { type: 'directory', page: { type: 'new' } }
    case 'customers':
      return { type: 'directory', page: { type: 'customers' } }
    case 'customers/new':
      return { type: 'directory', page: { type: 'customer' } }
    case 'orders':
      return { type: 'orders' }
    case 'catalog':
      return { type: 'catalog' }
    case 'pricing':
      return { type: 'pricing' }
    case 'costing':
      return { type: 'costing' }
    case 'overview':
      return { type: 'dashboard' }
    case 'business':
      return { type: 'business' }
    default:
      return { type: 'designer' }
  }
}

function hashFromPage(view: PageView): string {
  switch (view.type) {
    case 'designer':
      return '#/'
    case 'directory':
      if (view.page.type === 'quotes') return '#/quotes'
      if (view.page.type === 'new') return '#/quotes/new'
      if (view.page.type === 'customers') return '#/customers'
      return '#/customers/new'
    case 'orders':
      return '#/orders'
    case 'catalog':
      return '#/catalog'
    case 'pricing':
      return '#/pricing'
    case 'costing':
      return '#/costing'
    case 'dashboard':
      return '#/overview'
    case 'business':
      return '#/business'
  }
}

const pageTitles: Record<PageView['type'], string> = {
  designer: 'Window designer',
  directory: 'Directory',
  orders: 'Orders',
  catalog: 'Catalog',
  pricing: 'Pricing',
  costing: 'Cost analysis',
  dashboard: 'Overview',
  business: 'Business settings',
}

const Catalog = lazy(() => import('@/features/catalog/Catalog').then((m) => ({ default: m.Catalog })))
const Components = lazy(() => import('@/features/catalog/Components').then((m) => ({ default: m.Components })))
const Costing = lazy(() => import('@/features/pricing/Costing').then((m) => ({ default: m.Costing })))
const RevisionsDialog = lazy(() =>
  import('@/features/quotes/RevisionsDialog').then((m) => ({ default: m.RevisionsDialog })),
)
const OrdersPanel = lazy(() => import('@/features/orders/Orders').then((m) => ({ default: m.OrdersPanel })))
const BusinessSettingsDialog = lazy(() =>
  import('@/features/settings/BusinessSettings').then((m) => ({ default: m.BusinessSettingsDialog })),
)
const Dashboard = lazy(() => import('@/features/quotes/Dashboard').then((m) => ({ default: m.Dashboard })))
const ReportCenter = lazy(() => import('@/features/reports/ReportCenter'))

export default function App() {
  const {
    draft,
    customers,
    activeId,
    dirty,
    storageError,
    role,
    actorName,
    mode,
    activeOrgId,
    activeOrgName,
    selectItem,
    hydrateCloudState,
    applyServerQuote,
    applyServerOrder,
    setStorageError,
  } = useWorkspace()

  const supabaseEnabled = isSupabaseConfigured()
  const [authState, setAuthState] = useState<'ready' | 'loading' | 'signin' | 'onboarding'>(
    supabaseEnabled ? 'loading' : 'ready',
  )
  const [userId, setUserId] = useState<string | null>(null)
  const [orgs, setOrgs] = useState<OrgSummary[]>([])
  const [invites, setInvites] = useState<OrgInvite[]>([])
  const [members, setMembers] = useState<OrgMember[]>([])
  const [adapter, setAdapter] = useState<SupabaseAdapter | null>(null)

  const [page, setPage] = useState<PageView>(() => pageFromHash(window.location.hash))
  const [modal, show] = useState<Modal | null>(null)
  const [tab, changeTab] = useState('design')
  const [expanded, setExpanded] = useState(false)
  const gallerySelection = useRef<string[]>([])
  const [preview, setPreview] = useState<{ ids: string[]; quote?: Quote } | null>(null)
  const [gallery, setGallery] = useState(false)
  const [openingId, setOpeningId] = useState('')

  const design = draft.items.find((d) => d.id === activeId)!
  const openings = getOpenings(design)
  const active = openings.find((o) => o.id === openingId) ?? openings[0]
  const customer = customers.find((c) => c.id === draft.customerId) ?? customers[0]
  const perms = rolePermissions(role)

  const loadOrganization = useCallback(
    async (sb: SupabaseAdapter, uid: string, orgId: string) => {
      const loaded = await sb.loadWorkspace(orgId, uid)
      setMembers(loaded.members)
      hydrateCloudState({
        records: loaded.records,
        role: loaded.role,
        actorName: loaded.actorName,
        orgId,
        orgName: loaded.orgName,
      })
      setCloudBridge({
        saveCustomer: (c, isNew) => sb.saveCustomer(orgId, c, isNew),
        saveMaster: (m) => sb.saveMaster(orgId, m),
        saveBusiness: (b) => sb.saveBusiness(orgId, b),
        saveQuote: (q) => sb.saveQuote(orgId, q),
        issueRevision: (q, note, allow) => sb.issueRevision(orgId, q, note, allow),
        decideRevision: (q, revId, dec, note, ref) =>
          sb.decideRevision(orgId, q.id, revId, dec, loaded.actorName, note, ref),
        unlockDraft: (q) => sb.unlockDraft(orgId, q),
        createOrder: (quoteId, opts) => sb.createOrder(orgId, quoteId, opts),
        updateOrder: (order) => sb.updateOrder(orgId, order),
        inviteMember: (email, r) => sb.inviteMember(orgId, uid, email, r),
        updateMemberRole: (memberId, r) => sb.updateMemberRole(orgId, memberId, r),
      })
      setAuthState('ready')
    },
    [hydrateCloudState],
  )

  useEffect(() => {
    if (!supabaseEnabled) return
    const client = getSupabaseClient()
    const sb = new SupabaseAdapter(client)
    setAdapter(sb)

    async function syncSession() {
      try {
        const session = await sb.getSession()
        if (!session?.user) {
          setCloudBridge(null)
          setUserId(null)
          setAuthState('signin')
          return
        }
        setUserId(session.user.id)
        const { orgs: orgList, invites: invList } = await sb.listOrganizations()
        setOrgs(orgList)
        setInvites(invList)
        if (!orgList.length) {
          setAuthState('onboarding')
          return
        }
        await loadOrganization(sb, session.user.id, orgList[0].id)
      } catch (err) {
        setStorageError(err instanceof Error ? err.message : 'Unable to connect to workspace.')
        setAuthState('signin')
      }
    }

    syncSession()
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange(() => {
      syncSession()
    })
    return () => subscription.unsubscribe()
  }, [supabaseEnabled, loadOrganization, setStorageError])

  const navigate = useCallback((next: PageView) => {
    show(null)
    setPreview(null)
    setPage(next)
    const targetHash = hashFromPage(next)
    if (next.type === 'designer') {
      if (window.location.hash && window.location.hash !== '#/') window.history.pushState(null, '', '#/')
    } else if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash)
    }
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    const syncHash = () => setPage(pageFromHash(window.location.hash))
    window.addEventListener('popstate', syncHash)
    window.addEventListener('hashchange', syncHash)
    return () => {
      window.removeEventListener('popstate', syncHash)
      window.removeEventListener('hashchange', syncHash)
    }
  }, [])

  const close = () => show(null)
  const backToDesigner = () => navigate({ type: 'designer' })
  const directory = (target: DirectoryPage) => {
    if (target.type === 'edit') show({ type: 'directory', page: target })
    else navigate({ type: 'directory', page: target })
  }
  const pricing = () => navigate({ type: 'pricing' })
  const components = (initial?: Part) =>
    draft.book ? show({ type: 'components', initial }) : navigate({ type: 'catalog' })
  const part = (p: Part) => {
    if (p.openingId) setOpeningId(p.openingId)
    show({ type: 'part', part: p })
  }
  const layout = (action: LayoutAction) => show({ type: 'layout', action })
  const openItem = (id: string, tabName = 'design') => {
    selectItem(id)
    setOpeningId('')
    setGallery(false)
    changeTab(tabName)
    window.scrollTo(0, 0)
  }
  const breakdown = () => show({ type: 'breakdown' })
  const openPreview = (overrideQuote?: Quote) => {
    setPreview({ ids: overrideQuote ? overrideQuote.items.map((i) => i.id) : [...gallerySelection.current], quote: overrideQuote })
    window.scrollTo(0, 0)
  }

  function leave(next: () => void) {
    const leaveDraft = () => {
      next()
      changeTab('design')
      setOpeningId('')
      setExpanded(false)
    }
    if (dirty) show({ type: 'discard', leave: leaveDraft })
    else leaveDraft()
  }

  const save = useCallback(
    async (incomplete = false) => {
      const state = useWorkspace.getState()
      if (!perms.canEditQuotes) {
        toast.error('Your role has read-only access to quotes.')
        return
      }
      if (!incomplete && priceQuote(state.draft).missing.length) {
        show({ type: 'missing' })
        return
      }
      if (state.mode === 'supabase' && adapter && state.activeOrgId) {
        try {
          const saved = await adapter.saveQuote(state.activeOrgId, state.draft)
          applyServerQuote(saved)
          close()
          toast.success('Quote saved to cloud workspace')
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to save quote.'
          setStorageError(msg)
          toast.error(msg)
        }
        return
      }
      if (!state.save()) return toast.error(useWorkspace.getState().storageError)
      close()
      toast.success('Quote saved in this browser')
    },
    [perms.canEditQuotes, adapter, applyServerQuote, setStorageError],
  )

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (page.type !== 'designer' || modal || preview || authState !== 'ready') return
      if (event.key === 'Escape') setExpanded(false)
      if (!(event.ctrlKey || event.metaKey)) return
      const key = event.key.toLowerCase()
      if (key === 's' || key === 'p') {
        event.preventDefault()
        if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
        if (key === 's') save()
        else openPreview()
        return
      }
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (key === 'z' || key === 'y') {
        event.preventDefault()
        const store = useWorkspace.getState()
        if (key === 'y' || event.shiftKey) store.redo()
        else store.undo()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [page.type, modal, preview, authState, save])

  useEffect(() => {
    if (!dirty) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  if (authState === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6 text-sm text-muted-foreground" role="status">
        Connecting to Sill workspace…
      </div>
    )
  }

  if (authState === 'signin' && adapter) {
    return (
      <Suspense fallback={<p className="flex min-h-dvh items-center justify-center p-6 text-sm text-muted-foreground">Loading sign-in…</p>}>
        <AuthGate
          onSignIn={async (email, password) => {
            await adapter.signIn(email, password)
          }}
          onSignUp={async (email, password, name) => {
            await adapter.signUp(email, password, name)
          }}
        />
      </Suspense>
    )
  }

  if (authState === 'onboarding' && adapter && userId) {
    return (
      <Suspense fallback={<p className="flex min-h-dvh items-center justify-center p-6 text-sm text-muted-foreground">Loading workspace setup…</p>}>
        <OrgOnboarding
          orgs={orgs}
          invites={invites}
          onSelectOrg={(orgId) => loadOrganization(adapter, userId, orgId)}
          onCreateOrg={async (name) => {
            const orgId = await adapter.createOrganization(name)
            const { orgs: nextOrgs } = await adapter.listOrganizations()
            setOrgs(nextOrgs)
            await loadOrganization(adapter, userId, orgId)
          }}
          onAcceptInvite={async (invId) => {
            const orgId = await adapter.acceptInvitation(invId)
            const { orgs: nextOrgs, invites: nextInv } = await adapter.listOrganizations()
            setOrgs(nextOrgs)
            setInvites(nextInv)
            await loadOrganization(adapter, userId, orgId)
          }}
          onSignOut={() => adapter.signOut()}
        />
      </Suspense>
    )
  }

  const initials = actorName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'AM'

  const directoryList = false
  const isQuotesPage =
    page.type === 'directory' && (page.page.type === 'quotes' || page.page.type === 'new')
  const isCustomersPage =
    page.type === 'directory' && (page.page.type === 'customers' || page.page.type === 'customer')
  const currentPageLabel =
    page.type === 'directory' ? (isCustomersPage ? 'Customers' : 'Quotes') : pageTitles[page.type]
  const widePage =
    page.type === 'catalog' ||
    page.type === 'orders' ||
    page.type === 'dashboard' ||
    page.type === 'costing' ||
    page.type === 'business' ||
    page.type === 'directory'
  return (
    <>
      {preview ? (
        <Suspense fallback={<p className="p-8" role="status">Preparing reports…</p>}>
          <ReportCenter
            quote={preview.quote ?? draft}
            customer={
              preview.quote
                ? (customers.find((c) => c.id === preview.quote!.customerId) ?? customer)
                : customer
            }
            initialIds={preview.ids}
            gallery={gallery}
            onSave={() => save()}
            onClose={() => {
              setPreview(null)
              window.scrollTo(0, 0)
            }}
          />
        </Suspense>
      ) : (
        <div className="app-shell">
          <header className="topbar">
            <button
              type="button"
              className="wordmark"
              title="Window designer"
              onClick={backToDesigner}
            >
              <img src="/sill.svg" alt="" />
              Sill
            </button>
            <span className="rule" />
            <nav>
              <button
                aria-current={isQuotesPage ? 'page' : undefined}
                onClick={() => navigate({ type: 'directory', page: { type: 'quotes' } })}
              >
                <FileText />
                Quotes
              </button>
              <button
                aria-current={isCustomersPage ? 'page' : undefined}
                onClick={() => navigate({ type: 'directory', page: { type: 'customers' } })}
              >
                <Users />
                Customers
              </button>
              <button
                aria-current={page.type === 'orders' ? 'page' : undefined}
                onClick={() => navigate({ type: 'orders' })}
              >
                <Factory />
                Orders
              </button>
              <button
                aria-current={page.type === 'catalog' ? 'page' : undefined}
                onClick={() => navigate({ type: 'catalog' })}
              >
                <LibraryBig />
                Catalog
              </button>
              <button
                aria-current={page.type === 'pricing' ? 'page' : undefined}
                onClick={() => navigate({ type: 'pricing' })}
              >
                <Tag />
                Pricing
              </button>
              {perms.canViewCosts && (
                <button
                  aria-current={page.type === 'costing' ? 'page' : undefined}
                  onClick={() => navigate({ type: 'costing' })}
                >
                  <Calculator />
                  Costing
                </button>
              )}
              <button
                aria-current={page.type === 'dashboard' ? 'page' : undefined}
                onClick={() => navigate({ type: 'dashboard' })}
              >
                <BarChart3 />
                Overview
              </button>
              <button
                aria-current={page.type === 'business' ? 'page' : undefined}
                onClick={() => navigate({ type: 'business' })}
              >
                <Settings2 />
                Business
              </button>
            </nav>
            <button
              className="workspace"
              aria-label={mode === 'supabase' ? `Workspace ${activeOrgName}` : 'About this demo workspace'}
              onClick={() => show({ type: 'about' })}
            >
              <span className="status-dot" />
              {mode === 'supabase' ? `${activeOrgName} · ${orgRoleLabels[role]}` : 'Demo workspace'} <ChevronDown />
              <span className="rule" />
              <span className="avatar">{initials}</span>
            </button>
          </header>
          {page.type === 'designer' && (
            <section className="quote-head">
            <Button
              size="icon-sm"
              variant="ghost"
              title="Back to quotes"
              aria-label="Back to quotes"
              onClick={() => directory({ type: 'quotes' })}
            >
              <ArrowLeft />
            </Button>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-3">
                <h1 className="truncate">
                  <button
                    className="flex max-w-full items-center gap-2"
                    title="Edit quote details"
                    onClick={() => directory({ type: 'edit' })}
                  >
                    <span className="truncate">{draft.title}</span>
                    <Pencil className="size-3.5 shrink-0 text-muted-foreground max-sm:hidden" />
                  </button>
                </h1>
                {/* TODO: confirm quote status transitions and role permissions. */}
                <Badge variant="secondary">{dirty ? 'Unsaved' : statusNames[draft.status]}</Badge>
              </div>
              <p className="truncate">
                {draft.number}
                <span>·</span>
                {customer.name}
                {draft.revisions && draft.revisions.length > 0 && (
                  <>
                    <span>·</span>R{draft.revisions.length}
                  </>
                )}
              </p>
            </div>
            <Button
              size="lg"
              variant="outline"
              aria-label={gallery ? 'Designer' : 'Project gallery'}
              title={gallery ? 'Designer' : 'Project gallery'}
              onClick={() => {
                setGallery(!gallery)
                window.scrollTo(0, 0)
              }}
            >
              {gallery ? <PanelsTopLeft /> : <LayoutGrid />}
              <span>{gallery ? 'Designer' : 'Project gallery'}</span>
            </Button>
            <Button
              size="lg"
              variant="outline"
              aria-label="Revisions"
              title="Revisions & approvals"
              onClick={() => show({ type: 'revisions' })}
            >
              <GitBranch data-icon="inline-start" />
              <span>Revisions</span>
            </Button>
            <Button
              size="lg"
              variant="outline"
              aria-label="Save quote"
              title="Save quote (Ctrl+S)"
              onClick={() => save()}
            >
              <Save data-icon="inline-start" />
              <span>Save quote</span>
            </Button>
            <Button size="lg" aria-label="Preview & print" title="Reports & print (Ctrl+P)" onClick={() => openPreview()}>
              <Printer data-icon="inline-start" />
              <span>Reports &amp; print</span>
            </Button>
          </section>
          )}
          {storageError && (
            <div role="alert" className="border-b p-2 text-center text-destructive">
              {storageError}
            </div>
          )}
          {page.type !== 'designer' ? (
            <main className="page-shell min-h-0 flex-1 overflow-y-auto bg-muted/30" aria-label={currentPageLabel}>
              <div
                className={cn(
                  'mx-auto flex w-full flex-col gap-4 px-4 py-4 sm:px-6 sm:py-6',
                  widePage ? 'max-w-[1280px]' : 'max-w-[840px]',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button variant="ghost" size="sm" className="-ml-2" onClick={backToDesigner}>
                    <ArrowLeft /> Back to designer
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    Active quote: <strong className="text-foreground">{draft.number}</strong> · {draft.title}
                  </span>
                </div>
                <div className="flex flex-col gap-5 rounded-xl border bg-background p-5 shadow-xs sm:p-6">
                  <Suspense
                    fallback={
                      <p className="py-8 text-center text-sm text-muted-foreground" role="status">
                        Loading…
                      </p>
                    }
                  >
                    {page.type === 'directory' && (
                      <Directory
                        page={page.page}
                        go={directory}
                        close={backToDesigner}
                        leave={leave}
                        onDashboard={() => navigate({ type: 'dashboard' })}
                      />
                    )}
                    {page.type === 'catalog' && <Catalog close={backToDesigner} />}
                    {page.type === 'pricing' && <RateEditor onClose={backToDesigner} />}
                    {page.type === 'costing' && <Costing pricing={pricing} close={backToDesigner} />}
                    {page.type === 'dashboard' && (
                      <Dashboard
                        close={backToDesigner}
                        onNewQuote={() => navigate({ type: 'directory', page: { type: 'new' } })}
                        onOpenQuote={(id) => {
                          leave(() => {
                            useWorkspace.getState().openQuote(id)
                            backToDesigner()
                          })
                        }}
                        onOpenOrders={() => navigate({ type: 'orders' })}
                        onOpenRevisions={(id) => {
                          if (id === draft.id) {
                            backToDesigner()
                            show({ type: 'revisions' })
                          } else {
                            leave(() => {
                              useWorkspace.getState().openQuote(id)
                              backToDesigner()
                              show({ type: 'revisions' })
                            })
                          }
                        }}
                      />
                    )}
                    {page.type === 'orders' && (
                      <OrdersPanel
                        initialConvert={page.convert}
                        initialRevisionId={page.revisionId}
                        close={backToDesigner}
                        onOpenWorkshop={(orderQuote) => {
                          openPreview(orderQuote)
                        }}
                        onCreateOrder={
                          mode === 'supabase' && adapter && activeOrgId
                            ? async (opts) => {
                                try {
                                  const created = await adapter.createOrder(activeOrgId, draft.id, opts)
                                  applyServerOrder(created)
                                  return created
                                } catch (err) {
                                  setStorageError(err instanceof Error ? err.message : 'Failed to create order.')
                                  return null
                                }
                              }
                            : undefined
                        }
                        onUpdateOrder={
                          mode === 'supabase' && adapter && activeOrgId
                            ? async (order) => {
                                try {
                                  const saved = await adapter.updateOrder(activeOrgId, order)
                                  applyServerOrder(saved)
                                  return true
                                } catch (err) {
                                  setStorageError(err instanceof Error ? err.message : 'Failed to update order.')
                                  return false
                                }
                              }
                            : undefined
                        }
                        onRecordPayment={
                          mode === 'supabase' && adapter && activeOrgId
                            ? async (orderId, payment) => {
                                const target = useWorkspace.getState().orders.find((o) => o.id === orderId)
                                if (!target) return false
                                try {
                                  const saved = await adapter.updateOrder(activeOrgId, {
                                    ...target,
                                    payments: [...target.payments, { ...payment, id: crypto.randomUUID() }],
                                  })
                                  applyServerOrder(saved)
                                  return true
                                } catch (err) {
                                  setStorageError(err instanceof Error ? err.message : 'Failed to record payment.')
                                  return false
                                }
                              }
                            : undefined
                        }
                      />
                    )}
                    {page.type === 'business' && (
                      <BusinessSettingsDialog
                        close={backToDesigner}
                        members={members}
                        onSaveBusiness={
                          mode === 'supabase' && adapter && activeOrgId
                            ? async (settings) => {
                                try {
                                  await adapter.saveBusiness(activeOrgId, settings)
                                  useWorkspace.getState().saveBusiness(settings)
                                  return true
                                } catch (err) {
                                  setStorageError(err instanceof Error ? err.message : 'Failed to save business settings.')
                                  return false
                                }
                              }
                            : undefined
                        }
                        onInviteMember={
                          mode === 'supabase' && adapter && activeOrgId && userId
                            ? async (email, r) => {
                                try {
                                  await adapter.inviteMember(activeOrgId, userId, email, r)
                                  return true
                                } catch (err) {
                                  toast.error(err instanceof Error ? err.message : 'Failed to invite member.')
                                  return false
                                }
                              }
                            : undefined
                        }
                        onUpdateMemberRole={
                          mode === 'supabase' && adapter && activeOrgId
                            ? async (memberId, r) => {
                                try {
                                  await adapter.updateMemberRole(activeOrgId, memberId, r)
                                  setMembers((prev) => prev.map((m) => (m.userId === memberId ? { ...m, role: r } : m)))
                                  return true
                                } catch (err) {
                                  toast.error(err instanceof Error ? err.message : 'Failed to update role.')
                                  return false
                                }
                              }
                            : undefined
                        }
                      />
                    )}
                  </Suspense>
                </div>
              </div>
            </main>
          ) : gallery ? (
            <ProjectGallery
              selection={gallerySelection}
              key={draft.id}
              onEdit={openItem}
              onBreakdown={breakdown}
              onPricing={pricing}
              onCreate={() => show({ type: 'create', initial: makeDesign(nextCode(draft.items, 'slider'), 'fixed') })}
              onDetails={(item) => show({ type: 'item', initial: item, adding: false })}
            />
          ) : (
            <main className={cn('workbench', expanded && 'expanded')}>
              {!expanded && (
                <Items
                  breakdown={breakdown}
                  form={(initial, adding) => show({ type: 'item', initial, adding })}
                  select={openItem}
                />
              )}
              <Canvas
                design={design}
                part={part}
                components={() => components()}
                draw={() => show({ type: 'sketch' })}
                selected={modal?.type === 'part' ? modal.part : undefined}
                activeOpening={active.id}
                onOpening={setOpeningId}
                layout={layout}
                tab={tab}
                changeTab={changeTab}
                expanded={expanded}
                expand={() => setExpanded(!expanded)}
                pricing={pricing}
              />
              {!expanded && (
                <Inspector
                  key={design.id}
                  design={design}
                  opening={active}
                  choose={setOpeningId}
                  system={() => part({ kind: 'track', openingId: active.id })}
                />
              )}
            </main>
          )}
        </div>
      )}
      {modal && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
        >
          <DialogContent
            key={modal.type === 'directory' ? modal.page.type : modal.type}
            className={cn(
              'flex max-h-[90dvh] flex-col gap-5 overflow-y-auto p-5 sm:max-w-[540px] sm:p-6',
              (directoryList ||
                modal.type === 'materials' ||
                modal.type === 'breakdown' ||
                modal.type === 'revisions') &&
                'sm:max-w-[740px]',
              modal.type === 'layout' && 'sm:max-w-[640px]',
              modal.type === 'create' && 'md:max-w-[840px]',
              modal.type === 'components' && 'sm:max-w-[990px] max-md:gap-3 max-md:p-4',
            )}
          >
            <InDialogContext.Provider value={true}>
              <Suspense
                fallback={
                  <p className="py-8 text-center text-sm text-muted-foreground" role="status">
                    Loading…
                  </p>
                }
              >
                {modal.type === 'components' && (
                  <Components design={design} opening={active} close={close} initial={modal.initial} />
                )}
                {modal.type === 'directory' && (
                  <Directory page={modal.page} go={directory} close={close} leave={leave} />
                )}
            {modal.type === 'part' && (
              <PartEditor
                root={design}
                design={active.design}
                part={modal.part}
                onClose={close}
                components={() => components(modal.part)}
              />
            )}
            {modal.type === 'layout' && (
              <LayoutEditor design={design} opening={active} action={modal.action} close={close} select={setOpeningId} />
            )}
            {modal.type === 'create' && (
              <FrameSketch
                design={modal.initial}
                adding
                close={close}
                created={(id) => {
                  openItem(id)
                  close()
                }}
              />
            )}
            {modal.type === 'sketch' && <FrameSketch design={design} close={close} />}
            {modal.type === 'item' && (
              <ItemForm
                initial={modal.initial}
                adding={modal.adding}
                close={() => {
                  close()
                  changeTab('design')
                }}
              />
            )}
            {modal.type === 'materials' && <QuoteMaterials onPricing={pricing} />}
            {modal.type === 'revisions' && (
              <RevisionsDialog
                close={close}
                onOpenPricing={pricing}
                onPreviewRevision={(snapshotQuote) => {
                  close()
                  openPreview(snapshotQuote)
                }}
                onConvertOrder={(revisionId) => {
                  close()
                  navigate({ type: 'orders', convert: true, revisionId })
                }}
                onIssue={
                  mode === 'supabase' && adapter && activeOrgId
                    ? async (note, allowIncomplete) => {
                        try {
                          const { quote: next } = await adapter.issueRevision(
                            activeOrgId,
                            draft,
                            note,
                            allowIncomplete,
                          )
                          applyServerQuote(next)
                          return true
                        } catch (err) {
                          setStorageError(err instanceof Error ? err.message : 'Failed to issue revision.')
                          return false
                        }
                      }
                    : undefined
                }
                onDecide={
                  mode === 'supabase' && adapter && activeOrgId
                    ? async (revId, decision, note, ref) => {
                        try {
                          const rev = await adapter.decideRevision(
                            activeOrgId,
                            draft.id,
                            revId,
                            decision,
                            actorName,
                            note,
                            ref,
                          )
                          const next: Quote = {
                            ...draft,
                            status: decision === 'approved' ? 'won' : draft.status,
                            revisions: (draft.revisions ?? []).map((r) => (r.id === rev.id ? rev : r)),
                          }
                          applyServerQuote(next)
                          return true
                        } catch (err) {
                          setStorageError(err instanceof Error ? err.message : 'Failed to record approval.')
                          return false
                        }
                      }
                    : undefined
                }
                onUnlock={
                  mode === 'supabase' && adapter && activeOrgId
                    ? async () => {
                        try {
                          const next = await adapter.unlockDraft(activeOrgId, draft)
                          applyServerQuote(next)
                          return true
                        } catch (err) {
                          setStorageError(err instanceof Error ? err.message : 'Failed to unlock revision.')
                          return false
                        }
                      }
                    : undefined
                }
              />
            )}
            {modal.type === 'missing' && (
              <MissingRates onClose={close} onPricing={pricing} onSave={() => save(true)} />
            )}
            {modal.type === 'breakdown' && (
              <Breakdown
                select={(id) => {
                  openItem(id, 'materials')
                  close()
                }}
                pricing={pricing}
                materials={() => show({ type: 'materials' })}
              />
            )}
            {modal.type === 'discard' && (
              <>
                <Heading title="Leave without saving?">
                  Your changes to {draft.title} will be lost. Cancel to return to the editor and save them.
                </Heading>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={close}>
                    Cancel
                  </Button>
                  <Button variant="destructive" onClick={modal.leave}>
                    Discard changes
                  </Button>
                </div>
              </>
            )}
            {modal.type === 'about' && (
              <>
                <Heading title={mode === 'supabase' ? activeOrgName : 'Demo workspace'}>
                  {mode === 'supabase'
                    ? `Signed in as ${actorName} (${orgRoleLabels[role]}). Changes sync to your organization's isolated Supabase database.`
                    : 'This browser stores your sample customers, catalogs, quotes and orders. Use fictional details only.'}
                </Heading>
                <p>
                  Use Project gallery to add or reuse designs and edit several items together. Use Revisions to issue
                  locked snapshots, record approvals and compare changes.
                </p>
                <p>
                  Use Orders to convert won quotes into workshop production schedules and track payments. Configure
                  company branding, prefixes and default taxes in Business settings.
                </p>
                {mode === 'supabase' && orgs.length > 1 && adapter && userId && (
                  <label className="grid gap-1 text-xs font-medium">
                    Switch organization
                    <select
                      aria-label="Switch organization"
                      className="h-9 rounded-md border border-input bg-white px-2"
                      value={activeOrgId ?? ''}
                      onChange={async (e) => {
                        await loadOrganization(adapter, userId, e.target.value)
                        close()
                      }}
                    >
                      {orgs.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({orgRoleLabels[o.role]})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap justify-between gap-2 pt-2">
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => navigate({ type: 'dashboard' })}>
                      <BarChart3 /> Overview
                    </Button>
                    <Button variant="outline" onClick={() => navigate({ type: 'business' })}>
                      <Settings2 /> Business settings
                    </Button>
                  </div>
                  <div className="flex gap-2">
                    {mode === 'supabase' && adapter && (
                      <Button
                        variant="outline"
                        onClick={async () => {
                          await adapter.signOut()
                          close()
                        }}
                      >
                        <LogOut /> Sign out
                      </Button>
                    )}
                    <Button onClick={close}>Got it</Button>
                  </div>
                </div>
              </>
            )}
            </Suspense>
            </InDialogContext.Provider>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
