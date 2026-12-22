import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

let cachedClient: SupabaseClient<Database> | null = null

export function readSupabaseEnv() {
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim()
  const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim()
  if (key && (/^sb_secret_/i.test(key) || /service_role/i.test(key))) {
    throw new Error('Security violation: secret or service-role key must never be exposed in VITE_* variables.')
  }
  return { url, key }
}

export function isSupabaseConfigured(): boolean {
  try {
    const { url, key } = readSupabaseEnv()
    return Boolean(url && key)
  } catch {
    return false
  }
}

export function getSupabaseClient(): SupabaseClient<Database> {
  if (cachedClient) return cachedClient
  const { url, key } = readSupabaseEnv()
  if (!url || !key) {
    throw new Error('Supabase environment variables are not configured.')
  }
  cachedClient = createClient<Database>(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
  return cachedClient
}
