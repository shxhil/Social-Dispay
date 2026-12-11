export type TenantRole = 'Owner' | 'Admin' | 'Editor' | 'Viewer'
export type MediaType = 'Image' | 'Video' | 'Embed'
export type MediaSourceType = 'UploadedFile' | 'InstagramGraphMedia' | 'InstagramOEmbedUrl'
export type MediaSyncStatus = 'Ready' | 'Syncing' | 'UrlExpired' | 'Unavailable' | 'Error'
export type TransitionEffect = 'Scroll' | 'Cut' | 'Fade' | 'Slide'
export type DisplayOrientation = 'Landscape' | 'Portrait'
export type AudioMode = 'Muted' | 'UnmutedAfterActivation'
export type DisplayStatus = 'PendingPairing' | 'Online' | 'Offline' | 'Suspended'
export type AccountApprovalStatus = 'pending' | 'approved' | 'rejected'

export interface AccountApprovalInfo {
  userId: string
  username: string
  businessName: string
  status: AccountApprovalStatus
  emailDeliveryStatus: string
  emailDeliveryError?: string | null
  requestedAt: string
  lastNotifiedAt?: string | null
  decidedAt?: string | null
  decidedBy?: string | null
}

export interface UserBusinessSummary {
  businessId: string
  name: string
  slug: string
  role: TenantRole
}

export interface AuthSessionState {
  userId: string
  email: string
  fullName: string
  activeBusinessId: string
  activeRole: TenantRole
  isPlatformAdmin?: boolean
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
  storagePath?: string | null
  mediaUrl?: string | null
  thumbnailUrl?: string | null
  permalink?: string | null
  durationSeconds: number
  hasAudio: boolean
  isActive: boolean
  fileSizeBytes?: number | null
  mimeType?: string | null
  createdAtUtc: string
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
  daysOfWeekMask: number
  dailyStartTime?: string | null
  dailyEndTime?: string | null
  items: PlaylistItem[]
  updatedAtUtc: string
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
  activePlaylistId?: string | null
  activePlaylistName?: string | null
  lastHeartbeatAtUtc?: string | null
  createdAtUtc: string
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
  generatedAtUtc: string
  items: PlaybackItemManifest[]
}

export interface SocialAccount {
  id: string
  platform: string
  externalAccountId: string
  username: string
  accountType: string
  status: string
  lastSyncedAtUtc?: string | null
  createdAtUtc: string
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
