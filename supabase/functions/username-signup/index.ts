import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

const USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{2,31}$/

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json'
    }
  })
}

function resolveServiceKey(): string {
  const secretKeysRaw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (secretKeysRaw) {
    try {
      const parsed = JSON.parse(secretKeysRaw) as Record<string, string>
      if (parsed.default) return parsed.default
      const first = Object.values(parsed)[0]
      if (first) return first
    } catch {
      // Fall back to legacy SUPABASE_SERVICE_ROLE_KEY
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

function buildSlug(name: string): string {
  const base = name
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

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceKey = resolveServiceKey()
    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: 'Server authentication environment is not configured.' }, 500)
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    })

    const internalEmail = `u.${normalizedUsername}@users.socialdisplay.app`

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: internalEmail,
      password,
      email_confirm: true,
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
          timezone: 'UTC'
        })
        .select('id')
        .single()

      if (bizErr || !business) throw new Error(bizErr?.message ?? 'Workspace creation failed')

      const { error: memberErr } = await supabaseAdmin.from('business_members').insert({
        business_id: business.id,
        user_id: userId,
        role: 'Owner',
        is_active: true
      })
      if (memberErr) throw new Error(memberErr.message)

      const { error: playlistErr } = await supabaseAdmin.from('playlists').insert({
        business_id: business.id,
        name: 'Main Ad Wall',
        description: 'Default continuous loop playlist'
      })
      if (playlistErr) throw new Error(playlistErr.message)

      await supabaseAdmin.from('audit_logs').insert({
        business_id: business.id,
        actor_user_id: userId,
        action: 'BusinessCreated',
        entity_type: 'Business',
        summary: `Registered account '${normalizedUsername}'`
      })

      return jsonResponse({ ok: true, username: normalizedUsername, email: internalEmail }, 201)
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
