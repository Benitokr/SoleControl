import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, Landmark, Truck, Wallet, IndianRupee } from 'lucide-react'
import { api } from '../../lib/api'
import { formatINR } from '../../lib/format'
import { PageHeader, StatCard, Button, StatusBadge } from '../../components/ui'

export function AccountsPortalDashboardPage() {
  const navigate = useNavigate()

  const { data: pnlData = {} } = useQuery({
    queryKey: ['accounting-pnl'],
    queryFn: () => api.get('/accounting/pl').then((r) => r.data?.data ?? {}),
  })

  const { data: vendorsData = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => api.get('/vendors').then((r) => r.data?.data ?? []),
  })

  const { data: customersData = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: () => api.get('/customers').then((r) => r.data?.data ?? []),
  })

  const { data: capitalData = [] } = useQuery({
    queryKey: ['capital-entries'],
    queryFn: () => api.get('/capital').then((r) => r.data?.data ?? []),
  })

  const vendors: any[] = Array.isArray(vendorsData) ? vendorsData : []
  const customers: any[] = Array.isArray(customersData) ? customersData : []
  const capital: any[] = Array.isArray(capitalData) ? capitalData : []

  const totalPayables = vendors.reduce((s, v) => s + Number(v.balance || 0), 0)
  const totalReceivables = customers.reduce((s, c) => s + Number(c.creditOutstanding ?? c.credit_outstanding ?? 0), 0)
  const pendingCapital = capital.filter((c) => String(c.status || '').toUpperCase() === 'PENDING')

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts & Finance Portal"
        description="Ledgers, operating expenses, vendor payables, bank reconciliation, GST registers, and financial statements."
        breadcrumbs={[{ label: 'Accounts Portal' }, { label: 'Dashboard' }]}
        primaryAction={
          <Button variant="primary" icon={<BookOpen className="w-4 h-4" />} onClick={() => navigate('/accounting')}>
            Open Ledgers & Expenses
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Posted revenue" value={formatINR(pnlData?.totalRevenue || 0)} icon={<IndianRupee className="w-4 h-4" />} tone="success" />
        <StatCard label="Posted expenses" value={formatINR(pnlData?.totalExpenses || 0)} icon={<BookOpen className="w-4 h-4" />} tone="warning" />
        <StatCard label="Vendor payables" value={formatINR(totalPayables)} icon={<Truck className="w-4 h-4" />} tone={totalPayables > 0 ? 'danger' : 'default'} />
        <StatCard label="Customer receivables" value={formatINR(totalReceivables)} icon={<Wallet className="w-4 h-4" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white/75 backdrop-blur-2xl rounded-2xl border border-white/85 ring-1 ring-slate-200/60 shadow-[0_6px_28px_rgba(15,23,42,0.04)] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#1D1D1F]">Finance Operations</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: 'Record Expense / Journal', to: '/accounting', icon: <BookOpen className="w-4 h-4" /> },
              { label: 'Bank CSV & GST', to: '/bank-gst', icon: <Landmark className="w-4 h-4" /> },
              { label: 'Vendor Payments', to: '/vendors', icon: <Truck className="w-4 h-4" /> },
              { label: 'Capital & Drawings', to: '/capital', icon: <Wallet className="w-4 h-4" /> },
            ].map((a) => (
              <button
                key={a.to}
                type="button"
                onClick={() => navigate(a.to)}
                className="p-3 rounded-lg border border-[#E5E7EB] hover:border-[#4338CA] hover:bg-[#EEF2FF]/30 text-left space-y-1.5 transition-colors"
              >
                <span className="text-[#4338CA]">{a.icon}</span>
                <p className="text-xs font-semibold text-[#1D1D1F]">{a.label}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white/75 backdrop-blur-2xl rounded-2xl border border-white/85 ring-1 ring-slate-200/60 shadow-[0_6px_28px_rgba(15,23,42,0.04)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1D1D1F]">Pending Capital Approvals ({pendingCapital.length})</h2>
            <Button size="sm" variant="outline" onClick={() => navigate('/capital')}>
              Review
            </Button>
          </div>
          {pendingCapital.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {pendingCapital.slice(0, 5).map((c: any) => (
                <div key={c.id} className="py-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-900">{c.description || c.type}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums">{formatINR(c.amount || 0)}</span>
                    <StatusBadge status="PENDING" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-4">All capital entries are approved and posted.</p>
          )}
        </div>
      </div>
    </div>
  )
}
