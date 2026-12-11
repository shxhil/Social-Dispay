-- Social Display: Complete Supabase Schema, Storage Bucket, RLS & RPC Functions
-- Applied and verified on the live project, or paste once into Supabase Dashboard -> SQL Editor.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- 1. Core Tables
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  industry text,
  logo_path text,
  primary_color text not null default '#6366F1',
  timezone text not null default 'UTC',
  default_duration_seconds int not null default 10,
  default_transition text not null default 'Fade',
  default_audio_mode text not null default 'UnmutedAfterActivation',
  default_volume_percent int not null default 80,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'Owner',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, user_id)
);

create table if not exists public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  platform text not null default 'Instagram',
  external_account_id text not null,
  username text not null,
  account_type text not null default 'BUSINESS',
  status text not null default 'Connected',
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.media_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  created_by_user_id uuid references auth.users(id) on delete set null,
  title text not null,
  caption text,
  media_type text not null check (media_type in ('Image', 'Video', 'Embed')),
  source_type text not null check (source_type in ('UploadedFile', 'InstagramGraphMedia', 'InstagramOEmbedUrl')),
  storage_path text,
  external_url text,
  permalink text,
  thumbnail_url text,
  mime_type text,
  file_size_bytes bigint,
  duration_seconds int not null default 10,
  has_audio boolean not null default false,
  is_active boolean not null default true,
  sync_status text not null default 'Ready',
  sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  description text,
  transition_effect text not null default 'Fade',
  default_item_duration_seconds int not null default 10,
  loop_enabled boolean not null default true,
  is_active boolean not null default true,
  daily_start_time text,
  daily_end_time text,
  days_of_week_mask int not null default 127,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.playlist_items (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  media_item_id uuid not null references public.media_items(id) on delete cascade,
  sort_order int not null default 0,
  duration_override_seconds int,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.display_devices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  location text,
  device_code text not null unique,
  pairing_code_hash text,
  pairing_expires_at timestamptz,
  device_secret_hash text,
  orientation text not null default 'Landscape',
  audio_mode text not null default 'UnmutedAfterActivation',
  volume_percent int not null default 80,
  status text not null default 'PendingPairing',
  active_playlist_id uuid references public.playlists(id) on delete set null,
  last_heartbeat_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.playback_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  display_device_id uuid not null references public.display_devices(id) on delete cascade,
  playlist_id uuid references public.playlists(id) on delete set null,
  started_at timestamptz not null default now(),
  items_played_count int not null default 0,
  error_count int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  summary text not null,
  created_at timestamptz not null default now()
);

-- Foreign-key & RLS query indexes
create index if not exists idx_business_members_user on public.business_members(user_id);
create index if not exists idx_social_accounts_business on public.social_accounts(business_id, created_at desc);
create index if not exists idx_media_items_business on public.media_items(business_id, created_at desc);
create index if not exists idx_media_items_created_by on public.media_items(created_by_user_id);
create index if not exists idx_playlists_business on public.playlists(business_id, updated_at desc);
create index if not exists idx_playlist_items_order on public.playlist_items(playlist_id, sort_order);
create index if not exists idx_playlist_items_media on public.playlist_items(media_item_id);
create index if not exists idx_display_devices_business on public.display_devices(business_id);
create index if not exists idx_display_devices_playlist on public.display_devices(active_playlist_id);
create index if not exists idx_playback_sessions_business on public.playback_sessions(business_id, started_at desc);
create index if not exists idx_playback_sessions_device on public.playback_sessions(display_device_id, started_at desc);
create index if not exists idx_playback_sessions_playlist on public.playback_sessions(playlist_id);
create index if not exists idx_audit_logs_business on public.audit_logs(business_id, created_at desc);
create index if not exists idx_audit_logs_actor on public.audit_logs(actor_user_id);

-- 2. Explicit Data API Privileges (Least-Privilege Grants)
grant usage on schema public to anon, authenticated, service_role;

