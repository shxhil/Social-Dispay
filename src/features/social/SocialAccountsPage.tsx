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
            Official Meta API compatibility and policy-compliant content sourcing.
          </p>
        </div>
        <Link to="/app/media">
          <Button>
            <Upload className="h-4 w-4" />
            Upload Reels & Posters
          </Button>
        </Link>
      </div>

      <Card className="border-indigo-500/20 bg-indigo-500/5 p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-400" />
          <div className="text-xs leading-relaxed text-slate-300">
            <p className="font-semibold text-white">Official Meta Policy &amp; Serverless Mode</p>
            <p className="mt-1">
              Meta prohibits scraping arbitrary public Instagram profiles. In this streamlined Vercel + Supabase architecture, you can upload exported <strong>MP4/WebM Reels</strong> and product images directly in <strong>Content Library</strong> for 100% full-screen native video + sound, or paste individual public Post (<code>/p/...</code>) and Reel (<code>/reel/...</code>) links via <strong>Add Instagram Link</strong>.
            </p>
            <p className="mt-2 text-slate-400">
              <em>Future expansion:</em> Full OAuth sync for Business/Creator Instagram accounts can be added as a Supabase Edge Function / Vercel Serverless endpoint once a Meta Developer App is registered.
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
