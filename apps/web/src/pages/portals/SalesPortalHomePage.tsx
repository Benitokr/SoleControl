import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ShoppingBag, Receipt, Users, BadgePercent, Search, ArrowRight, IndianRupee } from 'lucide-react'
import { api } from '../../lib/api'
import { formatINR, formatDateIN } from '../../lib/format'
import { useAuthStore } from '../../store/authStore'
import { PageHeader, StatCard, Button, StatusBadge, inputBaseClass } from '../../components/ui'

export function SalesPortalHomePage() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const hasPermission = useAuthStore((s) => s.hasPermission)
  const [skuSearch, setSkuSearch] = useState('')

  const { data: salesData = [], isLoading: loadingSales } = useQuery({
    queryKey: ['sales'],
    queryFn: () => api.get('/sales').then((r) => r.data?.data ?? []),
  })

  const { data: stockData = [], isLoading: loadingStock } = useQuery({
    queryKey: ['inventory-stock'],
    queryFn: () => api.get('/inventory/stock').then((r) => r.data?.data ?? []),
  })

  const { data: offersData = [], isLoading: loadingOffers } = useQuery({
    queryKey: ['offers'],
    queryFn: () => api.get('/offers').then((r) => r.data?.data ?? []),
  })

  const sales: any[] = Array.isArray(salesData) ? salesData : []
  const stock: any[] = Array.isArray(stockData) ? stockData : []
  const activeOffers = (Array.isArray(offersData) ? offersData : []).filter((o: any) => o.isActive !== false)
  const distinctInStockSkus = new Set(
    stock.filter((s) => Number(s.quantity || 0) > 0).map((s) => s.variant_id || s.sku)
  ).size

  const todayStr = new Date().toISOString().slice(0, 10)
  const todaySales = sales.filter(
    (s) =>
      String(s.created_at || s.createdAt || '').startsWith(todayStr) &&
      !['VOID', 'VOIDED', 'CANCELLED'].includes(String(s.status || '').toUpperCase())
  )
  const todayRevenue = todaySales.reduce((acc, s) => {
    const val = Number(s.total_amount ?? s.totalAmount ?? 0)
    return acc + (Number.isFinite(val) ? val : 0)
  }, 0)

  const matchingStock = skuSearch.trim()
    ? stock
        .filter((v) => {
          const q = skuSearch.trim().toLowerCase()
          return (
            String(v.sku || '').toLowerCase().includes(q) ||
            String(v.barcode || '').toLowerCase().includes(q) ||
            String(v.article_name || v.articleName || '').toLowerCase().includes(q)
          )
        })
        .slice(0, 8)
    : []

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user?.name || user?.email || 'Sales Executive'}`}
        description="Sales Executive Portal · Retail counter billing, size lookup, exchanges, and customer service."
        breadcrumbs={[{ label: 'Sales Executive Portal' }, { label: 'Home' }]}
        primaryAction={
          <Button variant="primary" icon={<ShoppingBag className="w-4 h-4" />} onClick={() => navigate('/sales/pos')}>
            Start POS Billing
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Today's bills" value={loadingSales ? '—' : todaySales.length} icon={<Receipt className="w-4 h-4" />} tone="teal" />
        <StatCard label="Today's turnover" value={loadingSales ? '—' : formatINR(todayRevenue)} icon={<IndianRupee className="w-4 h-4" />} tone="success" />
        <StatCard label="Active offers" value={loadingOffers ? '—' : activeOffers.length} icon={<BadgePercent className="w-4 h-4" />} />
        <StatCard label="In-stock SKUs" value={loadingStock ? '—' : distinctInStockSkus} icon={<Users className="w-4 h-4" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white/75 backdrop-blur-2xl rounded-2xl border border-white/85 ring-1 ring-slate-200/60 shadow-[0_6px_28px_rgba(15,23,42,0.04)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#1D1D1F]">Quick Size &amp; Stock Lookup</h2>
              <p className="text-xs text-[#6E6E73]">Scan barcode or type SKU / article name to check available pairs &amp; rack location.</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => navigate('/inventory')}>
              Full Stock View
            </Button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={skuSearch}
              onChange={(e) => setSkuSearch(e.target.value)}
              placeholder="Search SKU, barcode, or footwear article…"
              className={`${inputBaseClass} pl-9 bg-white/90`}
            />
          </div>
          {skuSearch.trim() ? (
            matchingStock.length > 0 ? (
              <div className="divide-y divide-slate-100 border border-slate-200/80 bg-white/85 rounded-xl overflow-hidden">
                {matchingStock.map((v: any, idx: number) => (
                  <div key={v.variant_id || v.id || idx} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-medium text-slate-900">{v.article_name || v.articleName || v.sku}</p>
                      <p className="font-mono text-slate-500">
                        {v.sku} · Size {v.size_label || v.size || '—'} · {v.colour_name || v.colour || '—'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums">{formatINR(v.selling_price ?? v.mrp ?? 0)}</p>
                      <StatusBadge status={Number(v.quantity || 0) > 0 ? 'ACTIVE' : 'INACTIVE'} label={`${v.quantity || 0} pairs`} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-2">No matching footwear variants found.</p>
            )
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              {[
                { label: 'POS / Billing', desc: 'Counter checkout & invoice', to: '/sales/pos', icon: <ShoppingBag className="w-4 h-4" />, perm: 'sales.create' },
                { label: 'Barcode Scanner', desc: 'Scan product or rack tag', to: '/sales/scan', icon: <Search className="w-4 h-4" />, perm: 'sales.view' },
                { label: 'Rack Locator', desc: 'Find shelf & position', to: '/locations', icon: <ArrowRight className="w-4 h-4" />, perm: 'locations.view' },
                { label: 'Returns & Exchanges', desc: 'Process size swaps', to: '/sales', icon: <Receipt className="w-4 h-4" />, perm: 'sales.view' },
                { label: 'Customers & Credit', desc: 'CRM & credit balances', to: '/customers', icon: <Users className="w-4 h-4" />, perm: 'customers.view' },
                { label: 'Offers & Discounts', desc: 'Active store promos', to: '/offers', icon: <BadgePercent className="w-4 h-4" />, perm: 'offers.view' },
              ]
                .filter((q) => hasPermission(q.perm))
                .map((q) => (
                <button
                  key={q.to}
                  type="button"
                  onClick={() => navigate(q.to)}
                  className="p-3.5 rounded-xl bg-white/80 border border-slate-200/70 hover:border-indigo-400 hover:bg-white shadow-2xs text-left space-y-1 transition-all"
                >
                  <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    {q.icon}
                  </div>
                  <p className="text-xs font-semibold text-[#1D1D1F] pt-0.5">{q.label}</p>
                  <p className="text-[11px] text-[#6E6E73]">{q.desc}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white/75 backdrop-blur-2xl rounded-2xl border border-white/85 ring-1 ring-slate-200/60 shadow-[0_6px_28px_rgba(15,23,42,0.04)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1D1D1F]">Recent Counter Bills</h2>
            <button type="button" onClick={() => navigate('/sales')} className="text-xs font-medium text-[#4338CA] inline-flex items-center gap-1 hover:underline">
              All <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {sales.slice(0, 6).length > 0 ? (
            <div className="divide-y divide-slate-100">
              {sales.slice(0, 6).map((s: any, i: number) => (
                <div key={s.id || i} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-mono font-medium text-indigo-700">{s.document_number || s.docNumber || String(s.id).slice(0, 10)}</p>
                    <p className="text-slate-500">{formatDateIN(s.created_at || s.createdAt)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{formatINR(s.total_amount ?? s.totalAmount ?? 0)}</p>
                    <StatusBadge status={s.status || 'COMPLETED'} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No invoices recorded today.</p>
          )}
        </div>
      </div>
    </div>
  )
}
