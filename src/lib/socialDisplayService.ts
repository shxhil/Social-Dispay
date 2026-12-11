import { broadcastDisplayEvent } from './realtime'
import { getPublicStorageUrl, STORAGE_BUCKET, supabase } from './supabase'
import {
  generateDeviceCode,
  inspectInstagramUrl,
  MAX_FREE_STORAGE_MB,
  validateMagicBytes,
  validateUploadMetadata
} from './validation'
import type {
  AudioMode,
  BusinessSettings,
  DashboardOverview,
  DisplayDevice,
  DisplayOrientation,
  DisplayStatus,
  MediaItem,
  MediaType,
  PairDisplayResponse,
  PlaybackManifest,
  PlaylistDetail,
  PlaylistSummary,
  RegisterDisplayResponse,
  SocialAccount,
  TransitionEffect
} from '../types/api'

const STALE_HEARTBEAT_MS = 2 * 60 * 1000

async function logAudit(
  businessId: string,
  userId: string | null,
  action: string,
  entityType: string,
  summary: string
) {
  await supabase.from('audit_logs').insert({
    business_id: businessId,
    actor_user_id: userId,
    action,
    entity_type: entityType,
    summary
  })
}

export async function fetchOverview(businessId: string): Promise<DashboardOverview> {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

  const [displaysRes, mediaRes, playlistsRes, socialRes, sessionsRes, auditRes] = await Promise.all([
    supabase.from('display_devices').select('status, last_heartbeat_at').eq('business_id', businessId),
    supabase.from('media_items').select('file_size_bytes').eq('business_id', businessId),
    supabase.from('playlists').select('is_active').eq('business_id', businessId),
    supabase.from('social_accounts').select('status').eq('business_id', businessId),
    supabase
      .from('playback_sessions')
      .select('items_played_count')
      .eq('business_id', businessId)
      .gte('started_at', sevenDaysAgo),
    supabase
      .from('audit_logs')
      .select('id, action, entity_type, summary, created_at')
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .limit(10)
  ])

  const displays = displaysRes.data ?? []
  const now = Date.now()
  const online = displays.filter(
    (d) => d.status === 'Online' && d.last_heartbeat_at && now - new Date(d.last_heartbeat_at).getTime() <= STALE_HEARTBEAT_MS
  ).length
  const pending = displays.filter((d) => d.status === 'PendingPairing').length
  const offline = displays.length - online - pending

  const media = mediaRes.data ?? []
  const storageUsedBytes = media.reduce((sum, m) => sum + Number(m.file_size_bytes ?? 0), 0)
  const activePlaylists = (playlistsRes.data ?? []).filter((p) => p.is_active).length
  const connectedSocialAccounts = (socialRes.data ?? []).filter((s) => s.status === 'Connected').length
  const totalItemsPlayedLast7Days = (sessionsRes.data ?? []).reduce(
    (sum, s) => sum + Number(s.items_played_count ?? 0),
    0
  )

  return {
    totalDisplays: displays.length,
    onlineDisplays: online,
    offlineDisplays: offline,
    pendingDisplays: pending,
    totalMediaItems: media.length,
    activePlaylists,
    connectedSocialAccounts,
    storageUsedBytes,
    storageQuotaMb: MAX_FREE_STORAGE_MB,
    maxDisplays: 10,
    totalItemsPlayedLast7Days,
    recentActivities: (auditRes.data ?? []).map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entity_type,
      summary: a.summary,
      createdAtUtc: a.created_at
    }))
  }
}

export async function fetchMedia(
  businessId: string,
  search?: string,
  mediaType?: string
): Promise<MediaItem[]> {
  let query = supabase
    .from('media_items')
    .select('*')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })

  if (mediaType) query = query.eq('media_type', mediaType)
  if (search?.trim()) query = query.ilike('title', `%${search.trim()}%`)

  const { data, error } = await query
  if (error) throw new Error(error.message)

  return (data ?? []).map((m) => ({
    id: m.id,
    title: m.title,
    caption: m.caption,
    mediaType: m.media_type,
    sourceType: m.source_type,
    syncStatus: m.sync_status,
    syncError: m.sync_error,
    storagePath: m.storage_path,
    mediaUrl: m.storage_path ? getPublicStorageUrl(m.storage_path) : m.external_url,
    thumbnailUrl: m.thumbnail_url,
    permalink: m.permalink,
    durationSeconds: m.duration_seconds,
    hasAudio: m.has_audio,
    isActive: m.is_active,
    fileSizeBytes: m.file_size_bytes,
    mimeType: m.mime_type,
    createdAtUtc: m.created_at
  }))
}

