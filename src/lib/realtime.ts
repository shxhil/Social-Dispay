import { supabase } from './supabase'

export async function broadcastDisplayEvent(
  deviceCode: string,
  event: 'PlaylistUpdated' | 'RemoteCommand',
  payload: Record<string, unknown> = {}
): Promise<void> {
  const channel = supabase.channel(`display:${deviceCode.toUpperCase()}`)
  try {
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, 1500)
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          window.clearTimeout(timeout)
          resolve()
        }
      })
    })
    await channel.send({
      type: 'broadcast',
      event,
      payload: { ...payload, timestampUtc: new Date().toISOString() }
    })
  } finally {
    await supabase.removeChannel(channel)
  }
}
