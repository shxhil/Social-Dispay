import React, { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Film, Image as ImageIcon, Instagram, Link2, Search, Trash2, Upload } from 'lucide-react'
import { apiRequest, ApiError } from '../../lib/apiClient'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, Skeleton } from '../../components/ui/UiPrimitives'
import type { MediaItem, PagedResult } from '../../types/api'

export function MediaLibraryPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')

  const [uploadOpen, setUploadOpen] = useState(false)
  const [urlOpen, setUrlOpen] = useState(false)
  const [editItem, setEditItem] = useState<MediaItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null)

  // Upload form
  const [file, setFile] = useState<File | null>(null)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDuration, setUploadDuration] = useState('12')
  const [formError, setFormError] = useState<string | null>(null)

  // URL import form
  const [igUrl, setIgUrl] = useState('')
  const [igTitle, setIgTitle] = useState('')
  const [igDuration, setIgDuration] = useState('20')

  const { data, isLoading } = useQuery({
    queryKey: ['media', search, typeFilter],
    queryFn: () => {
      const params = new URLSearchParams({ pageSize: '50' })
      if (search) params.set('search', search)
      if (typeFilter) params.set('mediaType', typeFilter)
      return apiRequest<PagedResult<MediaItem>>(`/api/media?${params}`)
    }
  })

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Choose a file first.')
      const fd = new FormData()
      fd.append('file', file)
      if (uploadTitle.trim()) fd.append('title', uploadTitle.trim())
      if (uploadDuration) fd.append('durationSeconds', uploadDuration)
      return apiRequest<MediaItem>('/api/media/upload', { method: 'POST', body: fd })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['media'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] })
      setUploadOpen(false)
      setFile(null)
      setUploadTitle('')
      setFormError(null)
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.detail : (err as Error).message)
  })

  const importUrlMutation = useMutation({
    mutationFn: () =>
      apiRequest<MediaItem>('/api/media/from-url', {
        method: 'POST',
        body: JSON.stringify({
          url: igUrl.trim(),
          title: igTitle.trim() || null,
          durationSeconds: Number(igDuration) || 20
        })
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['media'] })
      setUrlOpen(false)
      setIgUrl('')
      setIgTitle('')
      setFormError(null)
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.detail : 'Import failed')
  })

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; title: string; durationSeconds: number; isActive: boolean }) =>
      apiRequest<MediaItem>(`/api/media/${payload.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: payload.title,
          caption: null,
          durationSeconds: payload.durationSeconds,
          isActive: payload.isActive
        })
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['media'] })
      setEditItem(null)
    }
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/api/media/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['media'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] })
      setDeleteTarget(null)
    }
  })

  const handleUploadSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    uploadMutation.mutate()
  }

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    importUrlMutation.mutate()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Content Library</h1>
          <p className="mt-1 text-sm text-slate-400">
            Upload promotional videos/posters or add eligible Instagram posts & Reels.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" onClick={() => { setFormError(null); setUrlOpen(true) }}>
            <Link2 className="h-4 w-4" />
            Add Instagram Link
          </Button>
          <Button onClick={() => { setFormError(null); setUploadOpen(true) }}>
            <Upload className="h-4 w-4" />
            Upload Media
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search content by title..."
            className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Types</option>
          <option value="Image">Images</option>
          <option value="Video">Videos / Reels</option>
          <option value="Embed">Instagram Links</option>
        </select>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-64" />)}
        </div>
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={<Film className="h-6 w-6" />}
          title="Your Content Library is empty"
          description="Upload MP4 videos, JPG/PNG posters, or add an official Instagram post/Reel URL to start building ad playlists."
          action={<Button onClick={() => setUploadOpen(true)}>Upload First Creative</Button>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {data.items.map((item) => (
            <Card key={item.id} className="group flex flex-col overflow-hidden">
              <div className="relative aspect-video bg-slate-950">
                {item.mediaType === 'Image' && item.mediaUrl && (
                  <img src={item.mediaUrl} alt={item.title} className="h-full w-full object-cover" />
                )}
                {item.mediaType === 'Video' && item.mediaUrl && (
                  <video src={item.mediaUrl} className="h-full w-full object-cover" muted preload="metadata" />
                )}
                {(item.mediaType === 'Embed' || !item.mediaUrl) && (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-900 to-indigo-950/60 p-4 text-center">
                    {item.thumbnailUrl ? (
                      <img src={item.thumbnailUrl} alt={item.title} className="h-full w-full object-cover" />
                    ) : (
                      <>
                        <Instagram className="h-8 w-8 text-pink-400" />
                        <span className="text-xs text-slate-400">Instagram Link</span>
                      </>
                    )}
                  </div>
                )}

                <div className="absolute left-2.5 top-2.5 flex gap-1.5">
                  <Badge tone={item.mediaType === 'Video' ? 'indigo' : item.mediaType === 'Embed' ? 'amber' : 'slate'}>
                    {item.mediaType === 'Image' && <ImageIcon className="h-3 w-3" />}
                    {item.mediaType}
                  </Badge>
                  {!item.isActive && <Badge tone="rose">Paused</Badge>}
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <h3 className="truncate font-semibold text-white">{item.title}</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {item.durationSeconds}s • {item.sourceType === 'UploadedFile' ? 'Uploaded Asset' : item.sourceType}
                  </p>
                  {item.syncError && (
                    <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-500/10 p-2 text-[11px] text-amber-300">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{item.syncError}</span>
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
                  <button
                    onClick={() => setEditItem(item)}
                    className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                  >
                    Edit Settings
                  </button>
                  <button
                    onClick={() => setDeleteTarget(item)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-400"
                    title="Delete media"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Direct Upload Modal */}
      <Modal open={uploadOpen} title="Upload Promotional Image or Video" onClose={() => setUploadOpen(false)}>
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">Media File (.jpg, .png, .webp, .mp4, .webm)</label>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.mp4,.webm"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1.5 block w-full rounded-xl border border-dashed border-slate-700 bg-slate-950 p-3 text-xs text-slate-300 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Display Title</label>
            <input
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="Weekend Happy Hour Promo"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Default Duration (seconds)</label>
            <input
              type="number"
              min={3}
              max={600}
              value={uploadDuration}
              onChange={(e) => setUploadDuration(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {formError && <p className="rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-300">{formError}</p>}

          <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="secondary" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={uploadMutation.isPending}>
              {uploadMutation.isPending ? 'Uploading...' : 'Upload Asset'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Instagram URL Modal */}
      <Modal open={urlOpen} title="Add Instagram Post or Reel URL" onClose={() => setUrlOpen(false)}>
        <form onSubmit={handleUrlSubmit} className="space-y-4">
          <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/10 p-3 text-xs text-indigo-200">
            Enter an individual public Post (<code>/p/...</code>) or Reel (<code>/reel/...</code>) link. Note: Meta blocks scraping full profiles; for seamless full-screen video & audio ads, upload the MP4 directly or connect an Instagram Business account.
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Instagram Post / Reel URL</label>
            <input
              type="url"
              required
              value={igUrl}
              onChange={(e) => setIgUrl(e.target.value)}
              placeholder="https://www.instagram.com/reel/CxYz123..."
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Label</label>
            <input
              value={igTitle}
              onChange={(e) => setIgTitle(e.target.value)}
              placeholder="New Collection Reel"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Duration (seconds)</label>
            <input
              type="number"
              min={3}
              max={300}
              value={igDuration}
              onChange={(e) => setIgDuration(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {formError && <p className="rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-300">{formError}</p>}

          <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="secondary" onClick={() => setUrlOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={importUrlMutation.isPending}>
              {importUrlMutation.isPending ? 'Adding...' : 'Add to Library'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal open={Boolean(editItem)} title="Edit Media Item" onClose={() => setEditItem(null)}>
        {editItem && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              updateMutation.mutate({
                id: editItem.id,
                title: editItem.title,
                durationSeconds: editItem.durationSeconds,
                isActive: editItem.isActive
              })
            }}
            className="space-y-4"
          >
            <div>
              <label className="text-xs font-medium text-slate-300">Title</label>
              <input
                value={editItem.title}
                onChange={(e) => setEditItem({ ...editItem, title: e.target.value })}
                required
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Duration (seconds)</label>
              <input
                type="number"
                min={3}
                max={600}
                value={editItem.durationSeconds}
                onChange={(e) => setEditItem({ ...editItem, durationSeconds: Number(e.target.value) })}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={editItem.isActive}
                onChange={(e) => setEditItem({ ...editItem, isActive: e.target.checked })}
                className="rounded border-slate-700 bg-slate-900 text-indigo-600"
              />
              Active (eligible for playback)
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditItem(null)}>Cancel</Button>
              <Button type="submit" disabled={updateMutation.isPending}>Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Media Asset?"
        message={`This removes "${deleteTarget?.title}" from your library and any playlists containing it.`}
        confirmLabel="Delete Media"
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  )
}
