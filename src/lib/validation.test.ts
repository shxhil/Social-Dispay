import { describe, expect, it } from 'vitest'
import {
  formatDisplayIdentifier,
  generateDeviceCode,
  inspectInstagramUrl,
  isDailyScheduleActive,
  normalizeDetectedDurationSeconds,
  resolveAuthEmail,
  resolveVideoPlaybackBehavior,
  validateUploadMetadata,
  validateUsername
} from './validation'

describe('validation & domain helpers', () => {
  it('rejects arbitrary Instagram profile URLs and accepts Reel/Post URLs', () => {
    const profile = inspectInstagramUrl('https://www.instagram.com/purple.beeeee/')
    expect(profile.isValid).toBe(false)
    expect(profile.warningMessage).toContain('Profile URLs cannot be scraped')

    const reel = inspectInstagramUrl('https://www.instagram.com/reel/AbCdEf123/?igsh=xyz')
    expect(reel.isValid).toBe(true)
    expect(reel.normalizedUrl).toBe('https://www.instagram.com/reel/AbCdEf123/')
    expect(reel.shortCode).toBe('AbCdEf123')
  })

  it('validates allowed image and video upload metadata', () => {
    expect(validateUploadMetadata({ name: 'promo.mp4', type: 'video/mp4', size: 1024 })).toEqual({
      ext: '.mp4',
      mediaType: 'Video'
    })
    expect(validateUploadMetadata({ name: 'poster.png', type: 'image/png', size: 2048 })).toEqual({
      ext: '.png',
      mediaType: 'Image'
    })
    expect(() => validateUploadMetadata({ name: 'script.exe', type: 'application/octet-stream', size: 500 })).toThrow()
    expect(() => validateUploadMetadata({ name: 'huge.png', type: 'image/png', size: 15 * 1024 * 1024 })).toThrow()
    expect(() => validateUploadMetadata({ name: 'huge.mp4', type: 'video/mp4', size: 55 * 1024 * 1024 })).toThrow()
    expect(validateUploadMetadata({ name: 'android-clip.mp4', type: 'application/octet-stream', size: 10 * 1024 * 1024 })).toEqual({
      ext: '.mp4',
      mediaType: 'Video'
    })
  })

  it('generates formatted TV device codes', () => {
    const code = generateDeviceCode()
    expect(code).toMatch(/^TV-[A-Z2-9]{6}$/)
  })

  it('evaluates daily and cross-midnight schedules accurately', () => {
    const midday = new Date(2026, 5, 10, 13, 0)
    const lateNight = new Date(2026, 5, 10, 23, 30)
    const earlyMorning = new Date(2026, 5, 11, 2, 0)

    expect(isDailyScheduleActive('09:00', '17:00', 127, midday)).toBe(true)
    expect(isDailyScheduleActive('09:00', '17:00', 127, lateNight)).toBe(false)
    expect(isDailyScheduleActive('22:00', '04:00', 127, lateNight)).toBe(true)
    expect(isDailyScheduleActive('22:00', '04:00', 127, earlyMorning)).toBe(true)
    expect(isDailyScheduleActive('22:00', '04:00', 127, midday)).toBe(false)
  })

  it('normalizes usernames and resolves internal auth email safely', () => {
    expect(validateUsername('  Purple_Bee.01 ')).toBe('purple_bee.01')
    expect(resolveAuthEmail('PurpleBee')).toBe('u.purplebee@users.socialdisplay.app')
    expect(resolveAuthEmail('owner@mycafe.com')).toBe('owner@mycafe.com')
    expect(formatDisplayIdentifier('u.purplebee@users.socialdisplay.app')).toBe('@purplebee')
    expect(() => validateUsername('ab')).toThrow()
    expect(() => validateUsername('bad name!')).toThrow()
  })

  it('normalizes detected video durations and selects playback mode accurately', () => {
    expect(normalizeDetectedDurationSeconds(5.7)).toBe(6)
    expect(normalizeDetectedDurationSeconds(1.2)).toBe(3)
    expect(normalizeDetectedDurationSeconds(900)).toBe(600)

    expect(resolveVideoPlaybackBehavior(6, 6.1)).toEqual({ mode: 'natural', targetSeconds: 6 })
    expect(resolveVideoPlaybackBehavior(8, 25.0)).toEqual({ mode: 'cutoff', targetSeconds: 8 })
    expect(resolveVideoPlaybackBehavior(18, 6.0)).toEqual({ mode: 'loop_until_duration', targetSeconds: 18 })
  })
})
