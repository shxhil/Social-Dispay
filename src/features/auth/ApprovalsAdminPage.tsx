import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../app/AuthContext'
import { Badge, Button, Card, EmptyState, Skeleton } from '../../components/ui/UiPrimitives'
import { decideAccountAsAdmin, fetchAdminApprovals } from '../../lib/approvalService'

export function ApprovalsAdminPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: ['admin-approvals'],
    queryFn: fetchAdminApprovals,
    enabled: Boolean(session?.isPlatformAdmin)
  })

  const decideMutation = useMutation({
    mutationFn: ({ userId, decision }: { userId: string; decision: 'approve' | 'reject' }) =>
      decideAccountAsAdmin(userId, decision),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-approvals'] })
    }
  })

  if (!session?.isPlatformAdmin) {
    return <Navigate to="/app/overview" replace />
  }

  const items = query.data?.items ?? []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Account Approvals</h1>
          <p className="text-sm text-slate-400">
            Review and approve new workspace account requests.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-6 w-6" />}
          title="No signup requests yet"
          description="Pending account requests will appear here for review."
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.userId} className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-base font-semibold text-white">@{item.username}</h3>
                  <Badge
                    tone={
                      item.status === 'approved'
                        ? 'emerald'
                        : item.status === 'rejected'
                          ? 'rose'
                          : 'gold'
                    }
                  >
                    {item.status}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Workspace: {item.businessName} • Requested{' '}
                  {new Date(item.requestedAt).toLocaleString()}
                </p>
                {(item.emailDeliveryStatus === 'sent' || item.decidedAt) && (
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {item.emailDeliveryStatus === 'sent' ? 'Email alert sent' : ''}
                    {item.emailDeliveryStatus === 'sent' && item.decidedAt ? ' • ' : ''}
                    {item.decidedAt
                      ? `Updated ${new Date(item.decidedAt).toLocaleDateString()}`
                      : ''}
                  </p>
                )}
              </div>

              {item.status === 'pending' && (
                <div className="flex items-center gap-2">
                  <Button
                    disabled={decideMutation.isPending}
                    onClick={() =>
                      decideMutation.mutate({ userId: item.userId, decision: 'approve' })
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve
                  </Button>
                  <Button
                    variant="danger"
                    disabled={decideMutation.isPending}
                    onClick={() =>
                      decideMutation.mutate({ userId: item.userId, decision: 'reject' })
                    }
                  >
                    <XCircle className="h-4 w-4" />
                    Reject
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
