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
  StatCardsSkeleton, ErrorState, EmptyState,
} from '../components/ui'

// Deep Forest Green + Sage + Charcoal chart palette
const FOREST_CHART_COLORS = ['#4F46E5', '#4338CA', '#6366F1', '#1D1D1F', '#B8C9BA']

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
    <div className="bg-[#4F46E5] text-white rounded-xl px-3.5 py-2.5 shadow-lg border border-[#4338CA] text-xs space-y-0.5">
      <p className="text-[#EEF2FF] font-medium">{label}</p>
      <p className="text-sm font-semibold tabular-nums">{formatINR(row?.amount ?? 0)}</p>
      {row?.bills !== undefined && (
        <p className="text-[11px] text-[#EEF2FF]/80 tabular-nums">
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
  tone?: 'forest' | 'warning' | 'danger' | 'neutral'
  onClick?: () => void
}

function KpiTile({ label, value, subtext, icon, tone = 'forest', onClick }: KpiTileProps) {
  const iconTone: Record<string, string> = {
    forest: 'bg-[#EEF2FF]/80 text-[#4F46E5]',
    warning: 'bg-amber-50 text-amber-700',
    danger: 'bg-red-50 text-red-600',
    neutral: 'bg-[#F1F5F9] text-[#4338CA]',
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full h-full text-left bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_1px_2px_rgba(25,59,45,0.03)] p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-[#6366F1] hover:shadow-[0_6px_16px_rgba(25,59,45,0.06)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4338CA]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73] leading-snug">
          {label}
        </span>
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconTone[tone]}`}>
          {icon}
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-lg sm:text-xl 2xl:text-[20px] font-semibold text-[#1D1D1F] tabular-nums tracking-tight break-words leading-tight">
          {value}
        </p>
        <div className="mt-2 pt-2.5 border-t border-[#E5E7EB]/80 flex items-center justify-between gap-1 text-xs text-[#6E6E73]">
          <span className="truncate">{subtext}</span>
          <ArrowUpRight className="w-3.5 h-3.5 text-[#6366F1] group-hover:text-[#4F46E5] shrink-0 transition-colors" />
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
      {/* 1. Executive Header */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-gradient-to-b from-white to-[#F5F5F7]/60 p-5 sm:p-6 shadow-[0_1px_2px_rgba(25,59,45,0.03)] space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1D1D1F]">
                {greetingText}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#4F46E5] text-white text-[11px] font-semibold">
                {user?.roleCode === 'SALES_EXECUTIVE'
                  ? 'Retail Portal'
                  : user?.roleCode === 'INVENTORY_USER'
                  ? 'Inventory Portal'
                  : user?.roleCode === 'ACCOUNTS_USER'
                  ? 'Accounts Portal'
                  : user?.roleCode === 'MANAGEMENT'
                  ? 'Management Portal'
                  : user?.roleCode === 'ADMINISTRATOR'
                  ? 'Admin Portal'
                  : 'Super Admin'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EEF2FF] text-[#4F46E5] text-[11px] font-semibold">
                <Clock className="w-3 h-3 text-[#4338CA]" />
                {PERIOD_LABELS[period]}
              </span>
            </div>
            <p className="text-sm text-[#6E6E73]">
              {user?.roleCode === 'SALES_EXECUTIVE'
                ? 'Retail POS billing, customer lookup, size exchanges, and daily counter summary.'
                : user?.roleCode === 'INVENTORY_USER'
                ? 'Warehouse stock levels, rack locations, inward purchases, transfers, and damage logs.'
                : user?.roleCode === 'ACCOUNTS_USER'
                ? 'Ledgers, store expenses, vendor payables, bank reconciliation, and GST filings.'
                : 'Store revenue, footwear inventory, purchasing, and payables at a glance.'}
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
              className="inline-flex items-center rounded-full bg-[#F1F5F9] p-1 border border-[#E5E7EB]"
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
                      ? 'px-3.5 py-1 rounded-full text-xs font-semibold bg-[#4F46E5] text-white'
                      : 'px-3.5 py-1 rounded-full text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F]'
                  }
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={fetchingKpis}
              aria-label="Refresh dashboard"
              className="h-9 px-3.5 rounded-full bg-white border border-[#E5E7EB] hover:bg-[#F1F5F9]/70 text-xs font-medium text-[#1D1D1F] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#4338CA] ${fetchingKpis ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            {hasPermission('purchases.create') && (
              <button
                type="button"
                onClick={() => navigate('/purchases/new')}
                className="h-9 px-4 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] text-xs sm:text-sm font-medium text-[#1D1D1F] inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4 text-[#4338CA]" />
                <span>New Purchase</span>
              </button>
            )}

            {hasPermission('sales.create') && (
              <button
                type="button"
                onClick={() => navigate('/sales/pos')}
                className="h-9 px-4 rounded-full bg-gradient-to-r from-[#4F46E5] to-[#4338CA] hover:opacity-95 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-opacity"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>New Sale</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick Jump Pills */}
        <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-[#E5E7EB]/80">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73] mr-1">
            Shortcuts
          </span>
          {hasPermission('masters.create') && (
            <button
              type="button"
              onClick={() => navigate('/masters/articles/new')}
              className="h-7 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] hover:text-[#4F46E5] text-xs font-medium text-[#1D1D1F] inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3 h-3 text-[#4338CA]" />
              Add Article
            </button>
          )}
          {hasPermission('inventory.view') && (
            <button
              type="button"
              onClick={() => navigate('/inventory')}
              className="h-7 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] hover:text-[#4F46E5] text-xs font-medium text-[#1D1D1F] inline-flex items-center gap-1.5 transition-colors"
            >
              <Layers className="w-3 h-3 text-[#4338CA]" />
              Inventory Stock
            </button>
          )}
          {hasPermission('customers.view') && (
            <button
              type="button"
              onClick={() => navigate('/customers')}
              className="h-7 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] hover:text-[#4F46E5] text-xs font-medium text-[#1D1D1F] inline-flex items-center gap-1.5 transition-colors"
            >
              <Users className="w-3 h-3 text-[#4338CA]" />
              Customers
            </button>
          )}
          {hasPermission('reports.view') && (
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="h-7 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] hover:text-[#4F46E5] text-xs font-medium text-[#1D1D1F] inline-flex items-center gap-1.5 transition-colors"
            >
              <BarChart3 className="w-3 h-3 text-[#4338CA]" />
              Reports &amp; Exports
            </button>
          )}
        </div>
      </div>

      {/* 2. KPI Overview Strip (6 Cards) */}
      {loadingKpis ? (
        <StatCardsSkeleton count={6} />
      ) : kpisError ? (
        <ErrorState
          title="Could not load dashboard metrics"
          message={getApiErrorMessage(kpisError)}
          onRetry={() => refetch()}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
          <KpiTile
            label={`${PERIOD_LABELS[period]} Sales`}
            value={formatINR(periodSales)}
            subtext={`${formatNumberIN(periodBills)} completed ${periodBills === 1 ? 'bill' : 'bills'}`}
            icon={<TrendingUp className="w-4 h-4" />}
            tone="forest"
            onClick={() => navigate('/sales')}
          />
          <KpiTile
            label="Avg Bill Value"
            value={formatINR(avgBill)}
            subtext={periodBills > 0 ? `${PERIOD_LABELS[period]} ticket average` : 'No bills in period'}
            icon={<Receipt className="w-4 h-4" />}
            tone="neutral"
            onClick={() => navigate('/sales')}
          />
          <KpiTile
            label="Available Stock"
            value={`${formatNumberIN(availableStock)} prs`}
            subtext={`${formatNumberIN(totalStock)} total · ${formatNumberIN(activeSkusCount)} SKUs`}
            icon={<Boxes className="w-4 h-4" />}
            tone="forest"
            onClick={() => navigate('/inventory')}
          />
          <KpiTile
            label="Stock Valuation"
            value={formatINR(kpis.inventoryValuation ?? 0)}
            subtext={`MRP margin: ${Number(kpis.grossMarginPct ?? 0).toFixed(1)}%`}
            icon={<Percent className="w-4 h-4" />}
            tone="neutral"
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
            tone={vendorOutstanding > 0 ? 'danger' : 'neutral'}
            onClick={() => navigate('/vendors')}
          />
          <KpiTile
            label="Receivables"
            value={formatINR(customerOutstanding)}
            subtext="Customer credit due"
            icon={<HeartHandshake className="w-4 h-4" />}
            tone={customerOutstanding > 0 ? 'warning' : 'neutral'}
            onClick={() => navigate('/customers')}
          />
        </div>
      )}

      {/* 3. Sales Analytics & Inventory Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_1px_2px_rgba(25,59,45,0.03)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB]/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1D1D1F]">Sales Performance</h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">
                {period === '30d' ? 'Daily gross retail turnover · Last 30 days' : 'Daily gross retail turnover · Last 7 days'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="text-xs font-semibold text-[#4338CA] hover:text-[#4F46E5] inline-flex items-center gap-1 transition-colors"
            >
              Sales report <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-5">
            {!trendData.some((d) => Number(d.amount || 0) > 0) ? (
              <EmptyState
                icon={<TrendingUp className="w-5 h-5 text-[#4338CA]" />}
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
                      <linearGradient id="forestSalesFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4338CA" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#EEF2FF" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="#E5E7EB" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#6E6E73' }}
                      dy={6}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#6E6E73' }}
                      tickFormatter={formatCompactINR}
                      width={52}
                    />
                    <Tooltip content={<SalesTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="amount"
                      stroke="#4338CA"
                      fill="url(#forestSalesFill)"
                      strokeWidth={2.25}
                      activeDot={{ r: 4.5, fill: '#4F46E5', stroke: '#FFFFFF', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_1px_2px_rgba(25,59,45,0.03)] flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB]/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1D1D1F]">Inventory Health</h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">Stock distribution across store</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/inventory')}
              className="text-xs font-semibold text-[#4338CA] hover:text-[#4F46E5] inline-flex items-center gap-1 transition-colors"
            >
              View stock <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-5 flex-1 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                    Total On Hand
                  </p>
                  <p className="text-2xl font-semibold text-[#1D1D1F] tabular-nums mt-0.5">
                    {formatNumberIN(totalStock)} <span className="text-sm font-normal text-[#6E6E73]">pairs</span>
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#EEF2FF] text-[#4F46E5] text-xs font-semibold tabular-nums">
                  {formatNumberIN(activeSkusCount)} SKUs
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-[#F1F5F9] overflow-hidden flex gap-px">
                {totalStock > 0 && (
                  <>
                    <div
                      className="bg-[#4F46E5] h-full"
                      style={{ width: `${availPct}%` }}
                      title={`Available: ${availableStock}`}
                    />
                    <div
                      className="bg-[#6366F1] h-full"
                      style={{ width: `${dispPct}%` }}
                      title={`Display: ${displayStock}`}
                    />
                    <div
                      className="bg-amber-500 h-full"
                      style={{ width: `${dmgPct}%` }}
                      title={`Damaged: ${damagedStock}`}
                    />
                  </>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="rounded-xl bg-[#F1F5F9]/70 border border-[#E5E7EB] p-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E73]">
                    <span className="w-2 h-2 rounded-full bg-[#4F46E5] shrink-0" />
                    Available
                  </div>
                  <p className="text-sm font-semibold text-[#1D1D1F] tabular-nums mt-0.5">
                    {formatNumberIN(availableStock)}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F1F5F9]/70 border border-[#E5E7EB] p-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E73]">
                    <span className="w-2 h-2 rounded-full bg-[#6366F1] shrink-0" />
                    Display
                  </div>
                  <p className="text-sm font-semibold text-[#1D1D1F] tabular-nums mt-0.5">
                    {formatNumberIN(displayStock)}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F1F5F9]/70 border border-[#E5E7EB] p-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E73]">
                    <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                    Damaged
                  </div>
                  <p className="text-sm font-semibold text-[#1D1D1F] tabular-nums mt-0.5">
                    {formatNumberIN(damagedStock)}
                  </p>
                </div>
              </div>
            </div>

            <div className="divide-y divide-[#E5E7EB]/80 border-t border-[#E5E7EB]/80 text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-[#6E6E73]">Low stock SKUs (≤5 pairs)</span>
                <button
                  type="button"
                  onClick={() => navigate('/inventory?filter=LOW')}
                  className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 font-semibold tabular-nums hover:bg-amber-100"
                >
                  {formatNumberIN(lowStockCount)}
                </button>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-[#6E6E73]">Out-of-stock SKUs</span>
                <button
                  type="button"
                  onClick={() => navigate('/inventory')}
                  className="px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200/80 font-semibold tabular-nums hover:bg-red-100"
                >
                  {formatNumberIN(outOfStockCount)}
                </button>
              </div>
              <div className="pt-2.5 flex items-center justify-between">
                <span className="text-[#6E6E73]">Retail MRP value</span>
                <span className="font-semibold text-sm tabular-nums text-[#1D1D1F]">
                  {formatINR(kpis.inventoryMrpValue ?? 0)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Alerts & Purchasing */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_1px_2px_rgba(25,59,45,0.03)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB]/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1D1D1F]">Alerts &amp; Insights</h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">Priorities derived from live store activity</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              className="text-xs font-semibold text-[#4338CA] hover:text-[#4F46E5] inline-flex items-center gap-1 transition-colors"
            >
              All alerts <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-5">
            {!hasAlerts ? (
              <div className="rounded-xl bg-[#EEF2FF]/60 border border-[#6366F1]/30 px-4 py-4 flex items-center gap-3 text-sm text-[#4F46E5]">
                <PackageCheck className="w-4 h-4 text-[#4338CA] shrink-0" />
                <span>All clear — no low stock alerts, draft bills, or overdue balances.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {lowStockCount > 0 && (
                  <div className="p-3 rounded-xl bg-[#F5F5F7]/60 border border-[#E5E7EB] flex items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-[#1D1D1F] truncate">Low stock alert</p>
                        <p className="text-xs text-[#6E6E73] truncate">
                          {formatNumberIN(lowStockCount)} stock {lowStockCount === 1 ? 'position' : 'positions'} at ≤5 pairs
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/inventory?filter=LOW')}
                      className="h-8 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] text-xs font-semibold text-[#4338CA] shrink-0"
                    >
                      Restock
                    </button>
                  </div>
                )}
                {outOfStockCount > 0 && (
                  <div className="p-3 rounded-xl bg-[#F5F5F7]/60 border border-[#E5E7EB] flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-[#1D1D1F] truncate">Out-of-stock SKUs</p>
                      <p className="text-xs text-[#6E6E73] truncate">
                        {formatNumberIN(outOfStockCount)} active footwear SKUs have 0 stock
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/purchases/new')}
                      className="h-8 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] text-xs font-semibold text-[#4338CA] shrink-0"
                    >
                      Order
                    </button>
                  </div>
                )}
                {pendingPurchases > 0 && (
                  <div className="p-3 rounded-xl bg-[#F5F5F7]/60 border border-[#E5E7EB] flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-[#1D1D1F] truncate">Draft purchase bills</p>
                      <p className="text-xs text-[#6E6E73] truncate">
                        {formatNumberIN(pendingPurchases)} {pendingPurchases === 1 ? 'bill' : 'bills'} awaiting goods inward
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/purchases')}
                      className="h-8 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] text-xs font-semibold text-[#4338CA] shrink-0"
                    >
                      Finalise
                    </button>
                  </div>
                )}
                {vendorOutstanding > 0 && (
                  <div className="p-3 rounded-xl bg-[#F5F5F7]/60 border border-[#E5E7EB] flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-[#1D1D1F] truncate">Supplier payables due</p>
                      <p className="text-xs text-[#6E6E73] tabular-nums">
                        Total outstanding: <span className="font-semibold text-[#1D1D1F]">{formatINR(vendorOutstanding)}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/vendors')}
                      className="h-8 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] text-xs font-semibold text-[#4338CA] shrink-0"
                    >
                      Payables
                    </button>
                  </div>
                )}
                {customerOutstanding > 0 && (
                  <div className="p-3 rounded-xl bg-[#F5F5F7]/60 border border-[#E5E7EB] flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-[#1D1D1F] truncate">Customer credit due</p>
                      <p className="text-xs text-[#6E6E73] tabular-nums">
                        Receivable balance: <span className="font-semibold text-[#1D1D1F]">{formatINR(customerOutstanding)}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/customers')}
                      className="h-8 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] text-xs font-semibold text-[#4338CA] shrink-0"
                    >
                      Collect
                    </button>
                  </div>
                )}
                {insights
                  .filter((ins) => ins.id !== 'ins-low-stock' && ins.id !== 'ins-draft-pur')
                  .slice(0, 2)
                  .map((ins: any, i: number) => (
                    <div
                      key={ins.id || i}
                      className="p-3 rounded-xl bg-[#F5F5F7]/60 border border-[#E5E7EB] flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#1D1D1F] truncate">{ins.title}</p>
                        <p className="text-xs text-[#6E6E73] truncate">{ins.message}</p>
                      </div>
                      {ins.actionRoute && (
                        <button
                          type="button"
                          onClick={() => navigate(ins.actionRoute)}
                          className="h-8 px-3 rounded-full bg-white border border-[#E5E7EB] hover:border-[#4338CA] text-xs font-semibold text-[#4338CA] shrink-0"
                        >
                          {ins.actionText || 'View'}
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_1px_2px_rgba(25,59,45,0.03)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB]/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1D1D1F]">Purchasing &amp; Payables</h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">Recent supplier bills &amp; open purchase orders</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/purchases')}
              className="text-xs font-semibold text-[#4338CA] hover:text-[#4F46E5] inline-flex items-center gap-1 transition-colors"
            >
              All purchases <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#F1F5F9]/70 border border-[#E5E7EB] px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-xs text-[#6E6E73]">Draft Bills</span>
                <span className="text-sm font-semibold text-[#1D1D1F] tabular-nums">
                  {formatNumberIN(pendingPurchases)}
                </span>
              </div>
              <div className="rounded-xl bg-[#F1F5F9]/70 border border-[#E5E7EB] px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-xs text-[#6E6E73]">Open POs</span>
                <span className="text-sm font-semibold text-[#1D1D1F] tabular-nums">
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
              <div className="divide-y divide-[#E5E7EB]/80 border-t border-[#E5E7EB]/80">
                {recentPurchases.map((p: any, idx: number) => (
                  <div
                    key={p.id || idx}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm hover:bg-[#F5F5F7]/60 -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#4338CA]">
                          {p.document_number || p.bill_number || String(p.id).slice(0, 10)}
                        </span>
                        <span className="text-[#1D1D1F] font-medium truncate">
                          {p.vendor_name || 'Supplier'}
                        </span>
                      </div>
                      <p className="text-xs text-[#6E6E73] mt-0.5">
                        Bill {p.bill_number || '—'} · {formatDateIN(p.bill_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <StatusBadge status={p.status || 'DRAFT'} />
                      <span className="font-semibold tabular-nums text-[#1D1D1F]">
                        {formatINR(p.total_amount ?? 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 5. Recent Sales Invoices & Payment Mode Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_1px_2px_rgba(25,59,45,0.03)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB]/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1D1D1F]">Recent Sales Invoices</h2>
              <p className="text-xs text-[#6E6E73] mt-0.5">Latest settled POS bills</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/sales')}
              className="text-xs font-semibold text-[#4338CA] hover:text-[#4F46E5] inline-flex items-center gap-1 transition-colors"
            >
              All sales <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-5">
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
                    <tr className="border-b border-[#E5E7EB] bg-[#F1F5F9]/70 text-left text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      <th className="py-2.5 pl-3 pr-3 rounded-tl-lg">Invoice</th>
                      <th className="py-2.5 pr-3">Customer</th>
                      <th className="py-2.5 pr-3">Date</th>
                      <th className="py-2.5 pr-3">Status</th>
                      <th className="py-2.5 pl-3 pr-3 text-right rounded-tr-lg">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]/80">
                    {recentSales.slice(0, 6).map((s: any, idx: number) => (
                      <tr key={s.id || idx} className="hover:bg-[#F5F5F7]/70 transition-colors">
                        <td className="py-2.5 pl-3 pr-3 font-mono text-xs font-semibold text-[#4338CA] whitespace-nowrap">
                          {s.document_number || s.docNumber || String(s.id).slice(0, 10)}
                        </td>
                        <td className="py-2.5 pr-3 text-[#1D1D1F] font-medium truncate max-w-[180px]">
                          {s.customer_name || s.customer?.name || 'Walk-in'}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-[#6E6E73] whitespace-nowrap">
                          {formatDateIN(s.created_at || s.createdAt)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge status={s.status || 'COMPLETED'} />
                        </td>
                        <td className="py-2.5 pl-3 pr-3 text-right font-semibold tabular-nums text-[#1D1D1F] whitespace-nowrap">
                          {formatINR(s.total_amount ?? s.totalAmount ?? 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_1px_2px_rgba(25,59,45,0.03)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E7EB]/80">
            <h2 className="text-sm font-semibold text-[#1D1D1F]">Payment Mode Split</h2>
            <p className="text-xs text-[#6E6E73] mt-0.5">Settled POS tender mix</p>
          </div>
          <div className="p-5">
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
                        innerRadius={50}
                        outerRadius={72}
                        paddingAngle={2}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                      >
                        {paymentSplit.map((_entry, idx) => (
                          <Cell key={idx} fill={FOREST_CHART_COLORS[idx % FOREST_CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatINR(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                      Settled
                    </span>
                    <span className="text-xs font-semibold text-[#1D1D1F] tabular-nums">
                      {formatCompactINR(totalPayments)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-[#E5E7EB]/80 text-xs">
                  {paymentSplit.map((p, idx) => {
                    const pct = totalPayments > 0 ? Math.round((Number(p.amount || 0) / totalPayments) * 100) : 0
                    return (
                      <div key={p.mode || idx} className="py-2 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-[#1D1D1F] font-medium">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: FOREST_CHART_COLORS[idx % FOREST_CHART_COLORS.length] }}
                          />
                          {p.mode}
                        </span>
                        <span className="tabular-nums text-[#1D1D1F] font-semibold">
                          {formatINR(p.amount)}{' '}
                          <span className="text-[#6E6E73] font-normal">({pct}%)</span>
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
