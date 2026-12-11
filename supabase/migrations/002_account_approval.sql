-- Admin Approval Gate for New Account Registrations
-- Requires explicit approval from kamohamedshahil@gmail.com before workspace/RLS access is enabled.

create table if not exists public.account_approvals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  business_name text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decision_token_hash text,
  email_delivery_status text not null default 'not_configured',
  email_delivery_error text,
  requested_at timestamptz not null default now(),
  last_notified_at timestamptz,
  decided_at timestamptz,
  decided_by text
);

create index if not exists idx_account_approvals_token
  on public.account_approvals(decision_token_hash)
  where decision_token_hash is not null;

create index if not exists idx_account_approvals_status
  on public.account_approvals(status, requested_at desc);

-- Preserve existing active accounts created prior to this approval gate
insert into public.account_approvals (
  user_id,
  username,
  business_name,
  status,
  email_delivery_status,
  requested_at,
  decided_at,
  decided_by
)
select
  u.id,
  coalesce(nullif(u.raw_user_meta_data->>'username', ''), split_part(coalesce(u.email, u.id::text), '@', 1)),
  coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), 'Existing Workspace'),
  'approved',
  'legacy_approved',
  u.created_at,
  now(),
  'system_migration'
from auth.users u
on conflict (user_id) do nothing;

revoke all on public.account_approvals from public, anon, authenticated;
grant select on public.account_approvals to authenticated;
grant select, insert, update, delete on public.account_approvals to service_role;

alter table public.account_approvals enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'account_approvals'
      and policyname = 'account_approvals_select_own'
  ) then
    create policy "account_approvals_select_own" on public.account_approvals
      for select to authenticated
      using (user_id = (select auth.uid()));
  end if;
end
$$;

-- Tighten tenant helpers so pending/rejected users have zero RLS data access
create or replace function private.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.business_members bm
    join public.account_approvals aa on aa.user_id = bm.user_id
    where bm.business_id = target_business_id
      and bm.user_id = (select auth.uid())
      and bm.is_active = true
      and aa.status = 'approved'
  );
$$;

create or replace function private.has_business_role(target_business_id uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.business_members bm
    join public.account_approvals aa on aa.user_id = bm.user_id
    where bm.business_id = target_business_id
      and bm.user_id = (select auth.uid())
      and bm.is_active = true
      and bm.role = any(allowed_roles)
      and aa.status = 'approved'
  );
$$;

create or replace function public.register_workspace(
  p_business_name text,
  p_industry text default null,
  p_timezone text default 'UTC'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_business_id uuid;
  v_slug text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
    from public.account_approvals
    where user_id = v_uid
      and status = 'approved'
  ) then
    raise exception 'Account approval from kamohamedshahil@gmail.com is required before creating workspaces';
  end if;

  v_slug := regexp_replace(lower(trim(p_business_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from v_slug);
  if v_slug = '' then
    v_slug := 'business';
  end if;
  v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 5);

  insert into public.businesses (name, slug, industry, timezone)
  values (trim(p_business_name), v_slug, nullif(trim(coalesce(p_industry, '')), ''), coalesce(nullif(trim(p_timezone), ''), 'UTC'))
  returning id into v_business_id;

  insert into public.business_members (business_id, user_id, role, is_active)
  values (v_business_id, v_uid, 'Owner', true);

  insert into public.playlists (business_id, name, description)
  values (v_business_id, 'Main Ad Wall', 'Default continuous loop playlist');

  insert into public.audit_logs (business_id, actor_user_id, action, entity_type, summary)
  values (v_business_id, v_uid, 'BusinessCreated', 'Business', 'Registered business ''' || trim(p_business_name) || '''');

  return v_business_id;
end;
$$;
