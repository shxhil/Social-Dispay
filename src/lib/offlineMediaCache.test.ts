import { describe, expect, it } from 'vitest'
import {
  collectCacheableUrls,
  syncManifestMediaVault,
  type CacheStorageLike
} from './offlineMediaCache'
import type { PlaybackManifest } from '../types/api'

class MemoryCache implements CacheStorageLike {
  readonly store = new Map<string, Response>()

  async match(url: string): Promise<Response | undefined> {
    const res = this.store.get(url)
    return res ? res.clone() : undefined
  }

  async put(url: string, response: Response): Promise<void> {
    this.store.set(url, response.clone())
  }

  async delete(url: string): Promise<boolean> {
    return this.store.delete(url)
  }

  async keys(): Promise<readonly { url: string }[]> {
    return Array.from(this.store.keys()).map((url) => ({ url }))
  }
}

const sampleManifest: PlaybackManifest = {
  displayDeviceId: 'disp-1',
  deviceCode: 'TV-OFFLINE',
  displayName: 'Store Window',
  businessName: 'Purple Bee',
  businessLogoUrl: 'https://cdn.example.com/logo.png',
  primaryColor: '#823FD1',
  orientation: 'Portrait',
  audioMode: 'UnmutedAfterActivation',
  volumePercent: 80,
  transitionEffect: 'Scroll',
  loopEnabled: true,
  generatedAtUtc: '2026-12-11T12:00:00Z',
  items: [
    {
      playlistItemId: 'pi-1',
      mediaItemId: 'm-1',
      title: 'Reel 1',
      mediaType: 'Video',
      sourceType: 'UploadedFile',
      mediaUrl: 'https://cdn.example.com/reel1.mp4',
      durationSeconds: 15,
      hasAudio: true
    },
    {
      playlistItemId: 'pi-2',
      mediaItemId: 'm-2',
      title: 'Poster 1',
      mediaType: 'Image',
      sourceType: 'UploadedFile',
      mediaUrl: 'https://cdn.example.com/poster1.jpg',
      durationSeconds: 8,
      hasAudio: false
    },
    {
      playlistItemId: 'pi-3',
      mediaItemId: 'm-3',
      title: 'IG Embed',
      mediaType: 'Embed',
      sourceType: 'InstagramOEmbedUrl',
      mediaUrl: 'https://www.instagram.com/reel/AbCd/',
      durationSeconds: 15,
      hasAudio: true
    }
  ]
}

describe('offlineMediaCache', () => {
  it('collects unique uploaded images, videos, and logos while excluding Embed URLs', () => {
    expect(collectCacheableUrls(sampleManifest)).toEqual([
      'https://cdn.example.com/logo.png',
      'https://cdn.example.com/reel1.mp4',
      'https://cdn.example.com/poster1.jpg'
    ])
  })

  it('downloads once, plays from cache offline, and prunes removed files', async () => {
    const cache = new MemoryCache()
    let fetchCount = 0
    let seq = 0
    const revoked: string[] = []
    let online = true

    const fakeFetch = (async (input: RequestInfo | URL) => {
      fetchCount += 1
      return new Response(`bytes:${String(input)}`, {
        status: 200,
        headers: { 'Content-Type': 'video/mp4' }
      })
    }) as typeof fetch

    const deps = {
      cache,
      fetchFn: fakeFetch,
      createObjectUrl: () => `blob:local-${++seq}`,
      revokeObjectUrl: (url: string) => {
        revoked.push(url)
      },
      isOnline: () => online
    }

    const first = await syncManifestMediaVault(collectCacheableUrls(sampleManifest), {
      existingObjectUrls: new Map(),
      deps
    })
    expect(first.aborted).toBe(false)
    expect(first.cachedCount).toBe(3)
    expect(first.failedCount).toBe(0)
    expect(fetchCount).toBe(3)
    expect(cache.store.size).toBe(3)

    // Go completely offline & reload fresh memory map (only Cache Storage survives)
    online = false
    const second = await syncManifestMediaVault(collectCacheableUrls(sampleManifest), {
      existingObjectUrls: new Map(),
      deps
    })
    expect(second.cachedCount).toBe(3)
    expect(second.failedCount).toBe(0)
    expect(fetchCount).toBe(3) // Zero network fetches while offline

    // Remove reel1.mp4 while online -> prunes cache and revokes stale blob URL
    online = true
    const reducedUrls = ['https://cdn.example.com/logo.png', 'https://cdn.example.com/poster1.jpg']
    const oldReelObjUrl = second.objectUrls.get('https://cdn.example.com/reel1.mp4')!
    const third = await syncManifestMediaVault(reducedUrls, {
      existingObjectUrls: second.objectUrls,
      deps
    })
    expect(third.cachedCount).toBe(2)
    expect(cache.store.has('https://cdn.example.com/reel1.mp4')).toBe(false)
    expect(revoked).toContain(oldReelObjUrl)
  })
})
