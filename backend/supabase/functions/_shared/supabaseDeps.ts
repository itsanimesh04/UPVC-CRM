import { createClient } from '@supabase/supabase-js'
import type { OrgRole } from '../../../../shared/index.ts'
import type { ServerDeps } from './handlers.ts'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function buildDeps(authHeader: string | null): ServerDeps {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!url || !anonKey || !serviceKey) {
    throw new Error('Supabase function environment is incomplete.')
  }

  const userClient = createClient(url, anonKey, {
    global: { headers: authHeader ? { Authorization: authHeader } : {} },
    auth: { persistSession: false },
  })
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false },
  })

  return {
    async getUser() {
      if (!authHeader) return null
      const { data, error } = await userClient.auth.getUser()
      if (error || !data.user) return null
      return {
        id: data.user.id,
        email: data.user.email,
        displayName: (data.user.user_metadata?.display_name as string | undefined) ?? data.user.email,
      }
    },
    async getMembership(orgId, userId) {
      const { data } = await admin
        .from('org_memberships')
        .select('role, display_name')
        .eq('org_id', orgId)
        .eq('user_id', userId)
        .maybeSingle()
      if (!data) return null
      return { role: data.role as OrgRole, displayName: (data.display_name as string) || '' }
    },
    async getOrgPrefix(orgId) {
      const { data } = await admin.from('organizations').select('settings').eq('id', orgId).single()
      const settings = (data?.settings ?? {}) as Record<string, unknown>
      return {
        quotePrefix:
          typeof settings.quotePrefix === 'string' && settings.quotePrefix ? settings.quotePrefix : 'QT',
        orderPrefix:
          typeof settings.orderPrefix === 'string' && settings.orderPrefix ? settings.orderPrefix : 'ORD',
      }
    },
    async getMaster(orgId) {
      const { data } = await admin
        .from('catalog_masters')
        .select('revision, definitions, lists, default_list')
        .eq('org_id', orgId)
        .maybeSingle()
      if (!data) return null
      return {
        definitions: data.definitions,
        lists: data.lists,
        defaultList: data.default_list,
      }
    },
    async customerExistsInOrg(orgId, customerId) {
      const { data } = await admin
        .from('customers')
        .select('id')
        .eq('org_id', orgId)
        .eq('id', customerId)
        .maybeSingle()
      return !!data
    },
    async getQuoteRow(orgId, quoteId) {
      const { data } = await admin.from('quotes').select('*').eq('org_id', orgId).eq('id', quoteId).maybeSingle()
      return data as Record<string, unknown> | null
    },
    async saveQuoteAtomic(params) {
      const { data, error } = await admin.rpc('save_quote_atomic', params)
      if (error) throw new Error(error.message)
      return data as Record<string, unknown>
    },
    async issueRevisionAtomic(params) {
      const { data, error } = await admin.rpc('issue_quote_revision_atomic', params)
      if (error) throw new Error(error.message)
      return data as Record<string, unknown>
    },
    async createOrderAtomic(params) {
      const { data, error } = await admin.rpc('create_order_atomic', params)
      if (error) throw new Error(error.message)
      return data as Record<string, unknown>
    },
  }
}

export function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
