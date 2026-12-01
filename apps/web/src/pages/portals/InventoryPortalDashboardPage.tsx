import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Boxes, AlertTriangle, PackageX, ArrowLeftRight, Warehouse, ReceiptText } from 'lucide-react'
import { api } from '../../lib/api'
import { PageHeader, StatCard, Button, StatusBadge } from '../../components/ui'

export function InventoryPortalDashboardPage() {
  const navigate = useNavigate()

  const { data: stockData = [] } = useQuery({
    queryKey: ['inventory-stock'],
    queryFn: () => api.get('/inventory/stock').then((r) => r.data?.data ?? []),
  })

  const { data: transfersData = [] } = useQuery({
    queryKey: ['transfers'],
    queryFn: () => api.get('/transfers').then((r) => r.data?.data ?? []),
  })

  const { data: damageData = [] } = useQuery({
    queryKey: ['damages'],
    queryFn: () => api.get('/damages').then((r) => r.data?.data ?? []),
  })

  const stock: any[] = Array.isArray(stockData) ? stockData : []
  const transfers: any[] = Array.isArray(transfersData) ? transfersData : []
  const damages: any[] = Array.isArray(damageData) ? damageData : []

  const totalUnits = stock.reduce((s, r) => s + Number(r.quantity || 0), 0)
  const lowStock = stock.filter((r) => Number(r.quantity || 0) > 0 && Number(r.quantity || 0) <= 5)
  const inTransit = transfers.filter((t) => String(t.status || '').toUpperCase() === 'DISPATCHED').length
  const pendingDamage = damages.filter((d) => String(d.status || '').toUpperCase() === 'REPORTED').length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory & Warehouse Portal"
        description="Stock balances, inward receiving, rack locations, barcode labels, transfers, and damage control."
        breadcrumbs={[{ label: 'Inventory Portal' }, { label: 'Dashboard' }]}
        primaryAction={
          <Button variant="primary" icon={<ReceiptText className="w-4 h-4" />} onClick={() => navigate('/purchases/new')}>
            New Inward Purchase
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total pairs on hand" value={totalUnits} icon={<Boxes className="w-4 h-4" />} tone="teal" />
        <StatCard label="Low-stock SKUs (≤5)" value={lowStock.length} icon={<AlertTriangle className="w-4 h-4" />} tone={lowStock.length > 0 ? 'warning' : 'default'} />
        <StatCard label="In-transit transfers" value={inTransit} icon={<ArrowLeftRight className="w-4 h-4" />} />
        <StatCard label="Reported damages" value={pendingDamage} icon={<PackageX className="w-4 h-4" />} tone={pendingDamage > 0 ? 'danger' : 'default'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white/75 backdrop-blur-2xl rounded-2xl border border-white/85 ring-1 ring-slate-200/60 shadow-[0_6px_28px_rgba(15,23,42,0.04)] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#1D1D1F]">Warehouse Quick Actions</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: 'Stock & Audits', to: '/inventory' },
              { label: 'Rack Store Map', to: '/locations' },
              { label: 'Print Barcodes', to: '/barcodes' },
              { label: 'Display Stock', to: '/display' },
              { label: 'Stock Transfers', to: '/transfers' },
              { label: 'Ageing & Clearance', to: '/ageing' },
              { label: 'Damaged Goods', to: '/damage' },
              { label: 'Footwear Masters', to: '/masters' },
            ].map((a) => (
              <button
                key={a.to}
                type="button"
                onClick={() => navigate(a.to)}
                className="p-3 rounded-lg border border-[#E5E7EB] hover:border-[#4338CA] hover:bg-[#EEF2FF]/30 text-left text-xs font-semibold text-[#1D1D1F] flex items-center gap-2 transition-colors"
              >
                <Warehouse className="w-3.5 h-3.5 text-[#4338CA] shrink-0" />
                <span className="truncate">{a.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 bg-white/75 backdrop-blur-2xl rounded-2xl border border-white/85 ring-1 ring-slate-200/60 shadow-[0_6px_28px_rgba(15,23,42,0.04)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1D1D1F]">Low-Stock SKUs Requiring Replenishment</h2>
            <Button size="sm" variant="outline" onClick={() => navigate('/inventory')}>
              Open Stock Ledger
            </Button>
          </div>
          {lowStock.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {lowStock.slice(0, 8).map((item: any, idx: number) => (
                <div key={item.variant_id || item.id || idx} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-900">{item.article_name || item.articleName || item.sku}</p>
                    <p className="font-mono text-slate-500">{item.sku} · {item.location_name || 'Warehouse'}</p>
                  </div>
                  <StatusBadge status="PENDING" label={`${item.quantity} pairs left`} tone="warning" />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-4">No low-stock SKUs right now.</p>
          )}
        </div>
      </div>
    </div>
  )
}
