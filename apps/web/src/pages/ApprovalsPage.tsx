import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ShieldAlert, Plus, Check, X } from 'lucide-react'
import { api } from '../lib/api'
import { formatDateIN, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import {
  PageHeader, StatCard, DataTable, StatusBadge, Button, Drawer,
  FormField, ColumnDef, inputBaseClass,
} from '../components/ui'

export function ApprovalsPage() {
  const qc = useQueryClient()
  const canApprove = useAuthStore((s) => s.hasPermission('sales.approve'))
  const canCreate = useAuthStore((s) => s.hasPermission('sales.create'))

  const [showReq, setShowReq] = useState(false)
  const [type, setType] = useState('DISCOUNT_OVERRIDE')
  const [referenceId, setReferenceId] = useState('')
  const [requestedValue, setRequestedValue] = useState('')
  const [reason, setReason] = useState('')

  const { data = [], isLoading, error, refetch } = useQuery({
    queryKey: ['sales-approvals'],
    queryFn: () => api.get('/sales/approvals/list').then((r) => r.data?.data ?? []),
  })

  const approvals: any[] = Array.isArray(data) ? data : []
  const pendingCount = approvals.filter((a) => String(a.status || '').toUpperCase() === 'PENDING').length

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/sales/approvals', {
        type,
        referenceId: referenceId.trim() || undefined,
        requestedValue: requestedValue.trim(),
        reason: reason.trim(),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales-approvals'] })
      toast.success('Approval request submitted')
      setShowReq(false)
      setReferenceId('')
      setRequestedValue('')
      setReason('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to submit approval request')),
  })

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) =>
      api.post(`/sales/approvals/${id}/review`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales-approvals'] })
      toast.success('Approval decision recorded')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to review request')),
  })

  const columns: ColumnDef<any>[] = [
    { id: 'date', header: 'Requested On', cell: (r) => formatDateIN(r.created_at) },
    { id: 'type', header: 'Request Type', cell: (r) => <StatusBadge status="ACTIVE" label={r.type} tone="teal" /> },
    { id: 'val', header: 'Override / Value', cell: (r) => <span className="font-semibold text-slate-900">{r.requested_value}</span> },
    { id: 'by', header: 'Requested By', cell: (r) => r.requested_by_name || 'Staff' },
    { id: 'reason', header: 'Reason', cell: (r) => <span className="text-slate-600">{r.reason}</span> },
    { id: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status || 'PENDING'} /> },
    {
      id: 'actions',
      header: 'Decision',
      align: 'right',
      cell: (r) =>
        String(r.status || 'PENDING').toUpperCase() === 'PENDING' && canApprove ? (
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="outline" icon={<Check className="w-3.5 h-3.5" />} onClick={() => reviewMutation.mutate({ id: r.id, status: 'APPROVED' })}>
              Approve
            </Button>
            <Button size="sm" variant="danger" icon={<X className="w-3.5 h-3.5" />} onClick={() => reviewMutation.mutate({ id: r.id, status: 'REJECTED' })}>
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">{r.status === 'PENDING' ? 'Awaiting manager' : 'Reviewed'}</span>
        ),
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Discount & Override Approvals"
        description="Review POS discount overrides, invoice void requests, and credit limit exceptions."
        breadcrumbs={[{ label: 'Sales' }, { label: 'Approvals' }]}
        primaryAction={
          canCreate ? (
            <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setShowReq(true)}>
              Request Override
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total requests" value={approvals.length} icon={<ShieldAlert className="w-4 h-4" />} tone="teal" />
        <StatCard label="Pending review" value={pendingCount} tone={pendingCount > 0 ? 'warning' : 'default'} />
        <StatCard label="Approved" value={approvals.filter((a) => a.status === 'APPROVED').length} tone="success" />
      </div>

      <DataTable
        data={approvals}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        exportFilename="solecontrol-approvals"
        emptyIcon={<ShieldAlert className="w-6 h-6" />}
        emptyTitle="No override requests yet"
        emptyDescription="Sales staff can request manager approval for special discounts or credit overrides."
      />

      <Drawer
        open={showReq}
        onClose={() => setShowReq(false)}
        title="Request Discount / Override Approval"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowReq(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={createMutation.isPending}
              onClick={() => {
                if (!requestedValue.trim() || !reason.trim()) {
                  toast.error('Requested value and reason are required')
                  return
                }
                createMutation.mutate()
              }}
            >
              Submit Request
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <FormField label="Override type">
            <select value={type} onChange={(e) => setType(e.target.value)} className={inputBaseClass}>
              <option value="DISCOUNT_OVERRIDE">Special Discount Override</option>
              <option value="VOID_INVOICE">Invoice Void Approval</option>
              <option value="CREDIT_LIMIT">Customer Credit Limit Exception</option>
            </select>
          </FormField>
          <FormField label="Bill / Customer reference">
            <input type="text" value={referenceId} onChange={(e) => setReferenceId(e.target.value)} placeholder="Optional invoice or customer ref" className={`${inputBaseClass} font-mono`} />
          </FormField>
          <FormField label="Requested discount / limit" required>
            <input type="text" value={requestedValue} onChange={(e) => setRequestedValue(e.target.value)} placeholder="e.g. 20% off or ₹5,000 credit" className={inputBaseClass} />
          </FormField>
          <FormField label="Justification" required>
            <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for override…" className="w-full p-3 text-sm bg-white border border-slate-200 rounded-lg" />
          </FormField>
        </div>
      </Drawer>
    </div>
  )
}
