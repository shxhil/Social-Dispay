import {
  ADMIN_APPROVAL_EMAIL,
  CORS_HEADERS,
  createAdminClient,
  createTokenPair,
  hashToken,
  jsonResponse,
  sendApprovalRequestEmail
} from '../_shared/approval.ts'

type SupabaseAdminClient = NonNullable<ReturnType<typeof createAdminClient>>

interface ApprovalRow {
  user_id: string
  username: string
  business_name: string
  status: 'pending' | 'approved' | 'rejected'
  email_delivery_status: string
  email_delivery_error: string | null
  requested_at: string
  last_notified_at: string | null
  decided_at: string | null
  decided_by: string | null
}

async function applyApprovalDecision(
  supabaseAdmin: SupabaseAdminClient,
  row: ApprovalRow,
  decision: 'approve' | 'reject',
  decidedBy: string
) {
  const nextStatus = decision === 'approve' ? 'approved' : 'rejected'
  const decidedAt = new Date().toISOString()

  const { error: approvalUpdateErr } = await supabaseAdmin
    .from('account_approvals')
    .update({
      status: nextStatus,
      decided_at: decidedAt,
      decided_by: decidedBy,
      decision_token_hash: null
    })
    .eq('user_id', row.user_id)

  if (approvalUpdateErr) throw new Error(approvalUpdateErr.message)

  const { error: memberUpdateErr } = await supabaseAdmin
    .from('business_members')
    .update({ is_active: decision === 'approve' })
    .eq('user_id', row.user_id)

  if (memberUpdateErr) throw new Error(memberUpdateErr.message)

  const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(row.user_id)
  const existingAppMeta = (userRes?.user?.app_metadata ?? {}) as Record<string, unknown>

  const { error: authUpdateErr } = await supabaseAdmin.auth.admin.updateUserById(row.user_id, {
    app_metadata: {
      ...existingAppMeta,
      approval_status: nextStatus
    }
  })

  if (authUpdateErr) throw new Error(authUpdateErr.message)

  const { data: memberRow } = await supabaseAdmin
    .from('business_members')
    .select('business_id')
    .eq('user_id', row.user_id)
    .limit(1)
    .maybeSingle()

  if (memberRow?.business_id) {
    await supabaseAdmin.from('audit_logs').insert({
      business_id: memberRow.business_id,
      actor_user_id: row.user_id,
      action: decision === 'approve' ? 'AccountApproved' : 'AccountRejected',
      entity_type: 'Account',
      summary: `${decidedBy} ${nextStatus} registration for '@${row.username}'`
    })
  }

  return {
    userId: row.user_id,
    username: row.username,
    businessName: row.business_name,
    status: nextStatus,
    decidedAt
  }
}

