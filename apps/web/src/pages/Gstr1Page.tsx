import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FileSpreadsheet, Download, CheckCircle2, AlertTriangle, Receipt } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import { PageHeader, StatCard, DataTable, StatusBadge, Button, ColumnDef, Card, FilterBar } from '../components/ui'

function defaultPeriod() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function Gstr1Page() {
  const qc = useQueryClient()
  const canPrepare = useAuthStore((s) => s.hasPermission('bank_gst.create'))
  const [period, setPeriod] = useState(defaultPeriod)
  const [category, setCategory] = useState('ALL')
  const [search, setSearch] = useState('')

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['gstr1', period, category, search],
    queryFn: () =>
      api.get('/bank-gst/gstr1', { params: { period, category, search: search || undefined } }).then((r) => r.data?.data),
  })

  const prepareMutation = useMutation({
    mutationFn: (status: string) => api.post('/bank-gst/gstr1/prepare', { period, status }),
    onSuccess: () => {
      toast.success('GSTR-1 preparation status saved')
      qc.invalidateQueries({ queryKey: ['gstr1', period] })
    },
    onError: (e) => toast.error(getApiErrorMessage(e, 'Failed to save GSTR-1 status')),
  })

  const handleExport = async () => {
    try {
      const res = await api.get('/bank-gst/gstr1/export', {
        params: { period, category, search: search || undefined },
        responseType: 'blob',
      })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `gstr1-${period}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(getApiErrorMessage(e, 'Export failed'))
    }
  }

  const rows: any[] = data?.rows ?? []
  const summary = data?.summary ?? { invoiceCount: 0, b2bCount: 0, b2cCount: 0, taxableValue: 0, totalTax: 0, issueCount: 0 }
  const prepStatus = data?.preparation?.status || 'DRAFT'

  const columns: ColumnDef<any>[] = [
    { id: 'doc', header: 'Invoice No', cell: (r) => <span className="font-mono text-xs font-semibold">{r.document_number}</span> },
    { id: 'date', header: 'Date', cell: (r) => <span className="text-xs text-slate-600">{formatDateIN(r.invoice_date)}</span> },
    { id: 'cat', header: 'Type', cell: (r) => <StatusBadge status={r.category} /> },
    {
      id: 'cust',
      header: 'Customer',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.customer_name}</p>
          {r.customer_gstin && <p className="text-[11px] font-mono text-slate-500">{r.customer_gstin}</p>}
        </div>
      ),
    },
    { id: 'taxable', header: 'Taxable', align: 'right', cell: (r) => <span className="tabular-nums">{formatINR(r.taxable_value)}</span> },
    { id: 'cgst', header: 'CGST', align: 'right', cell: (r) => <span className="tabular-nums">{formatINR(r.cgst)}</span> },
    { id: 'sgst', header: 'SGST', align: 'right', cell: (r) => <span className="tabular-nums">{formatINR(r.sgst)}</span> },
    { id: 'total', header: 'Total', align: 'right', cell: (r) => <span className="font-semibold tabular-nums">{formatINR(r.total_amount)}</span> },
    {
      id: 'issues',
      header: 'Checks',
      cell: (r) =>
        r.issues?.length ? (
          <span className="text-[11px] text-amber-700">{r.issues.join('; ')}</span>
        ) : (
          <span className="text-[11px] text-emerald-700 font-medium">Valid</span>
        ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="GSTR-1 Outward Supplies"
        description="Prepare and validate monthly B2B and B2C outward sales registers from live invoices."
        breadcrumbs={[{ label: 'Finance' }, { label: 'GSTR-1' }]}
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg" />
            <Button variant="outline" icon={<Download className="w-4 h-4" />} onClick={handleExport}>
              Export CSV
            </Button>
            {canPrepare && (
              <Button variant="primary" icon={<CheckCircle2 className="w-4 h-4" />} onClick={() => prepareMutation.mutate('READY')} loading={prepareMutation.isPending}>
                Mark Ready
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label={`Invoices (B2B ${summary.b2bCount} / B2C ${summary.b2cCount})`} value={summary.invoiceCount} icon={<Receipt className="w-4 h-4" />} />
        <StatCard label="Taxable Value" value={formatINR(summary.taxableValue)} icon={<FileSpreadsheet className="w-4 h-4" />} />
        <StatCard label="Output GST" value={formatINR(summary.totalTax)} icon={<CheckCircle2 className="w-4 h-4" />} />
        <StatCard label={`Validation Alerts (${prepStatus})`} value={summary.issueCount} icon={<AlertTriangle className="w-4 h-4" />} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar search={search} onSearchChange={setSearch} searchPlaceholder="Search invoice number, customer, or GSTIN…" />
        <div className="flex items-center gap-2">
          {['ALL', 'B2B', 'B2C'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${category === c ? 'bg-[#193B2D] text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              {c}
            </button>
          ))}
          <Card className="px-2.5 py-1 flex items-center gap-1.5 text-xs">
            <span className="text-slate-500">Status:</span>
            <StatusBadge status={prepStatus} />
          </Card>
        </div>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        error={error}
        onRetry={() => refetch()}
        emptyTitle="No outward invoices for this period"
        emptyDescription="Select another month or record POS sales to populate GSTR-1."
      />
    </div>
  )
}