function isRetryableUploadError(message: string): boolean {
  const msg = message.toLowerCase()
  return (
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('temporar') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('429')
  )
}

async function uploadFileWithRetry(storagePath: string, file: File, contentType: string): Promise<void> {
  const maxAttempts = 3
  let lastMessage = 'Upload failed.'

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, file, {
          contentType,
          cacheControl: '31536000',
          upsert: attempt > 1
        })

      if (!error) return
      lastMessage = error.message
      if (attempt < maxAttempts && isRetryableUploadError(error.message)) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 900))
        continue
      }
      throw new Error(error.message)
    } catch (err) {
      const message = (err as Error).message || 'Network upload interruption.'
      lastMessage = message
      if (attempt < maxAttempts && isRetryableUploadError(message)) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 900))
        continue
      }
      throw new Error(lastMessage)
    }
  }
}

export async function uploadMedia(
  businessId: string,
  userId: string,
  file: File,
  title?: string,
  durationSeconds?: number
): Promise<void> {
  const { ext, mediaType } = validateUploadMetadata(file)
  await validateMagicBytes(file, ext)

  const { data: existingMedia } = await supabase
    .from('media_items')
    .select('file_size_bytes')
    .eq('business_id', businessId)
  const usedBytes = (existingMedia ?? []).reduce((s, m) => s + Number(m.file_size_bytes ?? 0), 0)
  if (usedBytes + file.size > MAX_FREE_STORAGE_MB * 1024 * 1024) {
    throw new Error('Storage quota exceeded (1 GB free limit). Delete unused creatives first.')
  }

  const fallbackMime = mediaType === 'Video' ? (ext === '.webm' ? 'video/webm' : 'video/mp4') : 'image/jpeg'
  const effectiveContentType =
    file.type && file.type.toLowerCase() !== 'application/octet-stream' ? file.type : fallbackMime

  const storagePath = `${businessId}/media/${crypto.randomUUID()}${ext}`
  await uploadFileWithRetry(storagePath, file, effectiveContentType)

  const cleanTitle = title?.trim() || file.name.replace(/\.[^.]+$/, '')
  const effectiveDuration = Math.max(3, Math.min(600, durationSeconds ?? (mediaType === 'Video' ? 30 : 12)))

  const { error: insertErr } = await supabase.from('media_items').insert({
    business_id: businessId,
    created_by_user_id: userId,
    title: cleanTitle,
    media_type: mediaType,
    source_type: 'UploadedFile',
    storage_path: storagePath,
    mime_type: effectiveContentType,
    file_size_bytes: file.size,
    duration_seconds: effectiveDuration,
    has_audio: mediaType === 'Video',
    is_active: true,
    sync_status: 'Ready'
  })

  if (insertErr) {
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath])
    throw new Error(insertErr.message)
  }

  await logAudit(businessId, userId, 'MediaUploaded', 'MediaItem', `Uploaded ${mediaType} '${cleanTitle}'`)
}

export async function importInstagramUrl(
  businessId: string,
  userId: string,
  url: string,
  title?: string,
  durationSeconds?: number
): Promise<void> {
  const inspect = inspectInstagramUrl(url)
  if (!inspect.isValid) {
    throw new Error(inspect.warningMessage)
  }

  const cleanTitle = title?.trim() || inspect.titleSuggestion || 'Instagram Media'
  const { error } = await supabase.from('media_items').insert({
    business_id: businessId,
    created_by_user_id: userId,
    title: cleanTitle,
    media_type: 'Embed',
    source_type: 'InstagramOEmbedUrl',
    external_url: inspect.normalizedUrl,
    permalink: inspect.normalizedUrl,
    duration_seconds: Math.max(3, Math.min(300, durationSeconds ?? 20)),
    has_audio: true,
    is_active: true,
    sync_status: 'Ready',
    sync_error: inspect.warningMessage
  })
  if (error) throw new Error(error.message)

  await logAudit(businessId, userId, 'MediaImportedFromUrl', 'MediaItem', `Added Instagram URL '${inspect.normalizedUrl}'`)
}

