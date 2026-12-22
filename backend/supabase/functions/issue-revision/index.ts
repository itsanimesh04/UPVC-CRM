import { handleIssueRevision } from '../_shared/handlers.ts'
import { buildDeps, corsHeaders, jsonResponse } from '../_shared/supabaseDeps.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse(405, { error: 'Method not allowed.' })
  try {
    const body = await req.json()
    const deps = buildDeps(req.headers.get('Authorization'))
    const result = await handleIssueRevision(body, deps)
    return jsonResponse(result.status, result.body)
  } catch {
    return jsonResponse(400, { error: 'Invalid request payload.' })
  }
})
