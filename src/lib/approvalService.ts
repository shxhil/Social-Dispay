import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from './supabase'
import type { AccountApprovalInfo, AccountApprovalStatus } from '../types/api'

export const ADMIN_APPROVAL_EMAIL = 'kamohamedshahil@gmail.com'

interface ApprovalRowDb {
  user_id: string
  username: string
  business_name: string
  status: AccountApprovalStatus
  email_delivery_status: string
  email_delivery_error?: string | null
  requested_at: string
  last_notified_at?: string | null
  decided_at?: string | null
  decided_by?: string | null
}

function mapApprovalRow(row: ApprovalRowDb): AccountApprovalInfo {
  return {
    userId: row.user_id,
    username: row.username,
    businessName: row.business_name,
    status: row.status,
    emailDeliveryStatus: row.email_delivery_status,
    emailDeliveryError: row.email_delivery_error ?? null,
    requestedAt: row.requested_at,
    lastNotifiedAt: row.last_notified_at ?? null,
    decidedAt: row.decided_at ?? null,
    decidedBy: row.decided_by ?? null
  }
}

async function callApprovalEndpoint<T>(
  body: Record<string, unknown>,
  accessToken?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`
  }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/account-approval`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  })

  const payload = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) {
    throw new Error(payload.error || 'Approval service request failed.')
  }
  return payload
}

export async function fetchOwnApprovalRecord(userId: string): Promise<AccountApprovalInfo | null> {
  const { data, error } = await supabase
    .from('account_approvals')
    .select(
      'user_id, username, business_name, status, email_delivery_status, email_delivery_error, requested_at, last_notified_at, decided_at, decided_by'
    )
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) return null
  return mapApprovalRow(data as ApprovalRowDb)
}

export interface InspectedApprovalToken {
  username: string
  businessName: string
  status: AccountApprovalStatus
  requestedAt: string
  decidedAt?: string | null
  decidedBy?: string | null
  adminEmail: string
}

export async function inspectApprovalToken(token: string): Promise<InspectedApprovalToken> {
  return await callApprovalEndpoint<InspectedApprovalToken>({
    action: 'inspect',
    token
  })
}

export interface DecidedApprovalResult {
  ok: boolean
  userId: string
  username: string
  businessName: string
  status: AccountApprovalStatus
  decidedAt: string
}

export async function decideApprovalToken(
  token: string,
  decision: 'approve' | 'reject'
): Promise<DecidedApprovalResult> {
  return await callApprovalEndpoint<DecidedApprovalResult>({
    action: 'decide',
    token,
    decision
  })
}

export interface ResendApprovalResult {
  ok: boolean
  emailSent: boolean
  emailDeliveryStatus: string
  emailError?: string | null
  adminEmail: string
}

export async function resendApprovalNotification(): Promise<ResendApprovalResult> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) {
    throw new Error('Please sign in first to resend an approval request.')
  }
  return await callApprovalEndpoint<ResendApprovalResult>({ action: 'resend' }, token)
}

export async function fetchAdminApprovals(): Promise<{
  items: AccountApprovalInfo[]
  adminEmail: string
}> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) {
    throw new Error('Authentication required.')
  }
  const res = await callApprovalEndpoint<{ items: ApprovalRowDb[]; adminEmail: string }>(
    { action: 'admin_list' },
    token
  )
  return {
    items: (res.items ?? []).map(mapApprovalRow),
    adminEmail: res.adminEmail
  }
}

export async function decideAccountAsAdmin(
  targetUserId: string,
  decision: 'approve' | 'reject'
): Promise<DecidedApprovalResult> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) {
    throw new Error('Authentication required.')
  }
  return await callApprovalEndpoint<DecidedApprovalResult>(
    { action: 'admin_decide', targetUserId, decision },
    token
  )
}