export async function updateMedia(
  businessId: string,
  id: string,
  title: string,
  durationSeconds: number,
  isActive: boolean
): Promise<void> {
  const { error } = await supabase
    .from('media_items')
    .update({
      title: title.trim(),
      duration_seconds: Math.max(3, Math.min(600, durationSeconds)),
      is_active: isActive,
      updated_at: new Date().toISOString()
    })
    .eq('id', id)
    .eq('business_id', businessId)
  if (error) throw new Error(error.message)

  const { data: links } = await supabase
    .from('playlist_items')
    .select('playlist_id')
    .eq('media_item_id', id)

  const playlistIds = Array.from(new Set((links ?? []).map((l) => l.playlist_id)))
  await Promise.all(playlistIds.map((pid) => notifyDisplaysUsingPlaylist(pid)))
}

export async function deleteMedia(businessId: string, userId: string, item: MediaItem): Promise<void> {
  const { error } = await supabase.from('media_items').delete().eq('id', item.id).eq('business_id', businessId)
  if (error) throw new Error(error.message)

  if (item.storagePath) {
    await supabase.storage.from(STORAGE_BUCKET).remove([item.storagePath])
  }

  await logAudit(businessId, userId, 'MediaDeleted', 'MediaItem', `Deleted media '${item.title}'`)
}

export async function fetchPlaylists(businessId: string): Promise<PlaylistSummary[]> {
  const { data, error } = await supabase
    .from('playlists')
    .select('*, playlist_items ( id, duration_override_seconds, is_enabled, media_items ( duration_seconds, is_active ) )')
    .eq('business_id', businessId)
    .order('updated_at', { ascending: false })

  if (error) throw new Error(error.message)

  return (data ?? []).map((p) => {
    const items = (p.playlist_items ?? []) as Array<{
      duration_override_seconds: number | null
      is_enabled: boolean
      media_items: { duration_seconds: number; is_active: boolean } | null
    }>
    const active = items.filter((i) => i.is_enabled && i.media_items?.is_active)
    const totalDuration = active.reduce(
      (sum, i) => sum + (i.duration_override_seconds ?? i.media_items?.duration_seconds ?? 10),
      0
    )

    return {
      id: p.id,
      name: p.name,
      description: p.description,
      transitionEffect: p.transition_effect,
      defaultItemDurationSeconds: p.default_item_duration_seconds,
      loopEnabled: p.loop_enabled,
      isActive: p.is_active,
      itemCount: items.length,
      totalDurationSeconds: totalDuration,
      daysOfWeekMask: p.days_of_week_mask,
      dailyStartTime: p.daily_start_time,
      dailyEndTime: p.daily_end_time,
      updatedAtUtc: p.updated_at
    }
  })
}

export async function fetchPlaylistDetail(playlistId: string): Promise<PlaylistDetail> {
  const { data, error } = await supabase
    .from('playlists')
    .select('*, playlist_items ( *, media_items ( * ) )')
    .eq('id', playlistId)
    .single()

  if (error || !data) throw new Error(error?.message || 'Playlist not found')

  const rawItems = ((data.playlist_items ?? []) as Array<{
    id: string
    media_item_id: string
    sort_order: number
    duration_override_seconds: number | null
    is_enabled: boolean
    media_items: {
      id: string
      title: string
      media_type: MediaType
      source_type: 'UploadedFile' | 'InstagramGraphMedia' | 'InstagramOEmbedUrl'
      storage_path: string | null
      external_url: string | null
      thumbnail_url: string | null
      duration_seconds: number
      has_audio: boolean
    } | null
  }>).sort((a, b) => a.sort_order - b.sort_order)

  return {
    id: data.id,
    name: data.name,
    description: data.description,
    transitionEffect: data.transition_effect,
    defaultItemDurationSeconds: data.default_item_duration_seconds,
    loopEnabled: data.loop_enabled,
    isActive: data.is_active,
    daysOfWeekMask: data.days_of_week_mask,
    dailyStartTime: data.daily_start_time,
    dailyEndTime: data.daily_end_time,
    updatedAtUtc: data.updated_at,
    items: rawItems
      .filter((i) => i.media_items !== null)
      .map((i) => {
        const mi = i.media_items!
        return {
          id: i.id,
          mediaItemId: i.media_item_id,
          title: mi.title,
          mediaType: mi.media_type,
          sourceType: mi.source_type,
          mediaUrl: mi.storage_path ? getPublicStorageUrl(mi.storage_path) : mi.external_url,
          thumbnailUrl: mi.thumbnail_url,
          sortOrder: i.sort_order,
          defaultDurationSeconds: mi.duration_seconds,
          durationOverrideSeconds: i.duration_override_seconds,
          effectiveDurationSeconds: i.duration_override_seconds ?? mi.duration_seconds,
          isEnabled: i.is_enabled,
          hasAudio: mi.has_audio
        }
      })
  }
}