grant select, update on public.businesses to authenticated;
grant select on public.business_members to authenticated;
grant select, insert, update, delete on public.social_accounts to authenticated;
grant select, insert, update, delete on public.media_items to authenticated;
grant select, insert, update, delete on public.playlists to authenticated;
grant select, insert, update, delete on public.playlist_items to authenticated;
grant select, insert, update, delete on public.display_devices to authenticated;
grant select on public.playback_sessions to authenticated;
grant select, insert on public.audit_logs to authenticated;

grant select, insert, update, delete on all tables in schema public to service_role;

-- 3. Helper Functions for Hashing & Private RLS Evaluation
create or replace function private.sha256_hex(input text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select encode(sha256(convert_to(coalesce(input, ''), 'UTF8')), 'hex');
$$;

create or replace function private.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.business_members
    where business_id = target_business_id
      and user_id = (select auth.uid())
      and is_active = true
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
    from public.business_members
    where business_id = target_business_id
      and user_id = (select auth.uid())
      and is_active = true
      and role = any(allowed_roles)
  );
$$;

revoke all on function private.sha256_hex(text) from public, anon, authenticated;
revoke all on function private.is_business_member(uuid) from public, anon;
revoke all on function private.has_business_role(uuid, text[]) from public, anon;
grant execute on function private.is_business_member(uuid) to authenticated;
grant execute on function private.has_business_role(uuid, text[]) to authenticated;

-- 4. Enable RLS & Per-Action Policies (initPlan cached + TO authenticated)
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.social_accounts enable row level security;
alter table public.media_items enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_items enable row level security;
alter table public.display_devices enable row level security;
alter table public.playback_sessions enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "businesses_select" on public.businesses;
create policy "businesses_select" on public.businesses for select to authenticated
  using ((select private.is_business_member(id)));

drop policy if exists "businesses_update" on public.businesses;
create policy "businesses_update" on public.businesses for update to authenticated
  using ((select private.has_business_role(id, array['Owner', 'Admin'])))
  with check ((select private.has_business_role(id, array['Owner', 'Admin'])));

drop policy if exists "members_select" on public.business_members;
create policy "members_select" on public.business_members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_business_member(business_id)));

drop policy if exists "social_select" on public.social_accounts;
create policy "social_select" on public.social_accounts for select to authenticated
  using ((select private.is_business_member(business_id)));

drop policy if exists "social_insert" on public.social_accounts;
create policy "social_insert" on public.social_accounts for insert to authenticated
  with check ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "social_update" on public.social_accounts;
create policy "social_update" on public.social_accounts for update to authenticated
  using ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])))
  with check ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "social_delete" on public.social_accounts;
create policy "social_delete" on public.social_accounts for delete to authenticated
  using ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "media_select" on public.media_items;
create policy "media_select" on public.media_items for select to authenticated
  using ((select private.is_business_member(business_id)));

drop policy if exists "media_insert" on public.media_items;
create policy "media_insert" on public.media_items for insert to authenticated
  with check ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "media_update" on public.media_items;
create policy "media_update" on public.media_items for update to authenticated
  using ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])))
  with check ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "media_delete" on public.media_items;
create policy "media_delete" on public.media_items for delete to authenticated
  using ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "playlists_select" on public.playlists;
create policy "playlists_select" on public.playlists for select to authenticated
  using ((select private.is_business_member(business_id)));

drop policy if exists "playlists_insert" on public.playlists;
create policy "playlists_insert" on public.playlists for insert to authenticated
  with check ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "playlists_update" on public.playlists;
create policy "playlists_update" on public.playlists for update to authenticated
  using ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])))
  with check ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "playlists_delete" on public.playlists;
create policy "playlists_delete" on public.playlists for delete to authenticated
  using ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "playlist_items_select" on public.playlist_items;
