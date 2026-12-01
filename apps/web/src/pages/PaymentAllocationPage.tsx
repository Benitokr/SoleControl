import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Split, Plus } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, StatCard, DataTable, StatusBadge, Button, Drawer,
  FormField, MoneyInput, ColumnDef, inputBaseClass,
} from '../components/ui'

export function PaymentAllocationPage() {
  const qc = useQueryClient()
  const [showDrawer, setShowDrawer] = useState(false)
  const [receiptId, setReceiptId] = useState('')
  const [targetId, setTargetId] = useState('')
  const [amount, setAmount] = useState(0)
  const [notes, setNotes] = useState('')

  const { data = {}, isLoading, error, refetch } = useQuery({
    queryKey: ['payment-allocations'],
    queryFn: () => api.get('/accounting/allocations').then((r) => r.data?.data ?? {}),
  })

  const receipts: any[] = Array.isArray((data as any).receipts) ? (data as any).receipts : []
  const purchases: any[] = Array.isArray((data as any).purchases) ? (data as any).purchases : []
  const allocations: any[] = Array.isArray((data as any).allocations) ? (data as any).allocations : []

  const allocateMutation = useMutation({
    mutationFn: () =>
      api.post('/accounting/payments/allocate', {
        receiptId,
        targetType: 'PURCHASE',
        targetId,
        amount,
        notes: notes.trim() || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payment-allocations'] })
      toast.success('Payment allocated to bill')
      setShowDrawer(false)
      setAmount(0)
      setNotes('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to allocate payment')),
  })

  const columns: ColumnDef<any>[] = [
    { id: 'date', header: 'Allocated On', cell: (r) => formatDateIN(r.created_at) },
    { id: 'receipt', header: 'Receipt / Payment', cell: (r) => <span className="font-mono text-xs text-indigo-700">{r.receipt_doc || r.receipt_id.slice(0, 10)}</span> },
    { id: 'mode', header: 'Mode', cell: (r) => <StatusBadge status="ACTIVE" label={r.mode || 'BANK'} tone="teal" /> },
    { id: 'target', header: 'Target Bill', cell: (r) => <span className="font-mono text-xs">{r.target_type} · {String(r.target_id).slice(0, 12)}</span> },
    { id: 'amount', header: 'Allocated', align: 'right', cell: (r) => <span className="font-semibold tabular-nums">{formatINR(r.amount || 0)}</span> },
    { id: 'notes', header: 'Notes', cell: (r) => r.notes || '—' },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payment & Cheque Allocation"
        description="Allocate vendor payments and receipts against specific supplier purchase bills."
        breadcrumbs={[{ label: 'Accounts Portal' }, { label: 'Payment Allocation' }]}
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setShowDrawer(true)}>
            Allocate Payment
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total receipts" value={receipts.length} icon={<Split className="w-4 h-4" />} tone="teal" />
        <StatCard label="Allocated entries" value={allocations.length} tone="success" />
        <StatCard label="Total allocated" value={formatINR(allocations.reduce((s, a) => s + Number(a.amount || 0), 0))} />
      </div>

      <DataTable
        data={allocations}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        exportFilename="solecontrol-payment-allocations"
        emptyIcon={<Split className="w-6 h-6" />}
        emptyTitle="No payment allocations yet"
        emptyDescription="Link vendor payments or receipts to open purchase bills."
      />

      <Drawer
        open={showDrawer}
        onClose={() => setShowDrawer(false)}
        title="Allocate Payment to Bill"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowDrawer(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={allocateMutation.isPending}
              onClick={() => {
                if (!receiptId || !targetId || amount <= 0) {
                  toast.error('Select a receipt, target bill, and positive amount')
                  return
                }
                allocateMutation.mutate()
              }}
            >
              Confirm Allocation
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <FormField label="Payment / Receipt" required>
            <select value={receiptId} onChange={(e) => setReceiptId(e.target.value)} className={inputBaseClass}>
              <option value="">Select payment receipt…</option>
              {receipts.map((r: any) => {
                const rem = Math.max(0, Number(r.amount || 0) - Number(r.allocated_amount || 0))
                return (
                  <option key={r.id} value={r.id}>
                    {r.doc_number || r.id.slice(0, 8)} · {r.party_type} · Unallocated: {formatINR(rem)}
                  </option>
                )
              })}
            </select>
          </FormField>
          <FormField label="Supplier Purchase Bill" required>
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)} className={inputBaseClass}>
              <option value="">Select purchase bill…</option>
              {purchases.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.document_number || p.bill_number || p.id.slice(0, 8)} · {p.vendor_name || 'Vendor'} · {formatINR(p.total_amount || 0)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Allocation amount" required>
            <MoneyInput value={amount} onChange={setAmount} />
          </FormField>
          <FormField label="Notes">
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputBaseClass} />
          </FormField>
        </div>
      </Drawer>
    </div>
  )
}
