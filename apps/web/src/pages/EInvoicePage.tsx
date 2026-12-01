import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FileCheck2, Download, ShieldAlert, CheckCircle2, FileCode2 } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import { PageHeader, StatCard, DataTable, StatusBadge, Button, ColumnDef, Card, FilterBar } from '../components/ui'

export function EInvoicePage() {
  const qc = useQueryClient()
  const canPrepare = useAuthStore((s) => s.hasPermission('bank_gst.create'))
  const [status, setStatus] = useState('ALL')
  const [search, setSearch] = useState('')

  const { data: resp, isLoading, error, refetch } = useQuery({
    queryKey: ['e-invoices', status, search],
    queryFn: () => api.get('/bank-gst/e-invoices', { params: { status, search: search || undefined } }).then((r) => r.data),
  })

  const prepareMutation = useMutation({
    mutationFn: (saleId: string) => api.post(`/bank-gst/e-invoices/${saleId}/prepare`, {}),
    onSuccess: () => {
      toast.success('Local NIC e-Invoice payload prepared')
      qc.invalidateQueries({ queryKey: ['e-invoices'] })
    },
    onError: (e) => toast.error(getApiErrorMessage(e, 'e-Invoice validation failed')),
  })

  const downloadPayload = async (saleId: string, docNo: string) => {
    try {
      const res = await api.get(`/bank-gst/e-invoices/${saleId}/payload`)
      const blob = new Blob([JSON.stringify(res.data?.data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `einvoice-${docNo}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(getApiErrorMessage(e, 'Failed to download JSON payload'))
    }
  }

  const rows: any[] = resp?.data ?? []
  const meta = resp?.meta ?? { irpConnected: false, sellerGstin: null, eligibleCount: 0, readyCount: 0 }

  const columns: ColumnDef<any>[] = [
    { id: 'doc', header: 'Invoice No', cell: (r) => <span className="font-mono text-xs font-semibold">{r.document_number}</span> },
    { id: 'date', header: 'Date', cell: (r) => <span className="text-xs text-slate-600">{formatDateIN(r.invoice_date)}</span> },
    {
      id: 'buyer',
      header: 'Buyer & GSTIN',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.customer_name}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.customer_gstin || 'No GSTIN (B2C)'}</p>
        </div>
      ),
    },
    { id: 'total', header: 'Invoice Total', align: 'right', cell: (r) => <span className="font-semibold tabular-nums">{formatINR(r.total_amount)}</span> },
    { id: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.irn_status} /> },
    {
      id: 'checks',
      header: 'Eligibility Checks',
      cell: (r) =>
        r.validation_errors?.length ? (
          <span className="text-[11px] text-amber-700">{r.validation_errors.join('; ')}</span>
        ) : (
          <span className="text-[11px] text-emerald-700 font-medium">Eligible for IRP JSON</span>
        ),
    },
    {
      id: 'actions',
      header: '',
      align: 'right',
      cell: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          {canPrepare && r.eligible && (
            <Button size="sm" variant="primary" onClick={() => prepareMutation.mutate(r.sale_id)} loading={prepareMutation.isPending}>
              Prepare Payload
            </Button>
          )}
          <Button size="sm" variant="outline" icon={<Download className="w-3.5 h-3.5" />} onClick={() => downloadPayload(r.sale_id, r.document_number)}>
            JSON
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="e-Invoice Management (Local IRP Preparation)"
        description="Validate B2B invoices against GSTIN rules and prepare NIC e-Invoice v1.1 JSON payloads."
        breadcrumbs={[{ label: 'Finance' }, { label: 'e-Invoice' }]}
      />

      <Card className="p-3.5 bg-amber-50 border-amber-200 text-xs text-amber-900 flex items-center gap-2.5">
        <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700" />
        <span>
          <strong>IRP Integration Status: Not Connected.</strong> Live government IRN generation requires GSP/NIC IRP credentials in Integrations. Local validation and NIC JSON payload export are active.
        </span>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Invoices" value={rows.length} icon={<FileCheck2 className="w-4 h-4" />} />
        <StatCard label="B2B Eligible" value={meta.eligibleCount} icon={<CheckCircle2 className="w-4 h-4" />} />
        <StatCard label="Payloads Prepared" value={meta.readyCount} icon={<FileCode2 className="w-4 h-4" />} />
        <StatCard label="Seller GSTIN" value={meta.sellerGstin || 'Not Configured'} icon={<ShieldAlert className="w-4 h-4" />} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar search={search} onSearchChange={setSearch} searchPlaceholder="Search invoice number, buyer, or GSTIN…" />
        <div className="flex flex-wrap items-center gap-2">
          {['ALL', 'PENDING', 'PAYLOAD_READY', 'INELIGIBLE'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatus(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${status === st ? 'bg-[#193B2D] text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.sale_id}
        isLoading={isLoading}
        error={error}
        onRetry={() => refetch()}
        emptyTitle="No invoices found"
        emptyDescription="Create sales invoices to validate e-Invoice eligibility."
      />
    </div>
  )
}
