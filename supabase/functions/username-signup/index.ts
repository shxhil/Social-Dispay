import {
  ADMIN_APPROVAL_EMAIL,
  CORS_HEADERS,
  createAdminClient,
  createTokenPair,
  jsonResponse,
  sendApprovalRequestEmail
} from '../_shared/approval.ts'

const USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{2,31}$/

function buildSlug(name: string): string {
  const base =
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'business'
  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 5)
  return `${base}-${suffix}`
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  try {
    const body = (await req.json()) as { username?: string; password?: string }
    const rawUsername = (body.username ?? '').trim()
    const normalizedUsername = rawUsername.toLowerCase()
    const password = body.password ?? ''

    if (!USERNAME_REGEX.test(normalizedUsername)) {
      return jsonResponse(
        {
          error:
            'Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.'
        },
        400
      )
    }

    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return jsonResponse({ error: 'Password must be between 6 and 128 characters.' }, 400)
    }

    const supabaseAdmin = createAdminClient()
    if (!supabaseAdmin) {
      return jsonResponse({ error: 'Server authentication environment is not configured.' }, 500)
    }

    const internalEmail = `u.${normalizedUsername}@users.socialdisplay.app`

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: internalEmail,
      password,
      email_confirm: true,
      app_metadata: {
        approval_status: 'pending'
      },
      user_metadata: {
        username: normalizedUsername,
        full_name: rawUsername,
        pending_business_name: rawUsername
      }
    })

    if (createError || !created.user) {
      const msg = (createError?.message ?? 'Could not create account').toLowerCase()
      if (msg.includes('already') || msg.includes('exists') || createError?.status === 422) {
        return jsonResponse(
          { error: 'That username is already taken. Sign in or choose another username.' },
          409
        )
      }
      return jsonResponse({ error: createError?.message ?? 'Account creation failed.' }, 400)
    }

    const userId = created.user.id

    try {
      const { data: business, error: bizErr } = await supabaseAdmin
        .from('businesses')
        .insert({
          name: rawUsername,
          slug: buildSlug(rawUsername),
          primary_color: '#823FD1',
          timezone: 'UTC'
        })
        .select('id')
        .single()

      if (bizErr || !business) throw new Error(bizErr?.message ?? 'Workspace creation failed')

      const { error: memberErr } = await supabaseAdmin.from('business_members').insert({
        business_id: business.id,
        user_id: userId,
        role: 'Owner',
        is_active: false
      })
      if (memberErr) throw new Error(memberErr.message)

      const { error: playlistErr } = await supabaseAdmin.from('playlists').insert({
        business_id: business.id,
        name: 'Main Ad Wall',
        description: 'Default continuous loop playlist'
      })
      if (playlistErr) throw new Error(playlistErr.message)

      const { rawToken, tokenHash } = await createTokenPair()
      const requestedAtIso = new Date().toISOString()

      const { error: approvalErr } = await supabaseAdmin.from('account_approvals').insert({
        user_id: userId,
        username: normalizedUsername,
        business_name: rawUsername,
        status: 'pending',
        decision_token_hash: tokenHash,
        email_delivery_status: 'pending_dispatch',
        requested_at: requestedAtIso,
        last_notified_at: requestedAtIso
      })
      if (approvalErr) throw new Error(approvalErr.message)

      const emailResult = await sendApprovalRequestEmail({
        username: normalizedUsername,
        businessName: rawUsername,
        userId,
        requestedAtIso,
        decisionToken: rawToken
      })

      await supabaseAdmin
        .from('account_approvals')
        .update({
          email_delivery_status: emailResult.status,
          email_delivery_error: emailResult.error
        })
        .eq('user_id', userId)

      await supabaseAdmin.from('audit_logs').insert({
        business_id: business.id,
        actor_user_id: userId,
        action: 'ApprovalRequested',
        entity_type: 'Account',
        summary: `Registered '@${normalizedUsername}' awaiting approval from ${ADMIN_APPROVAL_EMAIL}`
      })

      return jsonResponse(
        {
          ok: true,
          username: normalizedUsername,
          approvalStatus: 'pending',
          emailSent: emailResult.sent,
          emailDeliveryStatus: emailResult.status,
          adminEmail: ADMIN_APPROVAL_EMAIL
        },
        201
      )
    } catch (workspaceErr) {
      await supabaseAdmin.auth.admin.deleteUser(userId)
      return jsonResponse(
        { error: (workspaceErr as Error).message || 'Workspace provisioning failed.' },
        500
      )
    }
  } catch {
    return jsonResponse({ error: 'Invalid request payload.' }, 400)
  }
})
