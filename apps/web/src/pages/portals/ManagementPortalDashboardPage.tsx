import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BarChart3, TrendingUp, Boxes, AlertTriangle, ScrollText } from 'lucide-react'
import { api } from '../../lib/api'
import { formatINR } from '../../lib/format'
import { PageHeader, StatCard, Button } from '../../components/ui'

export function ManagementPortalDashboardPage() {
  const navigate = useNavigate()

  const { data: kpis = {} } = useQuery({
    queryKey: ['dashboard-kpis', '30d'],
    queryFn: () => api.get('/dashboard/kpis?period=30d').then((r) => r.data?.data ?? {}),
  })

  const { data: insightsData = [] } = useQuery({
    queryKey: ['dashboard-insights'],
    queryFn: () => api.get('/dashboard/insights').then((r) => r.data?.data ?? []),
  })

  const insights: any[] = Array.isArray(insightsData) ? insightsData : []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Management Executive Portal"
        description="Store performance, footwear margin insights, ageing alerts, and executive reports."
        breadcrumbs={[{ label: 'Management Portal' }, { label: 'Overview' }]}
        primaryAction={
          <Button variant="primary" icon={<BarChart3 className="w-4 h-4" />} onClick={() => navigate('/reports')}>
            Reports & Exports
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="30-day revenue" value={formatINR(kpis.revenue ?? kpis.todaySales ?? 0)} icon={<TrendingUp className="w-4 h-4" />} tone="success" />
        <StatCard label="Stock pairs" value={kpis.totalStockUnits ?? 0} icon={<Boxes className="w-4 h-4" />} tone="teal" />
        <StatCard label="Low stock SKUs" value={kpis.lowStockCount ?? 0} icon={<AlertTriangle className="w-4 h-4" />} tone="warning" />
        <StatCard label="Active insights" value={insights.length} icon={<ScrollText className="w-4 h-4" />} />
      </div>

      <div className="bg-white/75 backdrop-blur-2xl rounded-2xl border border-white/85 ring-1 ring-slate-200/60 shadow-[0_6px_28px_rgba(15,23,42,0.04)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#1D1D1F]">Automated Store Insights</h2>
          <Button size="sm" variant="outline" onClick={() => navigate('/insights')}>
            View All Insights
          </Button>
        </div>
        {insights.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {insights.slice(0, 6).map((ins: any, i: number) => (
              <div key={i} className="py-2.5 flex items-center justify-between text-xs gap-4">
                <div>
                  <p className="font-semibold text-slate-900">{ins.title || ins.type}</p>
                  <p className="text-slate-600">{ins.message || ins.description}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 py-3">No exception alerts triggered for the current period.</p>
        )}
      </div>
    </div>
  )
}
