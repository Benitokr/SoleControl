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
} from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, formatNumberIN, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import {
  PageHeader, StatCard, StatusBadge, Button, SearchableCombobox,
  Card, CardHeader, CardTitle, CardDescription, CardContent,
  StatCardsSkeleton, ErrorState, EmptyState,
} from '../components/ui'

const CHART_COLORS = ['#0D9488', '#0284C7', '#D97706', '#059669', '#64748B']

const PERIOD_LABELS: Record<'today' | '7d' | '30d', string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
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

  // Stock distribution segments (%)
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
      {/* A. Dashboard Header & Quick Actions */}
      <PageHeader
        title={greetingText}
        description="Real-time footwear retail overview across sales, inventory, purchasing, and payables."
        secondaryActions={
          <div className="flex items-center gap-2 flex-wrap">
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
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-xs">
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
                      ? 'px-3 py-1.5 rounded-md text-xs font-medium bg-teal-600 text-white'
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
              icon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Refresh
            </Button>
          </div>
        }
        primaryAction={
          <div className="flex items-center gap-2 flex-wrap">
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
        }
      />

      {/* Quick Action Shortcuts Bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-medium text-slate-500 mr-1">Quick actions:</span>
        {hasPermission('masters.create') && (
          <Button size="sm" variant="secondary" onClick={() => navigate('/masters/articles/new')}>
            + Add Article
          </Button>
        )}
        {hasPermission('inventory.view') && (
          <Button size="sm" variant="secondary" onClick={() => navigate('/inventory')}>
            View Inventory
          </Button>
        )}
        {hasPermission('customers.view') && (
          <Button size="sm" variant="secondary" onClick={() => navigate('/customers')}>
            Customers
          </Button>
        )}
        {hasPermission('reports.view') && (
          <Button size="sm" variant="secondary" onClick={() => navigate('/reports')}>
            Reports
          </Button>
        )}
      </div>

      {/* B. Top KPI Strip (6 focused business KPIs) */}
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
          <StatCard
            label={`${PERIOD_LABELS[period]} Sales`}
            value={formatINR(periodSales)}
            subtext={`${formatNumberIN(periodBills)} completed ${periodBills === 1 ? 'bill' : 'bills'}`}
            icon={<TrendingUp className="w-4 h-4" />}
            tone="teal"
            onClick={() => navigate('/sales')}
          />
          <StatCard
            label="Average Bill Value"
            value={formatINR(avgBill)}
            subtext={periodBills > 0 ? `${PERIOD_LABELS[period]} ticket average` : 'No bills in period'}
            icon={<Receipt className="w-4 h-4" />}
            tone="default"
            onClick={() => navigate('/sales')}
          />
          <StatCard
            label="Available Stock"
            value={`${formatNumberIN(availableStock)} prs`}
            subtext={`${formatNumberIN(totalStock)} total across ${formatNumberIN(activeSkusCount)} SKUs`}
            icon={<Boxes className="w-4 h-4" />}
            tone="success"
            onClick={() => navigate('/inventory')}
          />
          <StatCard
            label="Stock Valuation"
            value={formatINR(kpis.inventoryValuation ?? 0)}
            subtext={`Est. MRP margin: ${Number(kpis.grossMarginPct ?? 0).toFixed(1)}%`}
            icon={<Percent className="w-4 h-4" />}
            tone="default"
            onClick={() => navigate('/reports')}
          />
          <StatCard
            label="Vendor Payables"
            value={formatINR(vendorOutstanding)}
            subtext={
              pendingPurchases > 0 || pendingPoCount > 0
                ? `${pendingPurchases} draft bills · ${pendingPoCount} open POs`
                : 'Supplier balances due'
            }
            icon={<Truck className="w-4 h-4" />}
            tone={vendorOutstanding > 0 ? 'danger' : 'default'}
            onClick={() => navigate('/vendors')}
          />
          <StatCard
            label="Customer Receivables"
            value={formatINR(customerOutstanding)}
            subtext="Outstanding credit due"
            icon={<HeartHandshake className="w-4 h-4" />}
            tone={customerOutstanding > 0 ? 'warning' : 'default'}
            onClick={() => navigate('/customers')}
          />
        </div>
      )}

      {/* C & D. Sales Performance + Inventory Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>Sales Performance</CardTitle>
              <CardDescription>
                {period === '30d' ? 'Daily gross turnover (last 30 days)' : 'Daily gross turnover (last 7 days)'}
              </CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
            >
              Sales report <ArrowRight className="w-3 h-3" />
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
                  <AreaChart data={trendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                    <Tooltip
                      formatter={(v: any) => [formatINR(v), 'Sales']}
                      labelFormatter={(lbl) => `Date: ${lbl}`}
                    />
                    <Area
                      type="monotone"
                      dataKey="amount"
                      stroke="#0D9488"
                      fill="#CCFBF1"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <div>
              <CardTitle>Inventory Health</CardTitle>
              <CardDescription>Pair distribution &amp; stock status</CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/inventory')}
              className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
            >
              Stock <ArrowRight className="w-3 h-3" />
            </button>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Stacked Distribution Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Total stock on hand</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatNumberIN(totalStock)} pairs
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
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
              <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-teal-600" /> Available ({formatNumberIN(availableStock)})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-sky-500" /> Display ({formatNumberIN(displayStock)})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-red-500" /> Damaged ({formatNumberIN(damagedStock)})
                </span>
              </div>
            </div>

            {/* Key Stock Counters */}
            <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2 text-sm">
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-600">Low stock SKUs (≤5 prs)</span>
                <button
                  type="button"
                  onClick={() => navigate('/inventory?filter=LOW')}
                  className="font-semibold tabular-nums text-amber-700 hover:underline"
                >
                  {formatNumberIN(lowStockCount)}
                </button>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-600">Out-of-stock SKUs</span>
                <button
                  type="button"
                  onClick={() => navigate('/inventory')}
                  className="font-semibold tabular-nums text-red-600 hover:underline"
                >
                  {formatNumberIN(outOfStockCount)}
                </button>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-600">Retail MRP value</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {formatINR(kpis.inventoryMrpValue ?? 0)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* E & F. Operational Alerts + Purchasing & Vendor Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Attention Required</CardTitle>
              <CardDescription>Live operational alerts &amp; pending actions</CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
            >
              All alerts <ArrowRight className="w-3 h-3" />
            </button>
          </CardHeader>
          <CardContent>
            {!hasAlerts ? (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3.5 flex items-center gap-3 text-sm text-emerald-800">
                <PackageCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>All clear — no low stock alerts, draft bills, or overdue balances.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {lowStockCount > 0 && (
                  <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="text-amber-950 truncate">
                        {formatNumberIN(lowStockCount)} stock {lowStockCount === 1 ? 'position' : 'positions'} at ≤5 pairs
                      </span>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => navigate('/inventory?filter=LOW')}>
                      Restock
                    </Button>
                  </div>
                )}
                {outOfStockCount > 0 && (
                  <div className="p-3 rounded-lg bg-red-50/70 border border-red-200 flex items-center justify-between gap-3 text-sm">
                    <span className="text-red-900 truncate">
                      {formatNumberIN(outOfStockCount)} active SKUs out of stock
                    </span>
                    <Button size="sm" variant="outline" onClick={() => navigate('/purchases/new')}>
                      Order
                    </Button>
                  </div>
                )}
                {pendingPurchases > 0 && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-sm">
                    <span className="text-slate-800 truncate">
                      {formatNumberIN(pendingPurchases)} draft purchase {pendingPurchases === 1 ? 'bill' : 'bills'} awaiting inward
                    </span>
                    <Button size="sm" variant="outline" onClick={() => navigate('/purchases')}>
                      Finalise
                    </Button>
                  </div>
                )}
                {vendorOutstanding > 0 && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-sm">
                    <span className="text-slate-800 truncate">
                      Supplier payables due: <strong className="tabular-nums">{formatINR(vendorOutstanding)}</strong>
                    </span>
                    <Button size="sm" variant="outline" onClick={() => navigate('/vendors')}>
                      Payables
                    </Button>
                  </div>
                )}
                {customerOutstanding > 0 && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-sm">
                    <span className="text-slate-800 truncate">
                      Customer credit due: <strong className="tabular-nums">{formatINR(customerOutstanding)}</strong>
                    </span>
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
                      className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3 text-sm"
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
              <CardDescription>
                {pendingPoCount > 0 ? `${pendingPoCount} open POs · ` : ''}Recent goods inward &amp; supplier bills
              </CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/purchases')}
              className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
            >
              All purchases <ArrowRight className="w-3 h-3" />
            </button>
          </CardHeader>
          <CardContent>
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
              <div className="divide-y divide-slate-100">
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
                        <span className="text-slate-700 font-medium truncate">
                          {p.vendor_name || 'Supplier'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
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

      {/* G. Recent Sales Activity + Payment Mode Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>Recent Sales Invoices</CardTitle>
              <CardDescription>Latest completed and settled POS bills</CardDescription>
            </div>
            <button
              type="button"
              onClick={() => navigate('/sales')}
              className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1"
            >
              All sales <ArrowRight className="w-3 h-3" />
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
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                      <th className="pb-2.5 pr-3">Invoice</th>
                      <th className="pb-2.5 pr-3">Customer</th>
                      <th className="pb-2.5 pr-3">Date</th>
                      <th className="pb-2.5 pr-3">Status</th>
                      <th className="pb-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentSales.slice(0, 6).map((s: any, idx: number) => (
                      <tr key={s.id || idx} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3 font-mono text-xs font-medium text-teal-700 whitespace-nowrap">
                          {s.document_number || s.docNumber || String(s.id).slice(0, 10)}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700 truncate max-w-[180px]">
                          {s.customer_name || s.customer?.name || 'Walk-in'}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-500 whitespace-nowrap">
                          {formatDateIN(s.created_at || s.createdAt)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge status={s.status || 'COMPLETED'} />
                        </td>
                        <td className="py-2.5 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap">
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
              <div className="space-y-3">
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={paymentSplit}
                        dataKey="amount"
                        nameKey="mode"
                        cx="50%"
                        cy="50%"
                        innerRadius={40}
                        outerRadius={70}
                        paddingAngle={2}
                      >
                        {paymentSplit.map((_entry, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatINR(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {paymentSplit.map((p, idx) => {
                    const pct = totalPayments > 0 ? Math.round((Number(p.amount || 0) / totalPayments) * 100) : 0
                    return (
                      <div key={p.mode || idx} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                          />
                          {p.mode}
                        </span>
                        <span className="tabular-nums text-slate-900 font-semibold">
                          {formatINR(p.amount)} <span className="text-slate-400 font-normal">({pct}%)</span>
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
