import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeftRight, FileCheck } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import {
  PageHeader, StatCard, FilterBar, DataTable, StatusBadge, Button, Drawer,
  FormField, ColumnDef, inputBaseClass,
} from '../components/ui'

export function PurchaseClassificationPage() {
  const qc = useQueryClient()
  const canApprove = useAuthStore((s) => s.hasPermission('purchases.approve'))
  const [classFilter, setClassFilter] = useState('ALL')
  const [search, setSearch] = useState('')
  const [target, setTarget] = useState<any | null>(null)
  const [nextClass, setNextClass] = useState<'CLASS_A' | 'CLASS_B'>('CLASS_A')
  const [reason, setReason] = useState('')

  const { data = [], isLoading, error, refetch } = useQuery({
    queryKey: ['purchases-classification'],
    queryFn: () => api.get('/purchases/classification/list').then((r) => r.data?.data ?? []),
  })

  const rows: any[] = Array.isArray(data) ? data : []
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      const cls = String(r.class || 'CLASS_A').toUpperCase()
      if (classFilter !== 'ALL' && cls !== classFilter) return false
      if (!q) return true
      return (
        String(r.document_number || '').toLowerCase().includes(q) ||
        String(r.bill_number || '').toLowerCase().includes(q) ||
        String(r.vendor_name || '').toLowerCase().includes(q)
      )
    })
  }, [rows, classFilter, search])

  const reclassifyMutation = useMutation({
    mutationFn: () => api.post(`/purchases/${target.id}/reclassify`, { purchaseClass: nextClass, reason: reason.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchases-classification'] })
      qc.invalidateQueries({ queryKey: ['purchases'] })
      toast.success('Purchase bill reclassified')
      setTarget(null)
      setReason('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to reclassify purchase')),
  })

  const classATotal = rows.filter((r) => String(r.class || '').toUpperCase() === 'CLASS_A').reduce((s, r) => s + Number(r.total_amount || 0), 0)
  const classBTotal = rows.filter((r) => String(r.class || '').toUpperCase() === 'CLASS_B').reduce((s, r) => s + Number(r.total_amount || 0), 0)

  const columns: ColumnDef<any>[] = [
    { id: 'doc', header: 'Purchase Doc', cell: (r) => <span className="font-mono text-xs text-indigo-700">{r.document_number || r.id.slice(0, 10)}</span> },
    { id: 'bill', header: 'Supplier Bill', cell: (r) => <span className="font-mono text-xs">{r.bill_number || '—'}</span> },
    { id: 'date', header: 'Bill Date', cell: (r) => formatDateIN(r.bill_date) },
    { id: 'vendor', header: 'Vendor', cell: (r) => <span className="font-medium text-slate-900">{r.vendor_name || '—'}</span> },
    { id: 'tax', header: 'GST', align: 'right', cell: (r) => formatINR(r.tax_amount || 0) },
    { id: 'total', header: 'Total', align: 'right', cell: (r) => <span className="font-semibold tabular-nums">{formatINR(r.total_amount || 0)}</span> },
    {
      id: 'class',
      header: 'Class',
      cell: (r) => (
        <StatusBadge
          status={String(r.class || 'CLASS_A').toUpperCase() === 'CLASS_A' ? 'ACTIVE' : 'PENDING'}
          label={String(r.class || 'CLASS_A').toUpperCase() === 'CLASS_A' ? 'Class A (GST)' : 'Class B (Non-GST)'}
        />
      ),
    },
    {
      id: 'action',
      header: 'Action',
      align: 'right',
      cell: (r) =>
        canApprove ? (
          <Button
            size="sm"
            variant="outline"
            icon={<ArrowLeftRight className="w-3.5 h-3.5" />}
            onClick={() => {
              const cur = String(r.class || 'CLASS_A').toUpperCase()
              setTarget(r)
              setNextClass(cur === 'CLASS_A' ? 'CLASS_B' : 'CLASS_A')
            }}
          >
            Reclassify
          </Button>
        ) : (
          <span className="text-xs text-slate-400">View only</span>
        ),
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchase Class A / Class B Register"
        description="Separate accountable GST bills (Class A) from non-GST bills (Class B) with audited reclassification."
        breadcrumbs={[{ label: 'Accounts Portal' }, { label: 'Classification' }]}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total bills" value={rows.length} icon={<FileCheck className="w-4 h-4" />} tone="teal" />
        <StatCard label="Class A (GST Eligible)" value={formatINR(classATotal)} tone="success" />
        <StatCard label="Class B (Non-GST)" value={formatINR(classBTotal)} tone="warning" />
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search doc no., bill no., or vendor…"
        chips={[
          { key: 'ALL', label: 'All', count: rows.length },
          { key: 'CLASS_A', label: 'Class A (GST)', count: rows.filter((r) => String(r.class).toUpperCase() === 'CLASS_A').length },
          { key: 'CLASS_B', label: 'Class B (Non-GST)', count: rows.filter((r) => String(r.class).toUpperCase() === 'CLASS_B').length },
        ]}
        activeChip={classFilter}
        onChipChange={setClassFilter}
        onReset={() => { setSearch(''); setClassFilter('ALL') }}
      />

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        exportFilename="solecontrol-purchase-classification"
        emptyIcon={<FileCheck className="w-6 h-6" />}
        emptyTitle="No purchase bills found"
        emptyDescription="Purchase bills appear here once recorded."
      />

      <Drawer
        open={!!target}
        onClose={() => setTarget(null)}
        title="Reclassify Purchase Bill"
        subtitle={target ? `${target.document_number || target.id} · ${target.vendor_name || ''}` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              loading={reclassifyMutation.isPending}
              onClick={() => {
                if (!reason.trim()) {
                  toast.error('Enter a reason for audit trail')
                  return
                }
                reclassifyMutation.mutate()
              }}
            >
              Confirm Reclassification
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <FormField label="Target classification">
            <select value={nextClass} onChange={(e) => setNextClass(e.target.value as any)} className={inputBaseClass}>
              <option value="CLASS_A">Class A (GST / Accountable)</option>
              <option value="CLASS_B">Class B (Non-GST)</option>
            </select>
          </FormField>
          <FormField label="Audit reason" required>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Supplier provided GST tax invoice" className={inputBaseClass} />
          </FormField>
        </div>
      </Drawer>
    </div>
  )
}
