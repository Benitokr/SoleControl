import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell,
} from 'recharts'
import {
  TrendingUp, Receipt, Boxes, AlertTriangle, ShoppingBag, Truck,
  HeartHandshake, Percent, ArrowRight, RefreshCw, Plus, PackageCheck,
  ArrowUpRight, Layers, Users, BarChart3, Clock,
} from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, formatNumberIN, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import {
  StatusBadge, Button, SearchableCombobox,
  Card, CardHeader, CardTitle, CardDescription, CardContent,
  StatCardsSkeleton, ErrorState, EmptyState,
} from '../components/ui'

const CHART_COLORS = ['#0D9488', '#0284C7', '#D97706', '#059669', '#64748B']

const PERIOD_LABELS: Record<'today' | '7d' | '30d', string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
}

function formatCompactINR(v: number): string {
  if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`
  if (v >= 1000) return `₹${(v / 1000).toFixed(1)}k`
  return `₹${Math.round(v)}`
}

function SalesTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload
  return (
    <div className="bg-slate-900 text-white rounded-lg px-3 py-2 shadow-lg border border-slate-800 text-xs space-y-0.5">
      <p className="text-slate-400 font-medium">{label}</p>
      <p className="text-sm font-semibold tabular-nums">{formatINR(row?.amount ?? 0)}</p>
      {row?.bills !== undefined && (
        <p className="text-[11px] text-teal-300 tabular-nums">
          {formatNumberIN(row.bills)} {Number(row.bills) === 1 ? 'bill' : 'bills'}
        </p>
      )}
    </div>
  )
}

interface KpiTileProps {
  label: string
  value: string
  subtext: string
  icon: React.ReactNode
  accent?: 'teal' | 'emerald' | 'amber' | 'rose' | 'slate'
  onClick?: () => void
}

function KpiTile({ label, value, subtext, icon, accent = 'slate', onClick }: KpiTileProps) {
  const iconStyles: Record<string, string> = {
    teal: 'bg-teal-50 text-teal-700 ring-1 ring-teal-200/70',
    emerald: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70',
    amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/70',
    rose: 'bg-red-50 text-red-600 ring-1 ring-red-200/70',
    slate: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200/70',
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full h-full text-left bg-white rounded-xl border border-slate-200/90 shadow-card p-4 flex flex-col justify-between gap-3 hover:border-slate-300 hover:shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 leading-tight">
          {label}
        </span>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconStyles[accent]}`}>
          {icon}
        </span>
      </div>
      <div>
        <p className="text-xl font-semibold text-slate-900 tabular-nums tracking-tight">
          {value}
        </p>
        <div className="mt-1.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-1 text-xs text-slate-500">
          <span className="truncate">{subtext}</span>
          <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-teal-600 shrink-0 transition-colors" />
        </div>
      </div>
    </button>
  )
}