async function notifyDisplaysUsingPlaylist(playlistId: string): Promise<void> {
  const { data } = await supabase
    .from('display_devices')
    .select('device_code')
    .eq('active_playlist_id', playlistId)

  await Promise.all((data ?? []).map((d) => broadcastDisplayEvent(d.device_code, 'PlaylistUpdated')))
}

export async function createPlaylist(
  businessId: string,
  userId: string,
  name: string,
  description?: string | null
): Promise<string> {
  const { data, error } = await supabase
    .from('playlists')
    .insert({
      business_id: businessId,
      name: name.trim(),
      description: description?.trim() || null,
      transition_effect: 'Scroll'
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(error?.message || 'Failed to create playlist')

  await logAudit(businessId, userId, 'PlaylistCreated', 'Playlist', `Created playlist '${name.trim()}'`)
  return data.id
}

export async function updatePlaylist(playlist: PlaylistDetail): Promise<void> {
  const { error } = await supabase
    .from('playlists')
    .update({
      name: playlist.name.trim(),
      description: playlist.description,
      transition_effect: playlist.transitionEffect,
      default_item_duration_seconds: playlist.defaultItemDurationSeconds,
      loop_enabled: playlist.loopEnabled,
      is_active: playlist.isActive,
      daily_start_time: playlist.dailyStartTime || null,
      daily_end_time: playlist.dailyEndTime || null,
      days_of_week_mask: playlist.daysOfWeekMask,
      updated_at: new Date().toISOString()
    })
    .eq('id', playlist.id)
  if (error) throw new Error(error.message)

  await notifyDisplaysUsingPlaylist(playlist.id)
}

export async function deletePlaylist(businessId: string, userId: string, playlist: PlaylistSummary): Promise<void> {
  const { error } = await supabase.from('playlists').delete().eq('id', playlist.id).eq('business_id', businessId)
  if (error) throw new Error(error.message)
  await logAudit(businessId, userId, 'PlaylistDeleted', 'Playlist', `Deleted playlist '${playlist.name}'`)
}

export async function addPlaylistItem(playlistId: string, mediaItemId: string): Promise<void> {
  const { data: existing } = await supabase
    .from('playlist_items')
    .select('sort_order')
    .eq('playlist_id', playlistId)
    .order('sort_order', { ascending: false })
    .limit(1)

  const nextOrder = existing && existing.length > 0 ? existing[0].sort_order + 1 : 0
  const { error } = await supabase.from('playlist_items').insert({
    playlist_id: playlistId,
    media_item_id: mediaItemId,
    sort_order: nextOrder,
    is_enabled: true
  })
  if (error) throw new Error(error.message)

  await notifyDisplaysUsingPlaylist(playlistId)
}

export async function reorderPlaylistItems(
  playlistId: string,
  items: Array<{ id: string; sortOrder: number; durationOverrideSeconds?: number | null; isEnabled: boolean }>
): Promise<void> {
  await Promise.all(
    items.map((item) =>
      supabase
        .from('playlist_items')
        .update({
          sort_order: item.sortOrder,
          duration_override_seconds: item.durationOverrideSeconds ?? null,
          is_enabled: item.isEnabled,
          updated_at: new Date().toISOString()
        })
        .eq('id', item.id)
        .eq('playlist_id', playlistId)
    )
  )
  await notifyDisplaysUsingPlaylist(playlistId)
}

export async function removePlaylistItem(playlistId: string, playlistItemId: string): Promise<void> {
  const { error } = await supabase
    .from('playlist_items')
    .delete()
    .eq('id', playlistItemId)
    .eq('playlist_id', playlistId)
  if (error) throw new Error(error.message)
  await notifyDisplaysUsingPlaylist(playlistId)
}

export async function fetchDisplays(businessId: string): Promise<DisplayDevice[]> {
  const { data, error } = await supabase
    .from('display_devices')
    .select('*, playlists ( id, name )')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)

  const now = Date.now()
  return (data ?? []).map((d) => {
    const pl = Array.isArray(d.playlists) ? d.playlists[0] : d.playlists
    let status = d.status as DisplayStatus
    if (
      status === 'Online' &&
      (!d.last_heartbeat_at || now - new Date(d.last_heartbeat_at).getTime() > STALE_HEARTBEAT_MS)
    ) {
      status = 'Offline'
    }

    return {
      id: d.id,
      name: d.name,
      location: d.location,
      deviceCode: d.device_code,
      orientation: d.orientation,
      audioMode: d.audio_mode,
      volumePercent: d.volume_percent,
      status,
      activePlaylistId: d.active_playlist_id,
      activePlaylistName: pl?.name ?? null,
      lastHeartbeatAtUtc: d.last_heartbeat_at,
      createdAtUtc: d.created_at
    }
  })
}

export async function registerDisplay(
  businessId: string,
  userId: string,
  input: {
    name: string
    location?: string | null
    orientation: DisplayOrientation
    audioMode: AudioMode
    volumePercent: number
    activePlaylistId?: string | null
  }
): Promise<RegisterDisplayResponse> {
  const deviceCode = generateDeviceCode()
  const { data: inserted, error } = await supabase
    .from('display_devices')
    .insert({
      business_id: businessId,
      name: input.name.trim(),
      location: input.location?.trim() || null,
      device_code: deviceCode,
      orientation: input.orientation,
      audio_mode: input.audioMode,
      volume_percent: input.volumePercent,
      active_playlist_id: input.activePlaylistId || null
    })
    .select('*')
    .single()

  if (error || !inserted) throw new Error(error?.message || 'Failed to register display')

  const { data: pairData, error: pairErr } = await supabase.rpc('generate_display_pairing_code', {
    p_display_id: inserted.id
  })
  if (pairErr || !pairData) throw new Error(pairErr?.message || 'Failed to generate pairing code')

  await logAudit(businessId, userId, 'DisplayRegistered', 'DisplayDevice', `Registered '${inserted.name}' (${deviceCode})`)

  const displays = await fetchDisplays(businessId)
  const display = displays.find((d) => d.id === inserted.id)!

  return {
    display,
    oneTimePairingCode: pairData.oneTimePairingCode,
    pairingExpiresAtUtc: pairData.pairingExpiresAtUtc,
    displayRoutePath: `/display/${deviceCode}`
  }
}

export async function regeneratePairingCode(businessId: string, displayId: string): Promise<RegisterDisplayResponse> {
  const { data: pairData, error } = await supabase.rpc('generate_display_pairing_code', {
    p_display_id: displayId
  })
  if (error || !pairData) throw new Error(error?.message || 'Failed to generate pairing code')

  const displays = await fetchDisplays(businessId)
  const display = displays.find((d) => d.id === displayId)!

  return {
    display,
    oneTimePairingCode: pairData.oneTimePairingCode,
    pairingExpiresAtUtc: pairData.pairingExpiresAtUtc,
    displayRoutePath: `/display/${display.deviceCode}`
  }
}

export async function updateDisplay(
  businessId: string,
  userId: string,
  display: {
    id: string
    deviceCode: string
    name: string
    location?: string | null
    orientation: DisplayOrientation
    audioMode: AudioMode
    volumePercent: number
    activePlaylistId?: string | null
  }
): Promise<void> {
  const { error } = await supabase
    .from('display_devices')
    .update({
      name: display.name.trim(),
      location: display.location?.trim() || null,
      orientation: display.orientation,
      audio_mode: display.audioMode,
      volume_percent: display.volumePercent,
      active_playlist_id: display.activePlaylistId || null,
      updated_at: new Date().toISOString()
    })
    .eq('id', display.id)
    .eq('business_id', businessId)
  if (error) throw new Error(error.message)

  await logAudit(businessId, userId, 'DisplayUpdated', 'DisplayDevice', `Updated display '${display.name}'`)
  await broadcastDisplayEvent(display.deviceCode, 'PlaylistUpdated')
}

export async function deleteDisplay(businessId: string, userId: string, display: DisplayDevice): Promise<void> {
  const { error } = await supabase
    .from('display_devices')
    .delete()
    .eq('id', display.id)
    .eq('business_id', businessId)
  if (error) throw new Error(error.message)

  await logAudit(businessId, userId, 'DisplayDeleted', 'DisplayDevice', `Removed display '${display.name}'`)
  await broadcastDisplayEvent(display.deviceCode, 'RemoteCommand', { command: 'reload' })
}

export async function sendDisplayCommand(
  businessId: string,
  userId: string,
  display: DisplayDevice,
  command: string,
  volumePercent?: number
): Promise<void> {
  if (command === 'mute' || command === 'unmute') {
    await supabase
      .from('display_devices')
      .update({ audio_mode: command === 'mute' ? 'Muted' : 'UnmutedAfterActivation' })
      .eq('id', display.id)
      .eq('business_id', businessId)
  } else if (command === 'set_volume' && typeof volumePercent === 'number') {
    await supabase
      .from('display_devices')
      .update({ volume_percent: volumePercent })
      .eq('id', display.id)
      .eq('business_id', businessId)
  }

  await logAudit(businessId, userId, 'DisplayCommandSent', 'DisplayDevice', `Sent '${command}' to '${display.name}'`)
  await broadcastDisplayEvent(display.deviceCode, 'RemoteCommand', { command, payload: { volumePercent } })
}

export async function pairDisplayDevice(deviceCode: string, pairingCode: string): Promise<PairDisplayResponse> {
  const { data, error } = await supabase.rpc('pair_display_device', {
    p_device_code: deviceCode,
    p_pairing_code: pairingCode
  })
  if (error || !data) throw new Error(error?.message || 'Pairing failed. Verify the pairing code.')
  return data as PairDisplayResponse
}

export async function fetchPlaybackManifest(deviceCode: string, deviceToken: string): Promise<PlaybackManifest> {
  const { data, error } = await supabase.rpc('get_display_manifest', {
    p_device_code: deviceCode,
    p_device_secret: deviceToken
  })
  if (error || !data) throw new Error(error?.message || 'Failed to fetch display manifest')

  const raw = data as {
    displayDeviceId: string
    deviceCode: string
    displayName: string
    businessName: string
    businessLogoPath?: string | null
    primaryColor: string
    orientation: DisplayOrientation
    audioMode: AudioMode
    volumePercent: number
    activePlaylistId?: string | null
    activePlaylistName?: string | null
    transitionEffect: TransitionEffect
    loopEnabled: boolean
    generatedAtUtc: string
    items: Array<{
      playlistItemId: string
      mediaItemId: string
      title: string
      mediaType: MediaType
      sourceType: 'UploadedFile' | 'InstagramGraphMedia' | 'InstagramOEmbedUrl'
      storagePath?: string | null
      externalUrl?: string | null
      permalink?: string | null
      thumbnailUrl?: string | null
      durationSeconds: number
      hasAudio: boolean
    }>
  }

  return {
    displayDeviceId: raw.displayDeviceId,
    deviceCode: raw.deviceCode,
    displayName: raw.displayName,
    businessName: raw.businessName,
    businessLogoUrl: getPublicStorageUrl(raw.businessLogoPath),
    primaryColor: raw.primaryColor,
    orientation: raw.orientation,
    audioMode: raw.audioMode,
    volumePercent: raw.volumePercent,
    activePlaylistId: raw.activePlaylistId,
    activePlaylistName: raw.activePlaylistName,
    transitionEffect: raw.transitionEffect,
    loopEnabled: raw.loopEnabled,
    generatedAtUtc: raw.generatedAtUtc,
    items: (raw.items ?? []).map((item) => ({
      playlistItemId: item.playlistItemId,
      mediaItemId: item.mediaItemId,
      title: item.title,
      mediaType: item.mediaType,
      sourceType: item.sourceType,
      mediaUrl: item.storagePath ? getPublicStorageUrl(item.storagePath) : item.externalUrl,
      permalink: item.permalink,
      thumbnailUrl: item.thumbnailUrl,
      durationSeconds: item.durationSeconds,
      hasAudio: item.hasAudio
    }))
  }
}

export async function recordDisplayTelemetry(
  deviceCode: string,
  deviceToken: string,
  playlistId: string | null,
  itemsDelta: number,
  errorsDelta: number
): Promise<void> {
  const { error } = await supabase.rpc('record_display_telemetry', {
    p_device_code: deviceCode,
    p_device_secret: deviceToken,
    p_playlist_id: playlistId,
    p_items_delta: itemsDelta,
    p_errors_delta: errorsDelta
  })
  if (error) throw new Error(error.message)
}

export async function fetchSocialAccounts(businessId: string): Promise<SocialAccount[]> {
  const { data, error } = await supabase
    .from('social_accounts')
    .select('*')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)

  return (data ?? []).map((s) => ({
    id: s.id,
    platform: s.platform,
    externalAccountId: s.external_account_id,
    username: s.username,
    accountType: s.account_type,
    status: s.status,
    lastSyncedAtUtc: s.last_synced_at,
    createdAtUtc: s.created_at
  }))
}

