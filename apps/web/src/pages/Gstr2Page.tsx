import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FileSpreadsheet, Download, CheckCircle2, AlertTriangle, Truck } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import { PageHeader, StatCard, DataTable, StatusBadge, Button, ColumnDef, Card, FilterBar } from '../components/ui'

function defaultPeriod() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function Gstr2Page() {
  const qc = useQueryClient()
  const canPrepare = useAuthStore((s) => s.hasPermission('bank_gst.create'))
  const [period, setPeriod] = useState(defaultPeriod)
  const [purchaseClass, setPurchaseClass] = useState('ALL')
  const [search, setSearch] = useState('')

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['gstr2', period, purchaseClass, search],
    queryFn: () =>
      api.get('/bank-gst/gstr2', { params: { period, purchaseClass, search: search || undefined } }).then((r) => r.data?.data),
  })

  const prepareMutation = useMutation({
    mutationFn: (status: string) => api.post('/bank-gst/gstr2/prepare', { period, status }),
    onSuccess: () => {
      toast.success('GSTR-2 ITC preparation saved')
      qc.invalidateQueries({ queryKey: ['gstr2', period] })
    },
    onError: (e) => toast.error(getApiErrorMessage(e, 'Failed to save GSTR-2 status')),
  })

  const handleExport = async () => {
    try {
      const res = await api.get('/bank-gst/gstr2/export', {
        params: { period, purchaseClass, search: search || undefined },
        responseType: 'blob',
      })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `gstr2-${period}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(getApiErrorMessage(e, 'Export failed'))
    }
  }

  const rows: any[] = data?.rows ?? []
  const summary = data?.summary ?? { billCount: 0, classACount: 0, classBCount: 0, eligibleTaxableValue: 0, totalItc: 0, issueCount: 0 }
  const prepStatus = data?.preparation?.status || 'DRAFT'

  const columns: ColumnDef<any>[] = [
    { id: 'doc', header: 'Doc / Bill No', cell: (r) => <span className="font-mono text-xs font-semibold">{r.document_number || r.bill_number}</span> },
    { id: 'date', header: 'Bill Date', cell: (r) => <span className="text-xs text-slate-600">{formatDateIN(r.bill_date)}</span> },
    { id: 'cls', header: 'Class', cell: (r) => <StatusBadge status={r.purchase_class} /> },
    {
      id: 'vendor',
      header: 'Supplier',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.vendor_name}</p>
          {r.vendor_gstin && <p className="text-[11px] font-mono text-slate-500">{r.vendor_gstin}</p>}
        </div>
      ),
    },
    { id: 'taxable', header: 'Taxable', align: 'right', cell: (r) => <span className="tabular-nums">{formatINR(r.taxable_value)}</span> },
    { id: 'cgst', header: 'CGST ITC', align: 'right', cell: (r) => <span className="tabular-nums">{formatINR(r.cgst)}</span> },
    { id: 'sgst', header: 'SGST ITC', align: 'right', cell: (r) => <span className="tabular-nums">{formatINR(r.sgst)}</span> },
    { id: 'total', header: 'Bill Total', align: 'right', cell: (r) => <span className="font-semibold tabular-nums">{formatINR(r.total_amount)}</span> },
    {
      id: 'issues',
      header: 'Reconciliation',
      cell: (r) =>
        r.issues?.length ? (
          <span className="text-[11px] text-amber-700">{r.issues.join('; ')}</span>
        ) : (
          <span className="text-[11px] text-emerald-700 font-medium">{r.itc_eligible ? 'ITC Eligible' : 'Non-GST (Excluded)'}</span>
        ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="GSTR-2 Input Tax Credit Register"
        description="Reconcile Class A GST purchase bills and supplier GSTINs for eligible input tax credit."
        breadcrumbs={[{ label: 'Finance' }, { label: 'GSTR-2' }]}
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
        <StatCard label={`Bills (A: ${summary.classACount} / B: ${summary.classBCount})`} value={summary.billCount} icon={<Truck className="w-4 h-4" />} />
        <StatCard label="Eligible Taxable" value={formatINR(summary.eligibleTaxableValue)} icon={<FileSpreadsheet className="w-4 h-4" />} />
        <StatCard label="Eligible Input Tax" value={formatINR(summary.totalItc)} icon={<CheckCircle2 className="w-4 h-4" />} />
        <StatCard label={`Reconciliation Alerts (${prepStatus})`} value={summary.issueCount} icon={<AlertTriangle className="w-4 h-4" />} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar search={search} onSearchChange={setSearch} searchPlaceholder="Search purchase doc, bill no., supplier, or GSTIN…" />
        <div className="flex items-center gap-2">
          {['ALL', 'CLASS_A', 'CLASS_B'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setPurchaseClass(c)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${purchaseClass === c ? 'bg-[#193B2D] text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              {c === 'ALL' ? 'All Bills' : c.replace('_', ' ')}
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
        emptyTitle="No purchase bills for this period"
        emptyDescription="Select another month or record purchases to reconcile GSTR-2."
      />
    </div>
  )
}
