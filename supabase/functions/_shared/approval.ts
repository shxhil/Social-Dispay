import { createClient } from 'npm:@supabase/supabase-js@2'

export const ADMIN_APPROVAL_EMAIL =
  Deno.env.get('ADMIN_APPROVAL_EMAIL')?.trim() || 'kamohamedshahil@gmail.com'

const DEFAULT_PUBLIC_SITE_URL = 'https://social-dispay.vercel.app'
const ALLOWED_PUBLIC_ORIGINS = new Set([
  'https://social-dispay.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173'
])

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

export function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json'
    }
  })
}

export function resolveServiceKey(): string {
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

export function createAdminClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = resolveServiceKey()
  if (!supabaseUrl || !serviceKey) {
    return null
  }
  return createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  })
}

export function resolvePublicSiteUrl(): string {
  const configured = Deno.env.get('PUBLIC_SITE_URL')?.trim().replace(/\/+$/, '')
  if (configured && ALLOWED_PUBLIC_ORIGINS.has(configured)) {
    return configured
  }
  return DEFAULT_PUBLIC_SITE_URL
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function hashToken(rawToken: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawToken))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function createTokenPair(): Promise<{ rawToken: string; tokenHash: string }> {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  const rawToken = toBase64Url(bytes)
  const tokenHash = await hashToken(rawToken)
  return { rawToken, tokenHash }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export interface EmailSendResult {
  sent: boolean
  status: 'sent' | 'failed' | 'not_configured'
  error: string | null
}

export async function sendApprovalRequestEmail(params: {
  username: string
  businessName: string
  userId: string
  requestedAtIso: string
  decisionToken: string
}): Promise<EmailSendResult> {
  const resendApiKey = Deno.env.get('RESEND_API_KEY')?.trim()
  if (!resendApiKey) {
    return {
      sent: false,
      status: 'not_configured',
      error: 'RESEND_API_KEY secret is not configured in Supabase Edge Function secrets yet.'
    }
  }

  const baseUrl = resolvePublicSiteUrl()
  const encodedToken = encodeURIComponent(params.decisionToken)
  const approveUrl = `${baseUrl}/approval-action?token=${encodedToken}&decision=approve`
  const rejectUrl = `${baseUrl}/approval-action?token=${encodedToken}&decision=reject`
  const fromEmail =
    Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'Social Display <onboarding@resend.dev>'

  const safeUsername = escapeHtml(params.username)
  const safeBusiness = escapeHtml(params.businessName)
  const safeTime = escapeHtml(params.requestedAtIso)

  const html = `
    <div style="background:#0a0414;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#faf6ff;">
      <div style="max-width:520px;margin:0 auto;background:#140926;border:1px solid rgba(223,177,82,0.35);border-radius:20px;padding:28px;">
        <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#dfb152;font-weight:700;">
          Social Display &bull; Account Approval Required
        </div>
        <h1 style="margin:10px 0 8px;font-size:22px;color:#faf6ff;">
          New signup request from @${safeUsername}
        </h1>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#dcd0ec;">
          A new account has been registered and is locked until you approve it.
        </p>
        <div style="background:#0a0414;border:1px solid #391c5e;border-radius:12px;padding:16px;margin-bottom:24px;font-size:13px;color:#dcd0ec;">
          <div><strong style="color:#dfb152;">Username:</strong> @${safeUsername}</div>
          <div style="margin-top:6px;"><strong style="color:#dfb152;">Workspace:</strong> ${safeBusiness}</div>
          <div style="margin-top:6px;"><strong style="color:#dfb152;">Requested (UTC):</strong> ${safeTime}</div>
        </div>
        <div style="margin-bottom:14px;">
          <a href="${approveUrl}" style="display:inline-block;background:linear-gradient(135deg,#f3d68a 0%,#dfb152 50%,#b97f24 100%);color:#150724;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:12px;margin-right:10px;">
            Review &amp; Approve
          </a>
          <a href="${rejectUrl}" style="display:inline-block;background:#24113d;border:1px solid rgba(244,63,94,0.45);color:#fda4af;text-decoration:none;font-weight:600;font-size:14px;padding:12px 18px;border-radius:12px;">
            Reject
          </a>
        </div>
        <p style="margin:18px 0 0;font-size:12px;color:#b8a5d1;">
          For security against automated email scanners, clicking a button opens the confirmation screen on Social Display before applying changes.
        </p>
      </div>
    </div>
  `.trim()

  const text = [
    `Social Display — Account Approval Request`,
    `Username: @${params.username}`,
    `Workspace: ${params.businessName}`,
    `Requested (UTC): ${params.requestedAtIso}`,
    ``,
    `Approve: ${approveUrl}`,
    `Reject: ${rejectUrl}`
  ].join('\n')

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendApiKey}`
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [ADMIN_APPROVAL_EMAIL],
        subject: `Social Display Approval Request: @${params.username}`,
        html,
        text
      })
    })

    if (!res.ok) {
      const errBody = await res.text()
      return {
        sent: false,
        status: 'failed',
        error: `Email provider error (${res.status}): ${errBody.slice(0, 220)}`
      }
    }

    return {
      sent: true,
      status: 'sent',
      error: null
    }
  } catch (err) {
    return {
      sent: false,
      status: 'failed',
      error: (err as Error).message || 'Failed to reach email delivery service.'
    }
  }
}