export async function fetchBusinessSettings(businessId: string): Promise<BusinessSettings> {
  const { data, error } = await supabase.from('businesses').select('*').eq('id', businessId).single()
  if (error || !data) throw new Error(error?.message || 'Business not found')

  return {
    id: data.id,
    name: data.name,
    slug: data.slug,
    industry: data.industry,
    logoUrl: getPublicStorageUrl(data.logo_path),
    primaryColor: data.primary_color,
    timeZoneId: data.timezone,
    defaultDurationSeconds: data.default_duration_seconds,
    defaultTransition: data.default_transition,
    defaultAudioMode: data.default_audio_mode,
    defaultVolumePercent: data.default_volume_percent,
    planCode: 'free-starter',
    maxDisplays: 10,
    maxStorageMb: MAX_FREE_STORAGE_MB
  }
}

export async function updateBusinessSettings(
  businessId: string,
  userId: string,
  settings: BusinessSettings
): Promise<BusinessSettings> {
  const { error } = await supabase
    .from('businesses')
    .update({
      name: settings.name.trim(),
      industry: settings.industry?.trim() || null,
      primary_color: settings.primaryColor,
      timezone: settings.timeZoneId,
      default_duration_seconds: settings.defaultDurationSeconds,
      default_transition: settings.defaultTransition,
      default_audio_mode: settings.defaultAudioMode,
      default_volume_percent: settings.defaultVolumePercent,
      updated_at: new Date().toISOString()
    })
    .eq('id', businessId)
  if (error) throw new Error(error.message)

  await logAudit(businessId, userId, 'SettingsUpdated', 'Business', 'Updated branding & playback defaults')
  return fetchBusinessSettings(businessId)
}

export async function uploadBusinessLogo(businessId: string, userId: string, file: File): Promise<BusinessSettings> {
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
    throw new Error('Logo must be PNG, JPG, or WEBP.')
  }
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('Logo size must be under 5 MB.')
  }

  const path = `${businessId}/branding/logo-${crypto.randomUUID()}${ext}`
  const { error: uploadErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: true })
  if (uploadErr) throw new Error(uploadErr.message)

  const { error: updateErr } = await supabase
    .from('businesses')
    .update({ logo_path: path, updated_at: new Date().toISOString() })
    .eq('id', businessId)
  if (updateErr) throw new Error(updateErr.message)

  await logAudit(businessId, userId, 'LogoUpdated', 'Business', 'Updated brand logo')
  return fetchBusinessSettings(businessId)
}