create policy "playlist_items_select" on public.playlist_items for select to authenticated
  using (exists (
    select 1 from public.playlists p
    where p.id = playlist_id and (select private.is_business_member(p.business_id))
  ));

drop policy if exists "playlist_items_insert" on public.playlist_items;
create policy "playlist_items_insert" on public.playlist_items for insert to authenticated
  with check (exists (
    select 1 from public.playlists p
    where p.id = playlist_id and (select private.has_business_role(p.business_id, array['Owner', 'Admin', 'Editor']))
  ));

drop policy if exists "playlist_items_update" on public.playlist_items;
create policy "playlist_items_update" on public.playlist_items for update to authenticated
  using (exists (
    select 1 from public.playlists p
    where p.id = playlist_id and (select private.has_business_role(p.business_id, array['Owner', 'Admin', 'Editor']))
  ))
  with check (exists (
    select 1 from public.playlists p
    where p.id = playlist_id and (select private.has_business_role(p.business_id, array['Owner', 'Admin', 'Editor']))
  ));

drop policy if exists "playlist_items_delete" on public.playlist_items;
create policy "playlist_items_delete" on public.playlist_items for delete to authenticated
  using (exists (
    select 1 from public.playlists p
    where p.id = playlist_id and (select private.has_business_role(p.business_id, array['Owner', 'Admin', 'Editor']))
  ));

drop policy if exists "displays_select" on public.display_devices;
create policy "displays_select" on public.display_devices for select to authenticated
  using ((select private.is_business_member(business_id)));

drop policy if exists "displays_insert" on public.display_devices;
create policy "displays_insert" on public.display_devices for insert to authenticated
  with check ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "displays_update" on public.display_devices;
create policy "displays_update" on public.display_devices for update to authenticated
  using ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])))
  with check ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "displays_delete" on public.display_devices;
create policy "displays_delete" on public.display_devices for delete to authenticated
  using ((select private.has_business_role(business_id, array['Owner', 'Admin', 'Editor'])));

drop policy if exists "sessions_select" on public.playback_sessions;
create policy "sessions_select" on public.playback_sessions for select to authenticated
  using ((select private.is_business_member(business_id)));

drop policy if exists "audit_select" on public.audit_logs;
create policy "audit_select" on public.audit_logs for select to authenticated
  using ((select private.is_business_member(business_id)));

drop policy if exists "audit_insert" on public.audit_logs;
create policy "audit_insert" on public.audit_logs for insert to authenticated
  with check ((select private.is_business_member(business_id)));

-- 5. Storage Bucket & Policies (SELECT, INSERT, UPDATE for upsert, DELETE)
insert into storage.buckets (id, name, public)
values ('social-display-media', 'social-display-media', true)
on conflict (id) do update set public = true;

drop policy if exists "sd_storage_public_read" on storage.objects;
create policy "sd_storage_public_read" on storage.objects for select
  using (bucket_id = 'social-display-media');

drop policy if exists "sd_storage_member_insert" on storage.objects;
create policy "sd_storage_member_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'social-display-media'
    and case
      when (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        then (select private.has_business_role(((storage.foldername(name))[1])::uuid, array['Owner', 'Admin', 'Editor']))
      else false
    end
  );

