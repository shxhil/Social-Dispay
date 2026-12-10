export type TenantRole = 'Owner' | 'Admin' | 'Editor' | 'Viewer'
export type MediaType = 'Image' | 'Video' | 'Embed'
export type MediaSourceType = 'UploadedFile' | 'InstagramGraphMedia' | 'InstagramOEmbedUrl'
export type MediaSyncStatus = 'Ready' | 'Syncing' | 'UrlExpired' | 'Unavailable' | 'Error'
export type TransitionEffect = 'Cut' | 'Fade' | 'Slide'
export type DisplayOrientation = 'Landscape' | 'Portrait'
export type AudioMode = 'Muted' | 'UnmutedAfterActivation'
export type DisplayStatus = 'PendingPairing' | 'Online' | 'Offline' | 'Suspended'
export type SocialPlatform = 'Instagram' | 'Facebook' | 'YouTube'
export type SocialAccountStatus = 'Connected' | 'TokenExpiring' | 'Disconnected' | 'Error'

export interface UserBusinessSummary {
  businessId: string
  name: string
  slug: string
  role: TenantRole
}

export interface AuthResponse {
  accessToken: string
  expiresAtUtc: string
  refreshToken?: string | null
  userId: string
  email: string
  fullName: string
  activeBusinessId: string
  activeRole: TenantRole
  businesses: UserBusinessSummary[]
}

export interface RecentActivity {
  id: string
  action: string
  entityType: string
  summary: string
  createdAtUtc: string
}

export interface DashboardOverview {
  totalDisplays: number
  onlineDisplays: number
  offlineDisplays: number
  pendingDisplays: number
  totalMediaItems: number
  activePlaylists: number
  connectedSocialAccounts: number
  storageUsedBytes: number
  storageQuotaMb: number
  maxDisplays: number
  totalItemsPlayedLast7Days: number
  recentActivities: RecentActivity[]
}

export interface MediaItem {
  id: string
  title: string
  caption?: string | null
  mediaType: MediaType
  sourceType: MediaSourceType
  syncStatus: MediaSyncStatus
  syncError?: string | null
  mediaUrl?: string | null
  thumbnailUrl?: string | null
  permalink?: string | null
  originalUrl?: string | null
  durationSeconds: number
  width?: number | null
  height?: number | null
  hasAudio: boolean
  isActive: boolean
  fileSizeBytes?: number | null
  mimeType?: string | null
  createdAtUtc: string
}

export interface PagedResult<T> {
  items: T[]
  totalCount: number
  page: number
  pageSize: number
  totalPages: number
}

export interface PlaylistSummary {
  id: string
  name: string
  description?: string | null
  transitionEffect: TransitionEffect
  defaultItemDurationSeconds: number
  loopEnabled: boolean
  isActive: boolean
  itemCount: number
  totalDurationSeconds: number
  scheduleStartUtc?: string | null
  scheduleEndUtc?: string | null
  daysOfWeekMask: number
  dailyStartTime?: string | null
  dailyEndTime?: string | null
  updatedAtUtc: string
}

export interface PlaylistItem {
  id: string
  mediaItemId: string
  title: string
  mediaType: MediaType
  sourceType: MediaSourceType
  mediaUrl?: string | null
  thumbnailUrl?: string | null
  sortOrder: number
  defaultDurationSeconds: number
  durationOverrideSeconds?: number | null
  effectiveDurationSeconds: number
  isEnabled: boolean
  hasAudio: boolean
}

export interface PlaylistDetail {
  id: string
  name: string
  description?: string | null
  transitionEffect: TransitionEffect
  defaultItemDurationSeconds: number
  loopEnabled: boolean
  isActive: boolean
  scheduleStartUtc?: string | null
  scheduleEndUtc?: string | null
  daysOfWeekMask: number
  dailyStartTime?: string | null
  dailyEndTime?: string | null
  items: PlaylistItem[]
  updatedAtUtc: string
}

export interface DisplayPlaylistAssignment {
  playlistId: string
  playlistName: string
  priority: number
  isDefault: boolean
  startsAtUtc?: string | null
  endsAtUtc?: string | null
}

export interface DisplayDevice {
  id: string
  name: string
  location?: string | null
  deviceCode: string
  orientation: DisplayOrientation
  audioMode: AudioMode
  volumePercent: number
  status: DisplayStatus
  lastHeartbeatAtUtc?: string | null
  createdAtUtc: string
  assignedPlaylists: DisplayPlaylistAssignment[]
}

export interface RegisterDisplayResponse {
  display: DisplayDevice
  oneTimePairingCode: string
  pairingExpiresAtUtc: string
  displayRoutePath: string
}

export interface PairDisplayResponse {
  displayDeviceId: string
  businessId: string
  deviceCode: string
  deviceName: string
  deviceToken: string
}

export interface PlaybackItemManifest {
  playlistItemId: string
  mediaItemId: string
  title: string
  mediaType: MediaType
  sourceType: MediaSourceType
  mediaUrl?: string | null
  permalink?: string | null
  thumbnailUrl?: string | null
  durationSeconds: number
  hasAudio: boolean
}

export interface PlaybackManifest {
  displayDeviceId: string
  deviceCode: string
  displayName: string
  businessName: string
  businessLogoUrl?: string | null
  primaryColor: string
  orientation: DisplayOrientation
  audioMode: AudioMode
  volumePercent: number
  activePlaylistId?: string | null
  activePlaylistName?: string | null
  transitionEffect: TransitionEffect
  loopEnabled: boolean
  manifestVersion: string
  generatedAtUtc: string
  items: PlaybackItemManifest[]
}

export interface SocialAccount {
  id: string
  platform: SocialPlatform
  externalAccountId: string
  username: string
  accountType: string
  status: SocialAccountStatus
  tokenExpiresAtUtc?: string | null
  lastSyncedAtUtc?: string | null
  createdAtUtc: string
}

export interface SocialConnectUrl {
  isProviderConfigured: boolean
  authorizationUrl?: string | null
  instructions: string
}

export interface SocialSyncResult {
  socialAccountId: string
  importedCount: number
  updatedCount: number
  unavailableMediaCount: number
  message: string
}

export interface BusinessSettings {
  id: string
  name: string
  slug: string
  industry?: string | null
  logoUrl?: string | null
  primaryColor: string
  timeZoneId: string
  defaultDurationSeconds: number
  defaultTransition: TransitionEffect
  defaultAudioMode: AudioMode
  defaultVolumePercent: number
  planCode: string
  maxDisplays: number
  maxStorageMb: number
}
