import React, { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest, ApiError } from '../../lib/apiClient'
import { Badge, Button, Card, Skeleton } from '../../components/ui/UiPrimitives'
import type { AudioMode, BusinessSettings, TransitionEffect } from '../../types/api'

export function SettingsPage() {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<BusinessSettings | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['business-settings'],
    queryFn: () => apiRequest<BusinessSettings>('/api/settings/business')
  })

  useEffect(() => {
    if (data) setForm(data)
  }, [data])

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!form) throw new Error('Missing form')
      return apiRequest<BusinessSettings>('/api/settings/business', {
        method: 'PUT',
        body: JSON.stringify({
          name: form.name,
          industry: form.industry,
          primaryColor: form.primaryColor,
          timeZoneId: form.timeZoneId,
          defaultDurationSeconds: form.defaultDurationSeconds,
          defaultTransition: form.defaultTransition,
          defaultAudioMode: form.defaultAudioMode,
          defaultVolumePercent: form.defaultVolumePercent
        })
      })
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['business-settings'], updated)
      setMessage('Business settings saved.')
    },
    onError: (err) => setMessage(err instanceof ApiError ? err.detail : 'Save failed.')
  })

  const uploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const fd = new FormData()
    fd.append('file', file)
    try {
      const updated = await apiRequest<BusinessSettings>('/api/settings/business/logo', {
        method: 'POST',
        body: fd
      })
      queryClient.setQueryData(['business-settings'], updated)
      setForm(updated)
      setMessage('Brand logo updated.')
    } catch (err) {
      setMessage(err instanceof ApiError ? err.detail : 'Logo upload failed.')
    }
  }

  if (isLoading || !form) {
    return <Skeleton className="h-96" />
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Business Settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Configure brand identity, default screen transition, audio behavior, and plan quotas.
        </p>
      </div>

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-4">
            {form.logoUrl ? (
              <img src={form.logoUrl} alt={form.name} className="h-14 w-14 rounded-xl border border-slate-700 object-contain bg-slate-950 p-1" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-slate-800 bg-slate-950 text-xs font-bold text-slate-500">
                LOGO
              </div>
            )}
            <div>
              <h2 className="text-base font-semibold text-white">{form.name}</h2>
              <p className="text-xs text-slate-400">Slug: {form.slug}</p>
            </div>
          </div>
          <label className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-700">
            Upload Logo
            <input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={uploadLogo} className="hidden" />
          </label>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            setMessage(null)
            saveMutation.mutate()
          }}
          className="mt-6 space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-300">Business Name</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Industry</label>
              <input
                value={form.industry ?? ''}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Time Zone</label>
              <input
                value={form.timeZoneId}
                onChange={(e) => setForm({ ...form, timeZoneId: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Brand Accent Color</label>
              <input
                type="color"
                value={form.primaryColor}
                onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-2"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Default Slide Duration (sec)</label>
              <input
                type="number"
                min={3}
                max={300}
                value={form.defaultDurationSeconds}
                onChange={(e) => setForm({ ...form, defaultDurationSeconds: Number(e.target.value) })}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Default Transition</label>
              <select
                value={form.defaultTransition}
                onChange={(e) => setForm({ ...form, defaultTransition: e.target.value as TransitionEffect })}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              >
                <option value="Fade">Fade</option>
                <option value="Slide">Slide</option>
                <option value="Cut">Cut</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Default Audio Mode</label>
              <select
                value={form.defaultAudioMode}
                onChange={(e) => setForm({ ...form, defaultAudioMode: e.target.value as AudioMode })}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              >
                <option value="UnmutedAfterActivation">Unmuted After Activation</option>
                <option value="Muted">Muted</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Default Volume ({form.defaultVolumePercent}%)</label>
              <input
                type="range"
                min={0}
                max={100}
                value={form.defaultVolumePercent}
                onChange={(e) => setForm({ ...form, defaultVolumePercent: Number(e.target.value) })}
                className="mt-3 w-full"
              />
            </div>
          </div>

          {message && (
            <p className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200">
              {message}
            </p>
          )}

          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Preferences'}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="flex items-center justify-between p-6">
        <div>
          <p className="text-sm font-semibold text-white">Subscription Plan</p>
          <p className="mt-1 text-xs text-slate-400">
            Up to {form.maxDisplays} displays • {form.maxStorageMb} MB media storage
          </p>
        </div>
        <Badge tone="emerald">{form.planCode}</Badge>
      </Card>
    </div>
  )
}