async function authenticateCaller(req: Request, supabaseAdmin: SupabaseAdminClient) {
  const authHeader = req.headers.get('authorization') ?? ''
  const jwt = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''
  if (!jwt) return null
  const { data, error } = await supabaseAdmin.auth.getUser(jwt)
  if (error || !data.user) return null
  return data.user
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  const supabaseAdmin = createAdminClient()
  if (!supabaseAdmin) {
    return jsonResponse({ error: 'Server authentication environment is not configured.' }, 500)
  }

  try {
    const body = (await req.json()) as {
      action?: string
      token?: string
      decision?: string
      targetUserId?: string
    }

    const action = body.action

    if (action === 'inspect') {
      const token = (body.token ?? '').trim()
      if (token.length < 16) {
        return jsonResponse({ error: 'Invalid approval token.' }, 400)
      }
      const tokenHash = await hashToken(token)
      const { data: row, error } = await supabaseAdmin
        .from('account_approvals')
        .select('user_id, username, business_name, status, requested_at, decided_at, decided_by')
        .eq('decision_token_hash', tokenHash)
        .maybeSingle()

      if (error || !row) {
        return jsonResponse(
          { error: 'Approval link is invalid, expired, or has already been processed.' },
          404
        )
      }

      return jsonResponse({
        username: row.username,
        businessName: row.business_name,
        status: row.status,
        requestedAt: row.requested_at,
        decidedAt: row.decided_at,
        decidedBy: row.decided_by,
        adminEmail: ADMIN_APPROVAL_EMAIL
      })
    }

    if (action === 'decide') {
      const token = (body.token ?? '').trim()
      const decision = body.decision === 'approve' || body.decision === 'reject' ? body.decision : null
      if (token.length < 16 || !decision) {
        return jsonResponse({ error: 'Valid token and decision are required.' }, 400)
      }

      const tokenHash = await hashToken(token)
      const { data: row, error } = await supabaseAdmin
        .from('account_approvals')
        .select('*')
        .eq('decision_token_hash', tokenHash)
        .maybeSingle()

      if (error || !row) {
        return jsonResponse(
          { error: 'Approval link is invalid, expired, or has already been processed.' },
          404
        )
      }

      if (row.status !== 'pending') {
        return jsonResponse({ error: `Account was already ${row.status}.` }, 409)
      }

      const result = await applyApprovalDecision(
        supabaseAdmin,
        row as ApprovalRow,
        decision,
        ADMIN_APPROVAL_EMAIL
      )
      return jsonResponse({ ok: true, ...result })
    }

    if (action === 'resend') {
      const caller = await authenticateCaller(req, supabaseAdmin)
      if (!caller) {
        return jsonResponse({ error: 'Authentication required.' }, 401)
      }

      const { data: row, error } = await supabaseAdmin
        .from('account_approvals')
        .select('*')
        .eq('user_id', caller.id)
        .maybeSingle()

      if (error || !row) {
        return jsonResponse({ error: 'Approval record not found.' }, 404)
      }

      if (row.status !== 'pending') {
        return jsonResponse({ error: `Account is already ${row.status}.` }, 409)
      }

      if (row.last_notified_at) {
        const elapsedMs = Date.now() - new Date(row.last_notified_at).getTime()
        if (elapsedMs < 60_000) {
          const waitSec = Math.ceil((60_000 - elapsedMs) / 1000)
          return jsonResponse(
            { error: `Please wait ${waitSec}s before resending another request email.` },
            429
          )
        }
      }

      const { rawToken, tokenHash } = await createTokenPair()
      const nowIso = new Date().toISOString()

      await supabaseAdmin
        .from('account_approvals')
        .update({
          decision_token_hash: tokenHash,
          last_notified_at: nowIso
        })
        .eq('user_id', caller.id)

      const emailResult = await sendApprovalRequestEmail({
        username: row.username,
        businessName: row.business_name,
        userId: row.user_id,
        requestedAtIso: row.requested_at,
        decisionToken: rawToken
      })

      await supabaseAdmin
        .from('account_approvals')
        .update({
          email_delivery_status: emailResult.status,
          email_delivery_error: emailResult.error
        })
        .eq('user_id', caller.id)

      return jsonResponse({
        ok: true,
        emailSent: emailResult.sent,
        emailDeliveryStatus: emailResult.status,
        emailError: emailResult.error,
        adminEmail: ADMIN_APPROVAL_EMAIL
      })
    }

    if (action === 'admin_list' || action === 'admin_decide') {
      const caller = await authenticateCaller(req, supabaseAdmin)
      if (!caller) {
        return jsonResponse({ error: 'Authentication required.' }, 401)
      }

      const isAdmin = caller.app_metadata?.is_platform_admin === true
      if (!isAdmin) {
        return jsonResponse({ error: 'Platform administrator access required.' }, 403)
      }

      if (action === 'admin_list') {
        const { data: items, error } = await supabaseAdmin
          .from('account_approvals')
          .select(
            'user_id, username, business_name, status, email_delivery_status, email_delivery_error, requested_at, last_notified_at, decided_at, decided_by'
          )
          .order('requested_at', { ascending: false })
          .limit(100)

        if (error) {
          return jsonResponse({ error: error.message }, 500)
        }

        return jsonResponse({ items: items ?? [], adminEmail: ADMIN_APPROVAL_EMAIL })
      }

      const targetUserId = (body.targetUserId ?? '').trim()
      const decision = body.decision === 'approve' || body.decision === 'reject' ? body.decision : null
      if (!targetUserId || !decision) {
        return jsonResponse({ error: 'targetUserId and valid decision are required.' }, 400)
      }

      const { data: row, error } = await supabaseAdmin
        .from('account_approvals')
        .select('*')
        .eq('user_id', targetUserId)
        .maybeSingle()

      if (error || !row) {
        return jsonResponse({ error: 'Approval request not found.' }, 404)
      }

      const adminLabel =
        (typeof caller.user_metadata?.username === 'string' && caller.user_metadata.username) ||
        ADMIN_APPROVAL_EMAIL

      const result = await applyApprovalDecision(
        supabaseAdmin,
        row as ApprovalRow,
        decision,
        adminLabel
      )
      return jsonResponse({ ok: true, ...result })
    }

    return jsonResponse({ error: 'Unsupported action.' }, 400)
  } catch (err) {
    return jsonResponse({ error: (err as Error).message || 'Invalid request payload.' }, 400)
  }
})
