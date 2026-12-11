import React, { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Film, Image as ImageIcon, Instagram, Link2, Search, Trash2, Upload } from 'lucide-react'
import { useAuth } from '../../app/AuthContext'
import {
  deleteMedia,
  fetchMedia,
  importInstagramUrl,
  updateMedia,
  uploadMedia
} from '../../lib/socialDisplayService'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, Skeleton } from '../../components/ui/UiPrimitives'
import { detectVideoDurationSeconds } from '../../lib/validation'
import type { MediaItem } from '../../types/api'

export function MediaLibraryPage() {
  const { session } = useAuth()
  const businessId = session?.activeBusinessId ?? ''
  const userId = session?.userId ?? ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')

  const [uploadOpen, setUploadOpen] = useState(false)
  const [urlOpen, setUrlOpen] = useState(false)
  const [editItem, setEditItem] = useState<MediaItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null)

  const [file, setFile] = useState<File | null>(null)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDuration, setUploadDuration] = useState('12')
  const [detectedVideoDuration, setDetectedVideoDuration] = useState<number | null>(null)
  const [detectingDuration, setDetectingDuration] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [igUrl, setIgUrl] = useState('')
  const [igTitle, setIgTitle] = useState('')
  const [igDuration, setIgDuration] = useState('20')

  const { data: items, isLoading } = useQuery({
    queryKey: ['media', businessId, search, typeFilter],
    queryFn: () => fetchMedia(businessId, search, typeFilter),
    enabled: Boolean(businessId)
  })

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Choose a file first.')
      await uploadMedia(businessId, userId, file, uploadTitle, Number(uploadDuration) || undefined)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['media'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] })
      setUploadOpen(false)
      setFile(null)
      setUploadTitle('')
      setUploadDuration('12')
      setDetectedVideoDuration(null)
      setDetectingDuration(false)
      setFormError(null)
    },
    onError: (err) => setFormError((err as Error).message)
  })

  const importUrlMutation = useMutation({
    mutationFn: () => importInstagramUrl(businessId, userId, igUrl, igTitle, Number(igDuration) || 20),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['media'] })
      setUrlOpen(false)
      setIgUrl('')
      setIgTitle('')
      setFormError(null)
    },
    onError: (err) => setFormError((err as Error).message)
  })

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; title: string; durationSeconds: number; isActive: boolean }) =>
      updateMedia(businessId, payload.id, payload.title, payload.durationSeconds, payload.isActive),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['media'] })
      setEditItem(null)
    }
  })

  const deleteMutation = useMutation({
    mutationFn: (target: MediaItem) => deleteMedia(businessId, userId, target),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['media'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] })
      setDeleteTarget(null)
    }
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Content Library</h1>
          <p className="mt-1 text-sm text-slate-400">
            Upload promotional MP4/WebM Reels and posters, or add individual Instagram post/Reel URLs.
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

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search content by title..."
            className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-gold-400 focus:outline-none"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-sm text-slate-200 focus:border-gold-400 focus:outline-none"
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
      ) : !items || items.length === 0 ? (
        <EmptyState
          icon={<Film className="h-6 w-6" />}
          title="Your Content Library is empty"
          description="Upload MP4 Reels, JPG/PNG posters, or paste an individual Instagram post/Reel URL to build your ad wall."
          action={<Button onClick={() => setUploadOpen(true)}>Upload First Creative</Button>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <Card key={item.id} className="group flex flex-col overflow-hidden">
              <div className="relative aspect-video bg-slate-950">
                {item.mediaType === 'Image' && item.mediaUrl && (
                  <img src={item.mediaUrl} alt={item.title} className="h-full w-full object-cover" />
                )}
                {item.mediaType === 'Video' && item.mediaUrl && (
                  <video src={item.mediaUrl} className="h-full w-full object-cover" muted preload="metadata" />
                )}
                {(item.mediaType === 'Embed' || !item.mediaUrl) && (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-900 via-amethyst-950/80 to-amethyst-800/40 p-4 text-center">
                    <Instagram className="h-8 w-8 text-pink-400" />
                    <span className="text-xs text-slate-400">Instagram Link</span>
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
                    className="text-xs font-medium text-gold-300 hover:text-gold-200"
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

      <Modal open={uploadOpen} title="Upload Promotional Image or Video" onClose={() => setUploadOpen(false)}>
        <form
          onSubmit={(e: React.FormEvent) => {
            e.preventDefault()
            setFormError(null)
            uploadMutation.mutate()
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-300">Media File (.jpg, .png, .webp, .mp4, .webm)</label>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.mp4,.webm"
              required
              onChange={(e) => {
                const chosen = e.target.files?.[0] ?? null
                setFile(chosen)
                setFormError(null)
                setDetectedVideoDuration(null)
                if (!chosen) return

                const isVideo =
                  chosen.type.startsWith('video/') ||
                  chosen.name.toLowerCase().endsWith('.mp4') ||
                  chosen.name.toLowerCase().endsWith('.webm')

                if (isVideo) {
                  setDetectingDuration(true)
                  void detectVideoDurationSeconds(chosen).then((sec) => {
                    setDetectingDuration(false)
                    if (sec !== null) {
                      setDetectedVideoDuration(sec)
                      setUploadDuration(String(sec))
                    }
                  })
                } else {
                  setDetectingDuration(false)
                  setUploadDuration('10')
                }
              }}
              className="mt-1.5 block w-full rounded-xl border border-dashed border-gold-400/30 bg-slate-950 p-3 text-xs text-slate-300 file:mr-4 file:rounded-lg file:border-0 file:bg-gold-400 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#150724] hover:file:bg-gold-300"
            />
            {file && (
              <p className="mt-1.5 text-[11px] text-slate-400">
                Selected: <span className="text-slate-200">{file.name}</span> ({(file.size / (1024 * 1024)).toFixed(1)} MB) — max 50 MB per file.
              </p>
            )}
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Display Title</label>
            <input
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="New Collection Reel"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-gold-400 focus:outline-none"
            />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">Playing Duration (seconds)</label>
              {detectedVideoDuration !== null && Number(uploadDuration) !== detectedVideoDuration && (
                <button
                  type="button"
                  onClick={() => setUploadDuration(String(detectedVideoDuration))}
                  className="text-[11px] font-medium text-gold-300 hover:text-gold-200"
                >
                  Match video ({detectedVideoDuration}s)
                </button>
              )}
            </div>
            <input
              type="number"
              min={3}
              max={600}
              value={uploadDuration}
              onChange={(e) => setUploadDuration(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-gold-400 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              {detectingDuration
                ? 'Detecting uploaded video length...'
                : detectedVideoDuration !== null
                  ? `Auto-matched to uploaded video length (${detectedVideoDuration}s). Edit anytime to trim or loop.`
                  : 'For videos, defaults automatically to the uploaded file length once chosen.'}
            </p>
          </div>

          {formError && <p className="rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-300">{formError}</p>}

          <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="secondary" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={uploadMutation.isPending}>
              {uploadMutation.isPending
                ? file && file.size > 5 * 1024 * 1024
                  ? `Uploading (${(file.size / (1024 * 1024)).toFixed(1)} MB)...`
                  : 'Uploading...'
                : 'Upload Asset'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={urlOpen} title="Add Instagram Post or Reel URL" onClose={() => setUrlOpen(false)}>
        <form
          onSubmit={(e: React.FormEvent) => {
            e.preventDefault()
            setFormError(null)
            importUrlMutation.mutate()
          }}
          className="space-y-4"
        >
          <div className="rounded-xl border border-gold-400/25 bg-gold-400/10 p-3 text-xs text-gold-200">
            Meta restricts cross-origin <code>/embed/</code> frames and disables unattended autoplay with sound. For hands-free, continuous ad loops without touching or scrolling, export and upload <strong>.mp4</strong> Reels directly via <strong>Upload Media</strong>.
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Instagram Post / Reel URL</label>
            <input
              type="url"
              required
              value={igUrl}
              onChange={(e) => setIgUrl(e.target.value)}
              placeholder="https://www.instagram.com/reel/CxYz123..."
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-gold-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Label</label>
            <input
              value={igTitle}
              onChange={(e) => setIgTitle(e.target.value)}
              placeholder="Featured Reel"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-gold-400 focus:outline-none"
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
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-gold-400 focus:outline-none"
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
              <label className="text-xs font-medium text-slate-300">Playing Duration (seconds)</label>
              <input
                type="number"
                min={3}
                max={600}
                value={editItem.durationSeconds}
                onChange={(e) => setEditItem({ ...editItem, durationSeconds: Number(e.target.value) })}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Set shorter than video length to advance early, or longer to loop until time completes.
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={editItem.isActive}
                onChange={(e) => setEditItem({ ...editItem, isActive: e.target.checked })}
                className="rounded border-slate-700 bg-slate-900 text-gold-400 focus:ring-gold-400"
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
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
      />
    </div>
  )
}