drop policy if exists "sd_storage_member_update" on storage.objects;
create policy "sd_storage_member_update" on storage.objects for update to authenticated
  using (
    bucket_id = 'social-display-media'
    and case
      when (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        then (select private.has_business_role(((storage.foldername(name))[1])::uuid, array['Owner', 'Admin', 'Editor']))
      else false
    end
  )
  with check (
    bucket_id = 'social-display-media'
    and case
      when (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        then (select private.has_business_role(((storage.foldername(name))[1])::uuid, array['Owner', 'Admin', 'Editor']))
      else false
    end
  );

drop policy if exists "sd_storage_member_delete" on storage.objects;
create policy "sd_storage_member_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'social-display-media'
    and case
      when (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        then (select private.has_business_role(((storage.foldername(name))[1])::uuid, array['Owner', 'Admin', 'Editor']))
      else false
    end
  );

-- 6. Enable Realtime Postgres Changes for Display Status
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'display_devices'
  ) then
    alter publication supabase_realtime add table public.display_devices;
  end if;
end
$$;

-- 7. RPC Functions (Workspace Bootstrap & Secure Screen Pairing / Playback)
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

create or replace function public.generate_display_pairing_code(p_display_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_device public.display_devices%rowtype;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_i int;
  v_expires timestamptz := now() + interval '15 minutes';
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into v_device from public.display_devices where id = p_display_id;
  if not found then
    raise exception 'Display device not found';
  end if;

  if not private.has_business_role(v_device.business_id, array['Owner', 'Admin', 'Editor']) then
    raise exception 'Permission denied';
  end if;

  for v_i in 1..8 loop
    v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
  end loop;

  update public.display_devices
  set pairing_code_hash = private.sha256_hex(v_code),
      pairing_expires_at = v_expires,
      device_secret_hash = null,
      status = 'PendingPairing',
      updated_at = now()
  where id = p_display_id;

  insert into public.audit_logs (business_id, actor_user_id, action, entity_type, summary)
  values (v_device.business_id, auth.uid(), 'DisplayPairingReset', 'DisplayDevice', 'Generated pairing code for ''' || v_device.name || '''');

  return jsonb_build_object(
    'deviceCode', v_device.device_code,
    'oneTimePairingCode', v_code,
    'pairingExpiresAtUtc', v_expires
  );
end;
$$;

create or replace function public.pair_display_device(p_device_code text, p_pairing_code text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_device public.display_devices%rowtype;
  v_secret text;
begin
  select * into v_device
  from public.display_devices
  where device_code = upper(trim(p_device_code))
    and pairing_code_hash = private.sha256_hex(upper(trim(p_pairing_code)))
    and pairing_expires_at > now();

  if not found then
    raise exception 'Invalid or expired device pairing code';
  end if;

  v_secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  update public.display_devices
  set device_secret_hash = private.sha256_hex(v_secret),
      pairing_code_hash = null,
      pairing_expires_at = null,
      status = 'Online',
      last_heartbeat_at = now(),
      updated_at = now()
  where id = v_device.id;

  insert into public.playback_sessions (business_id, display_device_id, playlist_id)
  values (v_device.business_id, v_device.id, v_device.active_playlist_id);

  insert into public.audit_logs (business_id, action, entity_type, summary)
  values (v_device.business_id, 'DisplayPaired', 'DisplayDevice', 'Display ''' || v_device.name || ''' paired in browser');

  return jsonb_build_object(
    'displayDeviceId', v_device.id,
    'businessId', v_device.business_id,
    'deviceCode', v_device.device_code,
    'deviceName', v_device.name,
    'deviceToken', v_secret
  );
end;
$$;

create or replace function public.get_display_manifest(p_device_code text, p_device_secret text default '')
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_device public.display_devices%rowtype;
  v_business public.businesses%rowtype;
  v_playlist public.playlists%rowtype;
  v_items jsonb := '[]'::jsonb;
  v_authorized boolean := false;
begin
  select * into v_device
  from public.display_devices
  where device_code = upper(trim(p_device_code));

  if not found then
    raise exception 'Display not found';
  end if;

  if coalesce(p_device_secret, '') <> '' and v_device.device_secret_hash = private.sha256_hex(p_device_secret) then
    v_authorized := true;
  elsif auth.uid() is not null and private.is_business_member(v_device.business_id) then
    v_authorized := true;
  end if;

  if not v_authorized then
    raise exception 'Display unauthorized or unpaired';
  end if;

  select * into v_business from public.businesses where id = v_device.business_id;

  if v_device.active_playlist_id is not null then
    select * into v_playlist
    from public.playlists
    where id = v_device.active_playlist_id and is_active = true;
  end if;

  if v_playlist.id is not null then
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'playlistItemId', pi.id,
        'mediaItemId', mi.id,
        'title', mi.title,
        'mediaType', mi.media_type,
        'sourceType', mi.source_type,
        'storagePath', mi.storage_path,
        'externalUrl', mi.external_url,
        'permalink', mi.permalink,
        'thumbnailUrl', mi.thumbnail_url,
        'durationSeconds', coalesce(pi.duration_override_seconds, mi.duration_seconds),
        'hasAudio', mi.has_audio
      ) order by pi.sort_order asc, pi.created_at asc
    ), '[]'::jsonb)
    into v_items
    from public.playlist_items pi
    join public.media_items mi on mi.id = pi.media_item_id
    where pi.playlist_id = v_playlist.id
      and pi.is_enabled = true
      and mi.is_active = true
      and mi.sync_status <> 'Unavailable';
  end if;

  return jsonb_build_object(
    'displayDeviceId', v_device.id,
    'deviceCode', v_device.device_code,
    'displayName', v_device.name,
    'businessId', v_business.id,
    'businessName', v_business.name,
    'businessLogoPath', v_business.logo_path,
    'primaryColor', v_business.primary_color,
    'orientation', v_device.orientation,
    'audioMode', v_device.audio_mode,
    'volumePercent', v_device.volume_percent,
    'activePlaylistId', v_playlist.id,
    'activePlaylistName', v_playlist.name,
    'transitionEffect', coalesce(v_playlist.transition_effect, v_business.default_transition),
    'loopEnabled', coalesce(v_playlist.loop_enabled, true),
    'generatedAtUtc', now(),
    'items', v_items
  );
end;
$$;

create or replace function public.record_display_telemetry(
  p_device_code text,
  p_device_secret text,
  p_playlist_id uuid default null,
  p_items_delta int default 0,
  p_errors_delta int default 0
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_device public.display_devices%rowtype;
  v_session_id uuid;
begin
  select * into v_device
  from public.display_devices
  where device_code = upper(trim(p_device_code))
    and device_secret_hash = private.sha256_hex(p_device_secret);

  if not found then
    raise exception 'Display unauthorized';
  end if;

  update public.display_devices
  set status = 'Online',
      last_heartbeat_at = now(),
      updated_at = now()
  where id = v_device.id;

  select id into v_session_id
  from public.playback_sessions
  where display_device_id = v_device.id
    and started_at > now() - interval '12 hours'
  order by started_at desc
  limit 1;

  if v_session_id is null then
    insert into public.playback_sessions (business_id, display_device_id, playlist_id, items_played_count, error_count)
    values (v_device.business_id, v_device.id, p_playlist_id, greatest(0, p_items_delta), greatest(0, p_errors_delta));
  else
    update public.playback_sessions
    set playlist_id = coalesce(p_playlist_id, playlist_id),
        items_played_count = items_played_count + greatest(0, p_items_delta),
        error_count = error_count + greatest(0, p_errors_delta)
    where id = v_session_id;
  end if;
end;
$$;

revoke all on function public.register_workspace(text, text, text) from public, anon;
revoke all on function public.generate_display_pairing_code(uuid) from public, anon;
revoke all on function public.pair_display_device(text, text) from public;
revoke all on function public.get_display_manifest(text, text) from public;
revoke all on function public.record_display_telemetry(text, text, uuid, int, int) from public;

grant execute on function public.register_workspace(text, text, text) to authenticated;
grant execute on function public.generate_display_pairing_code(uuid) to authenticated;
grant execute on function public.pair_display_device(text, text) to anon, authenticated;
grant execute on function public.get_display_manifest(text, text) to anon, authenticated;
grant execute on function public.record_display_telemetry(text, text, uuid, int, int) to anon, authenticated;
