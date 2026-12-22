import type { BusinessSettings, Customer, Master, Order, OrgRole, Quote, QuoteRevision } from '@shared'

export interface CloudBridge {
  saveCustomer: (customer: Customer, isNew: boolean) => Promise<void>
  saveMaster: (master: Master) => Promise<void>
  saveBusiness: (business: BusinessSettings) => Promise<void>
  saveQuote: (quote: Quote) => Promise<Quote>
  issueRevision: (
    quote: Quote,
    note: string,
    allowIncomplete: boolean,
  ) => Promise<{ revision: QuoteRevision; quote: Quote }>
  decideRevision: (
    quote: Quote,
    revisionId: string,
    decision: 'approved' | 'rejected',
    note: string,
    customerReference: string,
  ) => Promise<QuoteRevision>
  unlockDraft: (quote: Quote) => Promise<Quote>
  createOrder: (
    quoteId: string,
    options: { revisionId?: string; dueDate?: string; poNumber?: string; notes?: string },
  ) => Promise<Order>
  updateOrder: (order: Order) => Promise<Order>
  inviteMember: (email: string, role: OrgRole) => Promise<void>
  updateMemberRole: (userId: string, role: OrgRole) => Promise<void>
}

let activeBridge: CloudBridge | null = null

export function setCloudBridge(bridge: CloudBridge | null) {
  activeBridge = bridge
}

export function getCloudBridge(): CloudBridge | null {
  return activeBridge
}
