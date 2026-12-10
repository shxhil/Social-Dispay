import React, { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, ListVideo, Plus, Trash2 } from 'lucide-react'
import { apiRequest } from '../../lib/apiClient'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, Skeleton } from '../../components/ui/UiPrimitives'
import type { MediaItem, PagedResult, PlaylistDetail, PlaylistItem, PlaylistSummary, TransitionEffect } from '../../types/api'

function SortablePlaylistRow({
  item,
  onToggle,
  onDurationChange,
  onRemove
}: {
  item: PlaylistItem
  onToggle: (id: string, enabled: boolean) => void
  onDurationChange: (id: string, duration: number) => void
  onRemove: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: item.id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="cursor-grab rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
          title="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <div>
          <p className="text-sm font-medium text-white">{item.title}</p>
          <p className="text-xs text-slate-400">{item.mediaType} • {item.sourceType}</p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={3}
            max={600}
            value={item.durationOverrideSeconds ?? item.defaultDurationSeconds}
            onChange={(e) => onDurationChange(item.id, Number(e.target.value) || 10)}
            className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
            aria-label="Duration seconds"
          />
          <span className="text-xs text-slate-500">s</span>
        </div>

        <label className="flex items-center gap-1.5 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={item.isEnabled}
            onChange={(e) => onToggle(item.id, e.target.checked)}
            className="rounded border-slate-700 bg-slate-900 text-indigo-600"
          />
          Enabled
        </label>

        <button
          onClick={() => onRemove(item.id)}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

export function PlaylistsPage() {
  const queryClient = useQueryClient()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [addMediaOpen, setAddMediaOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<PlaylistSummary | null>(null)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [localItems, setLocalItems] = useState<PlaylistItem[]>([])

  const { data: playlists, isLoading } = useQuery({
    queryKey: ['playlists'],
    queryFn: () => apiRequest<PlaylistSummary[]>('/api/playlists')
  })

  useEffect(() => {
    if (!selectedId && playlists && playlists.length > 0) {
      setSelectedId(playlists[0].id)
    }
  }, [playlists, selectedId])

  const { data: detail } = useQuery({
    queryKey: ['playlist', selectedId],
    queryFn: () => apiRequest<PlaylistDetail>(`/api/playlists/${selectedId}`),
    enabled: Boolean(selectedId)
  })

  useEffect(() => {
    if (detail) setLocalItems(detail.items)
  }, [detail])

  const { data: mediaCatalog } = useQuery({
    queryKey: ['media-picker'],
    queryFn: () => apiRequest<PagedResult<MediaItem>>('/api/media?pageSize=100'),
    enabled: addMediaOpen
  })

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<PlaylistDetail>('/api/playlists', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim(), description: newDesc.trim() || null })
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['playlists'] })
      setSelectedId(created.id)
      setCreateOpen(false)
      setNewName('')
      setNewDesc('')
    }
  })

  const updateMetaMutation = useMutation({
    mutationFn: (payload: PlaylistDetail) =>
      apiRequest<PlaylistDetail>(`/api/playlists/${payload.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: payload.name,
          description: payload.description,
          transitionEffect: payload.transitionEffect,
          defaultItemDurationSeconds: payload.defaultItemDurationSeconds,
          loopEnabled: payload.loopEnabled,
          isActive: payload.isActive,
          scheduleStartUtc: payload.scheduleStartUtc,
          scheduleEndUtc: payload.scheduleEndUtc,
          daysOfWeekMask: payload.daysOfWeekMask,
          dailyStartTime: payload.dailyStartTime,
          dailyEndTime: payload.dailyEndTime
        })
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['playlists'] })
      void queryClient.invalidateQueries({ queryKey: ['playlist', selectedId] })
    }
  })

  const addItemMutation = useMutation({
    mutationFn: (mediaItemId: string) =>
      apiRequest<PlaylistDetail>(`/api/playlists/${selectedId}/items`, {
        method: 'POST',
        body: JSON.stringify({ mediaItemId, durationOverrideSeconds: null, isEnabled: true })
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['playlist', selectedId], updated)
      void queryClient.invalidateQueries({ queryKey: ['playlists'] })
      setAddMediaOpen(false)
    }
  })

  const reorderMutation = useMutation({
    mutationFn: (items: PlaylistItem[]) =>
      apiRequest<PlaylistDetail>(`/api/playlists/${selectedId}/items/reorder`, {
        method: 'PUT',
        body: JSON.stringify({
          items: items.map((i, idx) => ({
            playlistItemId: i.id,
            sortOrder: idx,
            durationOverrideSeconds: i.durationOverrideSeconds ?? null,
            isEnabled: i.isEnabled
          }))
        })
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['playlist', selectedId], updated)
      void queryClient.invalidateQueries({ queryKey: ['playlists'] })
    }
  })

  const removeItemMutation = useMutation({
    mutationFn: (itemId: string) =>
      apiRequest<PlaylistDetail>(`/api/playlists/${selectedId}/items/${itemId}`, { method: 'DELETE' }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['playlist', selectedId], updated)
      void queryClient.invalidateQueries({ queryKey: ['playlists'] })
    }
  })

  const deletePlaylistMutation = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/api/playlists/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['playlists'] })
      setSelectedId(null)
      setDeleteTarget(null)
    }
  })

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIdx = localItems.findIndex((i) => i.id === active.id)
    const newIdx = localItems.findIndex((i) => i.id === over.id)
    const next = arrayMove(localItems, oldIdx, newIdx)
    setLocalItems(next)
    reorderMutation.mutate(next)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Playlists</h1>
          <p className="mt-1 text-sm text-slate-400">
            Sequence Reels, videos, and posters with drag-and-drop ordering and schedules.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Playlist
        </Button>
      </div>

      {isLoading ? (
        <Skeleton className="h-80" />
      ) : !playlists || playlists.length === 0 ? (
        <EmptyState
          icon={<ListVideo className="h-6 w-6" />}
          title="No playlists created"
          description="Create a playlist to organize your ads and assign it to screens."
          action={<Button onClick={() => setCreateOpen(true)}>Create Playlist</Button>}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Playlist Sidebar List */}
          <div className="space-y-2.5 lg:col-span-4">
            {playlists.map((pl) => (
              <Card
                key={pl.id}
                className={`cursor-pointer p-4 transition ${
                  pl.id === selectedId
                    ? 'border-indigo-500/60 bg-indigo-500/10'
                    : 'hover:border-slate-700'
                }`}
              >
                <div onClick={() => setSelectedId(pl.id)} className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-white">{pl.name}</h3>
                    <p className="mt-1 text-xs text-slate-400">
                      {pl.itemCount} items • {pl.totalDurationSeconds}s loop
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={pl.isActive ? 'emerald' : 'slate'}>
                      {pl.isActive ? 'Active' : 'Paused'}
                    </Badge>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        setDeleteTarget(pl)
                      }}
                      className="rounded-lg p-1 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* Selected Playlist Builder */}
          <div className="lg:col-span-8">
            {detail && (
              <Card className="p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="text-lg font-bold text-white">{detail.name}</h2>
                    <p className="text-xs text-slate-400">{detail.description || 'Continuous digital signage loop'}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={detail.transitionEffect}
                      onChange={(e) =>
                        updateMetaMutation.mutate({
                          ...detail,
                          transitionEffect: e.target.value as TransitionEffect
                        })
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                    >
                      <option value="Fade">Fade Transition</option>
                      <option value="Slide">Slide Transition</option>
                      <option value="Cut">Instant Cut</option>
                    </select>
                    <Button size="sm" onClick={() => setAddMediaOpen(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      Add Media
                    </Button>
                  </div>
                </div>

                {/* Daily Schedule Controls */}
                <div className="grid gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-3">
                  <div>
                    <label className="text-[11px] font-medium text-slate-400">Daily Start (Local)</label>
                    <input
                      type="time"
                      value={detail.dailyStartTime ?? ''}
                      onChange={(e) =>
                        updateMetaMutation.mutate({ ...detail, dailyStartTime: e.target.value || null })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-400">Daily End (Local)</label>
                    <input
                      type="time"
                      value={detail.dailyEndTime ?? ''}
                      onChange={(e) =>
                        updateMetaMutation.mutate({ ...detail, dailyEndTime: e.target.value || null })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div className="flex items-end gap-4 pb-1">
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={detail.loopEnabled}
                        onChange={(e) =>
                          updateMetaMutation.mutate({ ...detail, loopEnabled: e.target.checked })
                        }
                      />
                      Loop Forever
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={detail.isActive}
                        onChange={(e) =>
                          updateMetaMutation.mutate({ ...detail, isActive: e.target.checked })
                        }
                      />
                      Active
                    </label>
                  </div>
                </div>

                {/* Drag-and-drop sequence */}
                {localItems.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">
                    No media items in this playlist yet. Click "Add Media" to queue items.
                  </p>
                ) : (
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                    <SortableContext items={localItems.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                      <div className="space-y-2.5">
                        {localItems.map((item) => (
                          <SortablePlaylistRow
                            key={item.id}
                            item={item}
                            onToggle={(id, enabled) => {
                              const next = localItems.map((x) => (x.id === id ? { ...x, isEnabled: enabled } : x))
                              setLocalItems(next)
                              reorderMutation.mutate(next)
                            }}
                            onDurationChange={(id, duration) => {
                              const next = localItems.map((x) =>
                                x.id === id ? { ...x, durationOverrideSeconds: duration } : x
                              )
                              setLocalItems(next)
                              reorderMutation.mutate(next)
                            }}
                            onRemove={(id) => removeItemMutation.mutate(id)}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                )}
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Create Playlist Modal */}
      <Modal open={createOpen} title="Create Playlist" onClose={() => setCreateOpen(false)}>
        <form
          onSubmit={(e: React.FormEvent) => {
            e.preventDefault()
            createMutation.mutate()
          }}
          className="space-y-4"
        >
          <div>
            <label className="text-xs font-medium text-slate-300">Playlist Name</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Lunch Specials & Reels"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Description</label>
            <input
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Displayed between 11:00 and 15:00"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Create</Button>
          </div>
        </form>
      </Modal>

      {/* Add Media Picker Modal */}
      <Modal open={addMediaOpen} title="Add Media to Playlist" onClose={() => setAddMediaOpen(false)} maxWidth="max-w-2xl">
        <div className="grid max-h-96 gap-3 overflow-y-auto sm:grid-cols-2">
          {mediaCatalog?.items.map((m) => (
            <button
              key={m.id}
              onClick={() => addItemMutation.mutate(m.id)}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-3 text-left hover:border-indigo-500"
            >
              <div className="min-w-0 pr-2">
                <p className="truncate text-sm font-medium text-white">{m.title}</p>
                <p className="text-xs text-slate-400">{m.mediaType} • {m.durationSeconds}s</p>
              </div>
              <Plus className="h-4 w-4 shrink-0 text-indigo-400" />
            </button>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Playlist?"
        message={`Delete "${deleteTarget?.name}"? Displays using it will fall back to any other assigned playlist.`}
        confirmLabel="Delete Playlist"
        loading={deletePlaylistMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deletePlaylistMutation.mutate(deleteTarget.id)}
      />
    </div>
  )
}
