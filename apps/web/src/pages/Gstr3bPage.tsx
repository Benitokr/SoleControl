import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Landmark, Download, CheckCircle2, AlertTriangle, Calculator } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import { PageHeader, StatCard, StatusBadge, Button, Card, ErrorState, Skeleton } from '../components/ui'

function defaultPeriod() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function Gstr3bPage() {
  const qc = useQueryClient()
  const canPrepare = useAuthStore((s) => s.hasPermission('bank_gst.create'))
  const [period, setPeriod] = useState(defaultPeriod)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['gstr3b', period],
    queryFn: () => api.get('/bank-gst/gstr3b', { params: { period } }).then((r) => r.data?.data),
  })

  const prepareMutation = useMutation({
    mutationFn: (status: string) => api.post('/bank-gst/gstr3b/prepare', { period, status }),
    onSuccess: () => {
      toast.success('GSTR-3B summary saved')
      qc.invalidateQueries({ queryKey: ['gstr3b', period] })
    },
    onError: (e) => toast.error(getApiErrorMessage(e, 'Failed to save GSTR-3B')),
  })

  const handleExport = async () => {
    try {
      const res = await api.get('/bank-gst/gstr3b/export', { params: { period }, responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `gstr3b-${period}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(getApiErrorMessage(e, 'Export failed'))
    }
  }

  const t = data?.taxLiability ?? {}
  const prepStatus = data?.preparation?.status || 'DRAFT'
  const warnings: string[] = data?.warnings ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title="GSTR-3B Monthly Return Summary"
        description="Consolidated outward tax liability, Class A eligible ITC, and net GST payable."
        breadcrumbs={[{ label: 'Finance' }, { label: 'GSTR-3B' }]}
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

      {error && <ErrorState message={getApiErrorMessage(error)} onRetry={() => refetch()} />}
      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="3.1 Output GST" value={formatINR(data?.outwardSupplies?.totalTax || 0)} icon={<Landmark className="w-4 h-4" />} />
            <StatCard label="4. Eligible ITC" value={formatINR(data?.eligibleItc?.totalItc || 0)} icon={<CheckCircle2 className="w-4 h-4" />} />
            <StatCard label="6.1 Net Tax Payable" value={formatINR(t.netPayable || 0)} icon={<Calculator className="w-4 h-4" />} />
            <StatCard label={`ITC Carry Forward (${prepStatus})`} value={formatINR(t.itcCarryForward || 0)} icon={<AlertTriangle className="w-4 h-4" />} />
          </div>

          {warnings.length > 0 && (
            <Card className="p-4 bg-amber-50 border-amber-200 text-xs text-amber-800 space-y-1">
              <p className="font-semibold">Reconciliation Notices</p>
              {warnings.map((w, i) => (
                <p key={i}>• {w}</p>
              ))}
            </Card>
          )}

          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Tax Head Breakdown ({period})</h2>
              <StatusBadge status={prepStatus} />
            </div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left">Tax Head</th>
                  <th className="px-4 py-2.5 text-right">Outward Liability (3.1)</th>
                  <th className="px-4 py-2.5 text-right">Eligible ITC (4)</th>
                  <th className="px-4 py-2.5 text-right">Net Cash Payable (6.1)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                <tr>
                  <td className="px-4 py-3 font-medium">CGST</td>
                  <td className="px-4 py-3 text-right">{formatINR(t.cgstOutput || 0)}</td>
                  <td className="px-4 py-3 text-right">{formatINR(t.cgstItc || 0)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatINR(t.cgstPayable || 0)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium">SGST</td>
                  <td className="px-4 py-3 text-right">{formatINR(t.sgstOutput || 0)}</td>
                  <td className="px-4 py-3 text-right">{formatINR(t.sgstItc || 0)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatINR(t.sgstPayable || 0)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium">IGST</td>
                  <td className="px-4 py-3 text-right">{formatINR(t.igstOutput || 0)}</td>
                  <td className="px-4 py-3 text-right">{formatINR(t.igstItc || 0)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatINR(t.igstPayable || 0)}</td>
                </tr>
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  )
}
