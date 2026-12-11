import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Instagram, Link2, ShieldCheck, Upload } from 'lucide-react'
import { useAuth } from '../../app/AuthContext'
import { fetchSocialAccounts } from '../../lib/socialDisplayService'
import { Badge, Button, Card, EmptyState, Skeleton } from '../../components/ui/UiPrimitives'

export function SocialAccountsPage() {
  const { session } = useAuth()
  const businessId = session?.activeBusinessId ?? ''

  const { data: accounts, isLoading } = useQuery({
    queryKey: ['social-accounts', businessId],
    queryFn: () => fetchSocialAccounts(businessId),
    enabled: Boolean(businessId)
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Social Accounts</h1>
          <p className="mt-1 text-sm text-slate-400">
            Connect eligible Instagram content or upload videos directly for smooth display playback.
          </p>
        </div>
        <Link to="/app/media">
          <Button>
            <Upload className="h-4 w-4" />
            Upload Reels & Posters
          </Button>
        </Link>
      </div>

      <Card className="border-gold-400/25 bg-amethyst-950/40 p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-gold-400" />
          <div className="text-xs leading-relaxed text-slate-300">
            <p className="font-semibold text-white">How Instagram &amp; Direct Playback Work</p>
            <p className="mt-1">
              Instagram does not allow automated collection of arbitrary profiles. For uninterrupted full-screen video playback with sound, upload your exported Reels and posters directly in <strong>Content Library</strong>, or paste individual Instagram post and Reel links using <strong>Add Instagram Link</strong>.
            </p>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <Skeleton className="h-48" />
      ) : !accounts || accounts.length === 0 ? (
        <EmptyState
          icon={<Instagram className="h-6 w-6" />}
          title="Use Direct Uploads or Individual Reel Links"
          description="Upload your Reels and posters directly into Content Library for zero-interruption ad walls, or add individual Reel URLs."
          action={
            <Link to="/app/media">
              <Button variant="secondary">
                <Link2 className="h-4 w-4" />
                Go to Content Library
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {accounts.map((acc) => (
            <Card key={acc.id} className="p-6">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">@{acc.username}</h3>
                <Badge tone="emerald">{acc.status}</Badge>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {acc.platform} • {acc.accountType}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