export function DashboardPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user, hasPermission } = useAuthStore()
  const [period, setPeriod] = useState<'today' | '7d' | '30d'>('today')
  const [storeId, setStoreId] = useState('ALL')

  const {
    data: kpisData,
    isLoading: loadingKpis,
    isFetching: fetchingKpis,
    error: kpisError,
    refetch,
  } = useQuery({
    queryKey: ['dashboard', 'kpis', period, storeId],
    queryFn: () =>
      api.get('/dashboard/kpis', { params: { period, storeId } }).then((r) => r.data?.data ?? {}),
  })

  const { data: analyticsData } = useQuery({
    queryKey: ['dashboard', 'analytics', period, storeId],
    queryFn: () =>
      api.get('/dashboard/analytics', { params: { period, storeId } }).then((r) => r.data?.data ?? {}),
  })

  const { data: recentSalesData } = useQuery({
    queryKey: ['dashboard', 'recent-sales', storeId],
    queryFn: () =>
      api.get('/dashboard/recent-sales', { params: { storeId } }).then((r) => r.data?.data ?? []),
  })

  const { data: insightsData } = useQuery({
    queryKey: ['dashboard', 'insights'],
    queryFn: () => api.get('/dashboard/insights').then((r) => r.data?.data ?? []),
  })

  const { data: storesData } = useQuery({
    queryKey: ['stores'],
    queryFn: () => api.get('/company/stores').then((r) => r.data?.data ?? []),
  })

  const kpis = kpisData || {}
  const analytics = analyticsData || {}
  const recentSales: any[] = Array.isArray(recentSalesData) ? recentSalesData : []
  const insights: any[] = Array.isArray(insightsData) ? insightsData : []
  const stores: any[] = Array.isArray(storesData) ? storesData : []
  const recentPurchases: any[] = Array.isArray(kpis.recentPurchases) ? kpis.recentPurchases : []

  const periodSales = Number(kpis.todaySales ?? 0)
  const periodBills = Number(kpis.todayTransactions ?? 0)
  const avgBill = Number(kpis.averageBillValue ?? (periodBills > 0 ? periodSales / periodBills : 0))

  const totalStock = Number(kpis.totalStock ?? 0)
  const availableStock = Number(kpis.availableStock ?? 0)
  const displayStock = Number(kpis.displayStock ?? 0)
  const damagedStock = Number(kpis.damagedStock ?? 0)
  const lowStockCount = Number(kpis.lowStockCount ?? 0)
  const outOfStockCount = Number(kpis.outOfStockCount ?? 0)
  const activeSkusCount = Number(kpis.activeSkusCount ?? 0)
  const pendingPurchases = Number(kpis.pendingPurchases ?? 0)
  const pendingPoCount = Number(kpis.pendingPoCount ?? 0)
  const vendorOutstanding = Number(kpis.vendorOutstanding ?? 0)
  const customerOutstanding = Number(kpis.customerOutstanding ?? 0)

  const trendData: any[] = Array.isArray(analytics.salesTrend7d) ? analytics.salesTrend7d : []
  const paymentSplit: any[] = Array.isArray(analytics.paymentModeSplit)
    ? analytics.paymentModeSplit
    : []
  const totalPayments = paymentSplit.reduce((s, p) => s + Number(p.amount || 0), 0)

  const firstName = user?.name?.trim()?.split(/\s+/)[0]
  const greetingText = firstName
    ? `Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${firstName}`
    : 'Business Overview'

  const handleRefreshAll = () => {
    qc.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const availPct = totalStock > 0 ? Math.round((availableStock / totalStock) * 100) : 0
  const dispPct = totalStock > 0 ? Math.round((displayStock / totalStock) * 100) : 0
  const dmgPct = totalStock > 0 ? Math.max(0, 100 - availPct - dispPct) : 0

  const hasAlerts =
    insights.length > 0 ||
    lowStockCount > 0 ||
    outOfStockCount > 0 ||
    pendingPurchases > 0 ||
    vendorOutstanding > 0 ||
    customerOutstanding > 0

  return (
    <div className="space-y-6">
      {/* 1. Executive Dashboard Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between pb-5 border-b border-slate-200/90">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
              {greetingText}
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200/70 text-[11px] font-medium">
              <Clock className="w-3 h-3" />
              {PERIOD_LABELS[period]}
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Executive retail intelligence across sales, footwear stock, purchasing, and payables.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {stores.length > 1 && (
            <div className="w-44">
              <SearchableCombobox
                options={[
                  { value: 'ALL', label: 'All stores' },
                  ...stores.map((s) => ({ value: s.id, label: s.name })),
                ]}
                value={storeId}
                onChange={setStoreId}
              />
            </div>
          )}

          <div
            role="group"
            aria-label="Date period"
            className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200/80"
          >
            {(
              [
                ['today', 'Today'],
                ['7d', '7 days'],
                ['30d', '30 days'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPeriod(k)}
                className={
                  period === k
                    ? 'px-3 py-1.5 rounded-md text-xs font-semibold bg-white text-slate-900 shadow-xs'
                    : 'px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900'
                }
              >
                {lbl}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            loading={fetchingKpis}
            aria-label="Refresh dashboard"
            icon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>

          {hasPermission('purchases.create') && (
            <Button
              variant="outline"
              size="md"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => navigate('/purchases/new')}
            >
              New Purchase
            </Button>
          )}
          {hasPermission('sales.create') && (
            <Button
              variant="primary"
              size="md"
              icon={<ShoppingBag className="w-4 h-4" />}
              onClick={() => navigate('/sales/pos')}
            >
              New Sale
            </Button>
          )}
        </div>
      </div>

      {/* 2. Quick Actions Command Strip */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
          Quick jump
        </span>
        {hasPermission('masters.create') && (
          <button
            type="button"
            onClick={() => navigate('/masters/articles/new')}
            className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:border-teal-300 hover:text-teal-700 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-teal-600" />
            Add Article
          </button>
        )}
        {hasPermission('inventory.view') && (
          <button
            type="button"
            onClick={() => navigate('/inventory')}
            className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:border-teal-300 hover:text-teal-700 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            Inventory Stock
          </button>
        )}
        {hasPermission('customers.view') && (
          <button
            type="button"
            onClick={() => navigate('/customers')}
            className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:border-teal-300 hover:text-teal-700 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Users className="w-3.5 h-3.5 text-slate-500" />
            Customers
          </button>
        )}
        {hasPermission('reports.view') && (
          <button
            type="button"
            onClick={() => navigate('/reports')}
            className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:border-teal-300 hover:text-teal-700 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <BarChart3 className="w-3.5 h-3.5 text-slate-500" />
            Reports &amp; Exports
          </button>
        )}
      </div>

      {/* 3. KPI Overview Strip (6 Cards) */}
      {loadingKpis ? (
        <StatCardsSkeleton count={6} />
      ) : kpisError ? (
        <ErrorState
          title="Could not load dashboard metrics"
          message={getApiErrorMessage(kpisError)}
          onRetry={() => refetch()}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <KpiTile
            label={`${PERIOD_LABELS[period]} Sales`}
            value={formatINR(periodSales)}
            subtext={`${formatNumberIN(periodBills)} completed ${periodBills === 1 ? 'bill' : 'bills'}`}
            icon={<TrendingUp className="w-4 h-4" />}
            accent="teal"
            onClick={() => navigate('/sales')}
          />
          <KpiTile
            label="Avg Bill Value"
            value={formatINR(avgBill)}
            subtext={periodBills > 0 ? `${PERIOD_LABELS[period]} ticket average` : 'No bills in period'}
            icon={<Receipt className="w-4 h-4" />}
            accent="slate"
            onClick={() => navigate('/sales')}
          />
          <KpiTile
            label="Available Stock"
            value={`${formatNumberIN(availableStock)} prs`}
            subtext={`${formatNumberIN(totalStock)} total · ${formatNumberIN(activeSkusCount)} SKUs`}
            icon={<Boxes className="w-4 h-4" />}
            accent="emerald"
            onClick={() => navigate('/inventory')}
          />
          <KpiTile
            label="Stock Valuation"
            value={formatINR(kpis.inventoryValuation ?? 0)}
            subtext={`MRP margin: ${Number(kpis.grossMarginPct ?? 0).toFixed(1)}%`}
            icon={<Percent className="w-4 h-4" />}
            accent="slate"
            onClick={() => navigate('/reports')}
          />
          <KpiTile
            label="Vendor Payables"
            value={formatINR(vendorOutstanding)}
            subtext={
              pendingPurchases > 0 || pendingPoCount > 0
                ? `${pendingPurchases} drafts · ${pendingPoCount} open POs`
                : 'Supplier dues'
            }
            icon={<Truck className="w-4 h-4" />}
            accent={vendorOutstanding > 0 ? 'rose' : 'slate'}
            onClick={() => navigate('/vendors')}
          />
          <KpiTile
            label="Receivables"
            value={formatINR(customerOutstanding)}
            subtext="Customer credit due"
            icon={<HeartHandshake className="w-4 h-4" />}
            accent={customerOutstanding > 0 ? 'amber' : 'slate'}
            onClick={() => navigate('/customers')}
          />
        </div>
      )}

      {/* 4. Sales Analytics & Inventory Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>Sales Performance</CardTitle>
              <CardDescription>
                {period === '30d' ? 'Daily gross retail turnover · Last 30 days' : 'Daily gross retail turnover · Last 7 days'}
              </CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline inline-flex items-center gap-1"
            >
              Sales report <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </CardHeader>
          <CardContent>
            {!trendData.some((d) => Number(d.amount || 0) > 0) ? (
              <EmptyState
                icon={<TrendingUp className="w-5 h-5" />}
                title="No sales recorded in this timeframe"
                description="Complete POS invoices to track daily footwear turnover and bill volume."
                action={
                  hasPermission('sales.create') ? (
                    <Button size="sm" variant="primary" onClick={() => navigate('/sales/pos')}>
                      Create POS Sale
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="salesTealFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0D9488" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#0D9488" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="#F1F5F9" />
                    <XAxis
                      dataKey="date"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      dy={6}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickFormatter={formatCompactINR}
                      width={52}
                    />
                    <Tooltip content={<SalesTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="amount"
                      stroke="#0D9488"
                      fill="url(#salesTealFill)"
                      strokeWidth={2}
                      activeDot={{ r: 4, fill: '#0D9488', stroke: '#FFFFFF', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4 flex flex-col">
          <CardHeader>
            <div>
              <CardTitle>Inventory Health</CardTitle>
              <CardDescription>Stock distribution across store</CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/inventory')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline inline-flex items-center gap-1"
            >
              View stock <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Total On Hand
                  </p>
                  <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-0.5">
                    {formatNumberIN(totalStock)} <span className="text-sm font-normal text-slate-500">pairs</span>
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium tabular-nums">
                  {formatNumberIN(activeSkusCount)} active SKUs
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex gap-px">
                {totalStock > 0 && (
                  <>
                    <div
                      className="bg-teal-600 h-full"
                      style={{ width: `${availPct}%` }}
                      title={`Available: ${availableStock}`}
                    />
                    <div
                      className="bg-sky-500 h-full"
                      style={{ width: `${dispPct}%` }}
                      title={`Display: ${displayStock}`}
                    />
                    <div
                      className="bg-red-500 h-full"
                      style={{ width: `${dmgPct}%` }}
                      title={`Damaged: ${damagedStock}`}
                    />
                  </>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="rounded-lg bg-slate-50 border border-slate-100 p-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-teal-600 shrink-0" />
                    Available
                  </div>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                    {formatNumberIN(availableStock)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-100 p-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />
                    Display
                  </div>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                    {formatNumberIN(displayStock)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-100 p-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                    Damaged
                  </div>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                    {formatNumberIN(damagedStock)}
                  </p>
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-100 border-t border-slate-100 text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-600">Low stock SKUs (≤5 pairs)</span>
                <button
                  type="button"
                  onClick={() => navigate('/inventory?filter=LOW')}
                  className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 font-semibold tabular-nums hover:bg-amber-100"
                >
                  {formatNumberIN(lowStockCount)}
                </button>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-600">Out-of-stock SKUs</span>
                <button
                  type="button"
                  onClick={() => navigate('/inventory')}
                  className="px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200/80 font-semibold tabular-nums hover:bg-red-100"
                >
                  {formatNumberIN(outOfStockCount)}
                </button>
              </div>
              <div className="pt-2.5 flex items-center justify-between">
                <span className="text-slate-600">Retail MRP value</span>
                <span className="font-semibold text-sm tabular-nums text-slate-900">
                  {formatINR(kpis.inventoryMrpValue ?? 0)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 5. Operational Alerts + Purchasing & Payables */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Attention Required</CardTitle>
              <CardDescription>Operational priorities computed from live store data</CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline inline-flex items-center gap-1"
            >
              All alerts <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </CardHeader>
          <CardContent>
            {!hasAlerts ? (
              <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/80 px-4 py-4 flex items-center gap-3 text-sm text-emerald-800">
                <PackageCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>All clear — no low stock alerts, draft bills, or overdue balances.</span>
              </div>
            ) : (
              <div className="space-y-2">
                {lowStockCount > 0 && (
                  <div className="p-3 rounded-lg bg-white border border-slate-200 border-l-2 border-l-amber-500 flex items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">Low stock alert</p>
                        <p className="text-xs text-slate-500 truncate">
                          {formatNumberIN(lowStockCount)} stock {lowStockCount === 1 ? 'position' : 'positions'} at ≤5 pairs
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => navigate('/inventory?filter=LOW')}>
                      Restock
                    </Button>
                  </div>
                )}
                {outOfStockCount > 0 && (
                  <div className="p-3 rounded-lg bg-white border border-slate-200 border-l-2 border-l-red-500 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">Out-of-stock SKUs</p>
                      <p className="text-xs text-slate-500 truncate">
                        {formatNumberIN(outOfStockCount)} active footwear SKUs have 0 stock
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => navigate('/purchases/new')}>
                      Order
                    </Button>
                  </div>
                )}
                {pendingPurchases > 0 && (
                  <div className="p-3 rounded-lg bg-white border border-slate-200 border-l-2 border-l-teal-500 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">Draft purchase bills</p>
                      <p className="text-xs text-slate-500 truncate">
                        {formatNumberIN(pendingPurchases)} {pendingPurchases === 1 ? 'bill' : 'bills'} awaiting goods inward
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => navigate('/purchases')}>
                      Finalise
                    </Button>
                  </div>
                )}
                {vendorOutstanding > 0 && (
                  <div className="p-3 rounded-lg bg-white border border-slate-200 border-l-2 border-l-slate-400 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">Supplier payables due</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Total outstanding: <span className="font-semibold text-slate-700">{formatINR(vendorOutstanding)}</span>
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => navigate('/vendors')}>
                      Payables
                    </Button>
                  </div>
                )}
                {customerOutstanding > 0 && (
                  <div className="p-3 rounded-lg bg-white border border-slate-200 border-l-2 border-l-amber-500 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">Customer credit due</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Receivable balance: <span className="font-semibold text-slate-700">{formatINR(customerOutstanding)}</span>
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => navigate('/customers')}>
                      Collect
                    </Button>
                  </div>
                )}
                {insights
                  .filter((ins) => ins.id !== 'ins-low-stock' && ins.id !== 'ins-draft-pur')
                  .slice(0, 2)
                  .map((ins: any, i: number) => (
                    <div
                      key={ins.id || i}
                      className="p-3 rounded-lg bg-white border border-slate-200 border-l-2 border-l-sky-500 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{ins.title}</p>
                        <p className="text-xs text-slate-500 truncate">{ins.message}</p>
                      </div>
                      {ins.actionRoute && (
                        <Button size="sm" variant="outline" onClick={() => navigate(ins.actionRoute)}>
                          {ins.actionText || 'View'}
                        </Button>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Purchasing &amp; Payables</CardTitle>
              <CardDescription>Recent supplier bills &amp; open purchase orders</CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/purchases')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline inline-flex items-center gap-1"
            >
              All purchases <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2.5 flex items-center justify-between">
                <span className="text-xs text-slate-500">Draft Bills</span>
                <span className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatNumberIN(pendingPurchases)}
                </span>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2.5 flex items-center justify-between">
                <span className="text-xs text-slate-500">Open POs</span>
                <span className="text-sm font-semibold text-slate-900 tabular-nums">
                  {formatNumberIN(pendingPoCount)}
                </span>
              </div>
            </div>

            {recentPurchases.length === 0 ? (
              <EmptyState
                title="No purchase bills yet"
                description="Create a purchase bill to inward footwear stock and update vendor payables."
                action={
                  hasPermission('purchases.create') ? (
                    <Button size="sm" variant="primary" onClick={() => navigate('/purchases/new')}>
                      New Purchase Bill
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {recentPurchases.map((p: any, idx: number) => (
                  <div
                    key={p.id || idx}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-medium text-teal-700">
                          {p.document_number || p.bill_number || String(p.id).slice(0, 10)}
                        </span>
                        <span className="text-slate-800 font-medium truncate">
                          {p.vendor_name || 'Supplier'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Bill {p.bill_number || '—'} · {formatDateIN(p.bill_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <StatusBadge status={p.status || 'DRAFT'} />
                      <span className="font-semibold tabular-nums text-slate-900">
                        {formatINR(p.total_amount ?? 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 6. Recent Sales Invoices & Payment Mode Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>Recent Sales Invoices</CardTitle>
              <CardDescription>Latest settled POS bills</CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/sales')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline inline-flex items-center gap-1"
            >
              All sales <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </CardHeader>
          <CardContent>
            {recentSales.length === 0 ? (
              <EmptyState
                title="No sales invoices yet"
                description="Completed POS bills will appear here with customer and payment status."
                action={
                  hasPermission('sales.create') ? (
                    <Button size="sm" variant="primary" onClick={() => navigate('/sales/pos')}>
                      Open POS Billing
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="overflow-x-auto -mx-5 px-5">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 pl-3 pr-3 rounded-tl-lg">Invoice</th>
                      <th className="py-2.5 pr-3">Customer</th>
                      <th className="py-2.5 pr-3">Date</th>
                      <th className="py-2.5 pr-3">Status</th>
                      <th className="py-2.5 pl-3 pr-3 text-right rounded-tr-lg">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentSales.slice(0, 6).map((s: any, idx: number) => (
                      <tr key={s.id || idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 pl-3 pr-3 font-mono text-xs font-medium text-teal-700 whitespace-nowrap">
                          {s.document_number || s.docNumber || String(s.id).slice(0, 10)}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-800 font-medium truncate max-w-[180px]">
                          {s.customer_name || s.customer?.name || 'Walk-in'}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-500 whitespace-nowrap">
                          {formatDateIN(s.created_at || s.createdAt)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge status={s.status || 'COMPLETED'} />
                        </td>
                        <td className="py-2.5 pl-3 pr-3 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatINR(s.total_amount ?? s.totalAmount ?? 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <div>
              <CardTitle>Payment Mode Split</CardTitle>
              <CardDescription>Settled POS tender mix</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {paymentSplit.length === 0 ? (
              <EmptyState
                title="No payment data yet"
                description="Payment mode breakdown appears once POS bills are settled."
              />
            ) : (
              <div className="space-y-4">
                <div className="relative h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={paymentSplit}
                        dataKey="amount"
                        nameKey="mode"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={72}
                        paddingAngle={2}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                      >
                        {paymentSplit.map((_entry, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatINR(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      Settled
                    </span>
                    <span className="text-xs font-semibold text-slate-900 tabular-nums">
                      {formatCompactINR(totalPayments)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 text-xs">
                  {paymentSplit.map((p, idx) => {
                    const pct = totalPayments > 0 ? Math.round((Number(p.amount || 0) / totalPayments) * 100) : 0
                    return (
                      <div key={p.mode || idx} className="py-2 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                          />
                          {p.mode}
                        </span>
                        <span className="tabular-nums text-slate-900 font-semibold">
                          {formatINR(p.amount)}{' '}
                          <span className="text-slate-400 font-normal">({pct}%)</span>
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
