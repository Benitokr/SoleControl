import { useState, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Receipt, ShoppingBag, Printer, RotateCcw, Ban, IndianRupee, ArrowLeftRight } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import {
  PageHeader, StatCard, FilterBar, DataTable, StatusBadge, Button,
  Drawer, ConfirmDialog, PrintPreview, HubTabs, ColumnDef, FormField, inputBaseClass,
} from '../components/ui'

export function SalesPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const qc = useQueryClient()
  const hasPermission = useAuthStore((s) => s.hasPermission)
  const canCreateSale = hasPermission('sales.create')
  const canApproveSale = hasPermission('sales.approve')
  const activeTab = searchParams.get('tab') === 'overview' ? 'overview' : 'history'
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null)
  const [showPrint, setShowPrint] = useState(false)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [cancelReason, setCancelReason] = useState('')

  // Return modal state
  const [showReturnModal, setShowReturnModal] = useState(false)
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({})
  const [refundMode, setRefundMode] = useState('CASH')
  const [returnNotes, setReturnNotes] = useState('')

  // Exchange modal state
  const [showExchangeModal, setShowExchangeModal] = useState(false)
  const [exchangeItemId, setExchangeItemId] = useState('')
  const [exchangeQty, setExchangeQty] = useState(1)
  const [replacementVariantId, setReplacementVariantId] = useState('')
  const [exchangeSearch, setExchangeSearch] = useState('')
  const [exchangeNotes, setExchangeNotes] = useState('')

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['sales'],
    queryFn: () => api.get('/sales').then((r) => r.data?.data ?? []),
  })

  const { data: selectedSale, isLoading: detailLoading } = useQuery({
    queryKey: ['sale-detail', selectedSaleId],
    queryFn: () => api.get(`/sales/${selectedSaleId}`).then((r) => r.data?.data ?? null),
    enabled: !!selectedSaleId,
  })

  const { data: variantsList = [] } = useQuery({
    queryKey: ['variants-for-exchange'],
    queryFn: () => api.get('/masters/variants').then((r) => r.data?.data ?? []),
    enabled: showExchangeModal,
  })

  const sales: any[] = Array.isArray(data) ? data : []

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return sales.filter((s) => {
      const status = String(s.status || 'COMPLETED').toUpperCase()
      if (statusFilter !== 'ALL' && status !== statusFilter) return false
      if (!q) return true
      const doc = String(s.document_number || s.documentNumber || s.docNumber || s.id || '').toLowerCase()
      const cust = String(s.customer?.name || s.customer_name || 'Walk-in').toLowerCase()
      return doc.includes(q) || cust.includes(q)
    })
  }, [sales, search, statusFilter])

  const eligibleSales = sales.filter(
    (s) => !['VOID', 'VOIDED', 'CANCELLED'].includes(String(s.status || '').toUpperCase())
  )
  const totalRevenue = eligibleSales.reduce((acc, s) => {
    const val = Number(s.total_amount ?? s.totalAmount ?? 0)
    return acc + (Number.isFinite(val) ? val : 0)
  }, 0)
  const avgBill = eligibleSales.length > 0 ? totalRevenue / eligibleSales.length : 0
  const returnedCount = sales.filter((s) =>
    ['RETURNED', 'PARTIALLY_RETURNED', 'VOID', 'VOIDED', 'CANCELLED'].includes(String(s.status || '').toUpperCase())
  ).length

  const returnMutation = useMutation({
    mutationFn: (payload: { id: string; items: any[]; refundMode: string; notes?: string }) =>
      api.post(`/sales/${payload.id}/return`, {
        items: payload.items,
        refundMode: payload.refundMode,
        notes: payload.notes,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales'] })
      qc.invalidateQueries({ queryKey: ['sale-detail', selectedSaleId] })
      qc.invalidateQueries({ queryKey: ['inventory-stock'] })
      toast.success('Return processed and stock restored')
      setShowReturnModal(false)
      setReturnQtys({})
      setReturnNotes('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to process return')),
  })

  const exchangeMutation = useMutation({
    mutationFn: (payload: { id: string; body: any }) =>
      api.post(`/sales/${payload.id}/exchange`, payload.body),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['sales'] })
      qc.invalidateQueries({ queryKey: ['sale-detail', selectedSaleId] })
      qc.invalidateQueries({ queryKey: ['inventory-stock'] })
      const diff = Number(res.data?.data?.priceDiff || 0)
      const diffMsg = diff > 0 ? ` (Collect ${formatINR(diff)})` : diff < 0 ? ` (Refund ${formatINR(Math.abs(diff))})` : ' (Even exchange)'
      toast.success(`Size/variant exchange completed${diffMsg}`)
      setShowExchangeModal(false)
      setExchangeItemId('')
      setReplacementVariantId('')
      setExchangeNotes('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to process exchange')),
  })

  const voidMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post(`/sales/${id}/void`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales'] })
      qc.invalidateQueries({ queryKey: ['sale-detail', selectedSaleId] })
      qc.invalidateQueries({ queryKey: ['inventory-stock'] })
      toast.success('Invoice voided')
      setShowCancelConfirm(false)
      setSelectedSaleId(null)
      setCancelReason('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to void invoice')),
  })

  const columns: ColumnDef<any>[] = [
    {
      id: 'invoice',
      header: 'Invoice no.',
      sortable: true,
      accessor: (r) => r.document_number || r.documentNumber || r.docNumber || r.id,
      cell: (r) => (
        <span className="font-mono text-xs font-medium text-indigo-700">
          {r.document_number || r.documentNumber || r.docNumber || String(r.id).slice(0, 10)}
        </span>
      ),
    },
    {
      id: 'date',
      header: 'Date',
      sortable: true,
      accessor: (r) => r.created_at || r.createdAt || r.saleDate || '',
      cell: (r) => (
        <span className="tabular-nums text-slate-600">
          {formatDateIN(r.created_at || r.createdAt || r.saleDate)}
        </span>
      ),
    },
    {
      id: 'customer',
      header: 'Customer',
      sortable: true,
      accessor: (r) => r.customer?.name || r.customer_name || 'Walk-in Customer',
      cell: (r) => (
        <span className="font-medium text-slate-900">
          {r.customer?.name || r.customer_name || 'Walk-in Customer'}
        </span>
      ),
    },
    {
      id: 'mode',
      header: 'Payment mode',
      sortable: true,
      accessor: (r) => r.payment_mode || r.paymentMode || (Number(r.credit_amount ?? r.creditAmount ?? 0) > 0 ? 'CREDIT' : 'CASH'),
      cell: (r) => (
        <span className="text-slate-700">
          {r.payment_mode || r.paymentMode || (Number(r.credit_amount ?? r.creditAmount ?? 0) > 0 ? 'CREDIT' : 'CASH')}
        </span>
      ),
    },
    {
      id: 'total',
      header: 'Total amount',
      align: 'right',
      sortable: true,
      accessor: (r) => Number(r.total_amount ?? r.totalAmount ?? 0),
      cell: (r) => (
        <span className="font-semibold text-slate-900">
          {formatINR(r.total_amount ?? r.totalAmount ?? 0)}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      sortable: true,
      accessor: (r) => r.status || 'COMPLETED',
      cell: (r) => <StatusBadge status={r.status || 'COMPLETED'} />,
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales & POS"
        description="Point of sale billing, invoice history, customer returns, and promotional offers."
        breadcrumbs={[{ label: 'Sales' }, { label: activeTab === 'overview' ? 'Overview' : 'Sales History & Returns' }]}
        primaryAction={
          canCreateSale ? (
            <Button
              variant="primary"
              icon={<ShoppingBag className="w-4 h-4" />}
              onClick={() => navigate('/sales/pos')}
            >
              Open POS Billing
            </Button>
          ) : undefined
        }
      />

      <HubTabs
        tabs={[
          { key: 'overview', label: 'Overview', active: activeTab === 'overview', onClick: () => setSearchParams({ tab: 'overview' }) },
          ...(canCreateSale ? [{ key: 'pos', label: 'POS Billing', to: '/sales/pos' }] : []),
          { key: 'history', label: 'Sales History & Returns', active: activeTab === 'history', onClick: () => setSearchParams({}) },
          { key: 'customers', label: 'Customers', to: '/customers' },
          { key: 'offers', label: 'Offers & Discounts', to: '/offers' },
        ]}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total invoices"
          value={sales.length}
          subtext="All recorded bills"
          icon={<Receipt className="w-4 h-4" />}
          tone="teal"
        />
        <StatCard
          label="Gross sales"
          value={formatINR(totalRevenue)}
          subtext="Cumulative turnover"
          icon={<IndianRupee className="w-4 h-4" />}
          tone="success"
        />
        <StatCard label="Average bill value" value={formatINR(avgBill)} subtext="Per invoice" />
        <StatCard
          label="Returns / Cancelled"
          value={returnedCount}
          subtext="Reversed bills"
          tone={returnedCount > 0 ? 'warning' : 'default'}
        />
      </div>

      {activeTab === 'overview' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white/75 backdrop-blur-xl rounded-2xl border border-white/80 ring-1 ring-slate-200/60 shadow-[0_6px_24px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Needs attention</h2>
            {returnedCount === 0 ? (
              <p className="text-sm text-slate-500">All recent invoices are settled cleanly.</p>
            ) : (
              <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 flex items-center justify-between text-sm">
                <span className="text-amber-900">{returnedCount} returned or cancelled invoices</span>
                <Button size="sm" variant="outline" onClick={() => setSearchParams({})}>
                  Review
                </Button>
              </div>
            )}
          </div>
          <div className="bg-white/75 backdrop-blur-xl rounded-2xl border border-white/80 ring-1 ring-slate-200/60 shadow-[0_6px_24px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Recent activity</h2>
              <button type="button" onClick={() => setSearchParams({})} className="text-xs font-medium text-indigo-700 hover:underline">
                View all
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {sales.slice(0, 5).map((s, i) => (
                <div key={s.id || i} className="py-2 flex items-center justify-between text-sm">
                  <span className="font-mono text-xs text-indigo-700">{s.document_number || s.docNumber || String(s.id).slice(0, 10)}</span>
                  <span className="font-semibold tabular-nums">{formatINR(s.total_amount ?? s.totalAmount ?? 0)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by invoice number or customer…"
        chips={[
          { key: 'ALL', label: 'All', count: sales.length },
          {
            key: 'COMPLETED',
            label: 'Completed',
            count: sales.filter((s) => (s.status || 'COMPLETED').toUpperCase() === 'COMPLETED').length,
          },
          {
            key: 'RETURNED',
            label: 'Returned',
            count: sales.filter((s) => ['RETURNED', 'PARTIALLY_RETURNED'].includes((s.status || '').toUpperCase())).length,
          },
          {
            key: 'VOIDED',
            label: 'Voided',
            count: sales.filter((s) => ['VOIDED', 'CANCELLED'].includes((s.status || '').toUpperCase())).length,
          },
        ]}
        activeChip={statusFilter}
        onChipChange={setStatusFilter}
        onReset={() => {
          setSearch('')
          setStatusFilter('ALL')
        }}
      />

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r, i) => r.id || String(i)}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        onRowClick={(row) => setSelectedSaleId(row.id)}
        exportFilename="solecontrol-sales"
        emptyIcon={<Receipt className="w-6 h-6" />}
        emptyTitle="No sales invoices yet"
        emptyDescription="Open the POS billing screen to create your first retail invoice."
        emptyAction={
          canCreateSale ? (
            <Button variant="primary" onClick={() => navigate('/sales/pos')}>
              Start POS Billing
            </Button>
          ) : undefined
        }
      />
        </>
      )}

      <Drawer
        open={!!selectedSaleId}
        onClose={() => setSelectedSaleId(null)}
        title={`Invoice ${
          selectedSale?.document_number || selectedSale?.documentNumber || selectedSale?.docNumber || ''
        }`}
        subtitle={selectedSale ? `Issued on ${formatDateIN(selectedSale.created_at || selectedSale.createdAt)}` : undefined}
        width="lg"
        footer={
          selectedSale && (
            <>
              <Button
                variant="outline"
                icon={<Printer className="w-4 h-4" />}
                onClick={() => setShowPrint(true)}
              >
                Reprint
              </Button>
              {!['VOIDED', 'CANCELLED', 'RETURNED'].includes(String(selectedSale.status || 'COMPLETED').toUpperCase()) && (
                <>
                  {canCreateSale && (
                    <>
                      <Button
                        variant="outline"
                        icon={<ArrowLeftRight className="w-4 h-4" />}
                        onClick={() => {
                          const firstReturnable = (selectedSale.items || []).find(
                            (it: any) => Number(it.quantity) - Number(it.returnedQty || 0) > 0
                          )
                          setExchangeItemId(firstReturnable?.id || '')
                          setExchangeQty(1)
                          setReplacementVariantId('')
                          setShowExchangeModal(true)
                        }}
                      >
                        Exchange
                      </Button>
                      <Button
                        variant="secondary"
                        icon={<RotateCcw className="w-4 h-4" />}
                        onClick={() => {
                          const initial: Record<string, number> = {}
                          for (const it of selectedSale.items || []) {
                            const rem = Math.max(0, Number(it.quantity) - Number(it.returnedQty || 0))
                            if (rem > 0) initial[it.id] = rem
                          }
                          setReturnQtys(initial)
                          setShowReturnModal(true)
                        }}
                      >
                        Return
                      </Button>
                    </>
                  )}
                  {canApproveSale && (
                    <Button
                      variant="danger"
                      icon={<Ban className="w-4 h-4" />}
                      onClick={() => setShowCancelConfirm(true)}
                    >
                      Void Invoice
                    </Button>
                  )}
                </>
              )}
            </>
          )
        }
      >
        {detailLoading ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading invoice details…</div>
        ) : selectedSale ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Customer</p>
                <p className="font-medium text-slate-900">
                  {selectedSale.customer?.name || selectedSale.customer_name || 'Walk-in Customer'}
                </p>
              </div>
              <StatusBadge status={selectedSale.status || 'COMPLETED'} />
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg border border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Payment mode</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {selectedSale.payments?.[0]?.paymentMode || selectedSale.payment_mode || selectedSale.paymentMode || 'UPI'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Grand total</p>
                <p className="text-base font-semibold tabular-nums text-indigo-700 mt-0.5">
                  {formatINR(selectedSale.total_amount ?? selectedSale.totalAmount ?? 0)}
                </p>
              </div>
            </div>

            {Array.isArray(selectedSale.items) && selectedSale.items.length > 0 && (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  Line items ({selectedSale.items.length})
                </div>
                <div className="divide-y divide-slate-100">
                  {selectedSale.items.map((it: any, idx: number) => (
                    <div key={it.id || idx} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-900 text-xs">
                          {it.article_name || it.sku || it.variant_id}
                          {it.size_label ? ` · Size ${it.size_label}` : ''}
                          {it.colour_name ? ` · ${it.colour_name}` : ''}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {it.sku || it.variant_id} · Qty: {it.quantity}
                          {Number(it.returnedQty || 0) > 0 ? ` (${it.returnedQty} returned)` : ''}
                        </p>
                      </div>
                      <span className="font-medium tabular-nums">
                        {formatINR(Number(it.total_amount ?? Number(it.unit_price ?? it.selling_price ?? 0) * Number(it.quantity || 1)))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {Array.isArray(selectedSale.returns) && selectedSale.returns.length > 0 && (
              <div className="border border-amber-200 bg-amber-50/50 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 text-xs font-medium text-amber-900">
                  Returns & Exchanges ({selectedSale.returns.length})
                </div>
                <div className="divide-y divide-amber-100">
                  {selectedSale.returns.map((ret: any) => (
                    <div key={ret.id} className="px-3.5 py-2 text-xs flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-800">{ret.refundMode} · {formatDateIN(ret.createdAt)}</p>
                        {ret.notes && <p className="text-slate-600">{ret.notes}</p>}
                      </div>
                      <span className="font-semibold tabular-nums text-amber-900">{formatINR(ret.totalAmount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Drawer>

      <PrintPreview
        open={showPrint && !!selectedSale}
        onClose={() => setShowPrint(false)}
        title="Invoice Reprint"
      >
        {selectedSale && (
          <div className="space-y-3 text-xs">
            <div className="text-center border-b border-slate-200 pb-3">
              <h4 className="text-base font-bold">Tax Invoice</h4>
              <p className="font-mono mt-1">
                {selectedSale.document_number || selectedSale.documentNumber || selectedSale.id}
              </p>
              <p className="text-slate-500">{formatDateIN(selectedSale.created_at || selectedSale.createdAt)}</p>
            </div>
            {Array.isArray(selectedSale.items) && selectedSale.items.length > 0 && (
              <div className="space-y-1.5 border-b border-slate-200 pb-2">
                {selectedSale.items.map((it: any, idx: number) => (
                  <div key={idx} className="flex justify-between">
                    <span>{it.article_name || it.sku} × {it.quantity}</span>
                    <span className="tabular-nums">{formatINR(it.total_amount ?? Number(it.unit_price ?? 0) * Number(it.quantity || 1))}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-between font-bold text-sm pt-2">
              <span>Total Paid ({selectedSale.payments?.[0]?.paymentMode || selectedSale.payment_mode || 'UPI'})</span>
              <span className="tabular-nums">
                {formatINR(selectedSale.total_amount ?? selectedSale.totalAmount ?? 0)}
              </span>
            </div>
          </div>
        )}
      </PrintPreview>

      <Drawer
        open={showReturnModal && !!selectedSale}
        onClose={() => setShowReturnModal(false)}
        title="Process Sales Return"
        subtitle="Select quantities to return to warehouse stock"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowReturnModal(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={returnMutation.isPending}
              onClick={() => {
                if (!selectedSale) return
                const itemsToReturn = (selectedSale.items || [])
                  .filter((it: any) => (returnQtys[it.id] || 0) > 0)
                  .map((it: any) => {
                    const qty = Number(returnQtys[it.id] || 0)
                    const unit = Number(it.unit_price ?? it.selling_price ?? 0) || (Number(it.total_amount ?? 0) / Math.max(1, Number(it.quantity || 1)))
                    return {
                      saleItemId: it.id,
                      variantId: it.variant_id,
                      quantity: qty,
                      amount: Math.round(unit * qty * 100) / 100,
                    }
                  })
                if (!itemsToReturn.length) {
                  toast.error('Select at least 1 unit to return')
                  return
                }
                returnMutation.mutate({
                  id: selectedSale.id,
                  items: itemsToReturn,
                  refundMode,
                  notes: returnNotes.trim() || undefined,
                })
              }}
            >
              Confirm Return
            </Button>
          </>
        }
      >
        {selectedSale && (
          <div className="space-y-4 text-sm">
            {(selectedSale.items || []).map((it: any) => {
              const remaining = Math.max(0, Number(it.quantity) - Number(it.returnedQty || 0))
              return (
                <div key={it.id} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900">{it.article_name || it.sku}</p>
                    <p className="text-xs text-slate-500 font-mono">
                      {it.sku} · Max returnable: {remaining}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={remaining}
                    disabled={remaining === 0}
                    value={returnQtys[it.id] ?? 0}
                    onChange={(e) =>
                      setReturnQtys((prev) => ({
                        ...prev,
                        [it.id]: Math.min(remaining, Math.max(0, parseInt(e.target.value || '0', 10) || 0)),
                      }))
                    }
                    className={`${inputBaseClass} w-20`}
                  />
                </div>
              )
            })}
            <FormField label="Refund mode">
              <select value={refundMode} onChange={(e) => setRefundMode(e.target.value)} className={inputBaseClass}>
                <option value="CASH">Cash Refund</option>
                <option value="UPI">UPI Refund</option>
                <option value="CARD">Card Reversal</option>
                <option value="STORE_CREDIT">Store Credit</option>
              </select>
            </FormField>
            <FormField label="Reason / Notes">
              <input
                type="text"
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder="e.g. Size mismatch, customer return"
                className={inputBaseClass}
              />
            </FormField>
          </div>
        )}
      </Drawer>

      <Drawer
        open={showExchangeModal && !!selectedSale}
        onClose={() => setShowExchangeModal(false)}
        title="Size / Colour Exchange"
        subtitle="Swap a sold pair for another size or variant"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowExchangeModal(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={exchangeMutation.isPending}
              onClick={() => {
                if (!selectedSale || !exchangeItemId || !replacementVariantId) {
                  toast.error('Select the original item and replacement SKU')
                  return
                }
                const orig = (selectedSale.items || []).find((it: any) => it.id === exchangeItemId)
                if (!orig) return
                exchangeMutation.mutate({
                  id: selectedSale.id,
                  body: {
                    returnItem: {
                      saleItemId: orig.id,
                      variantId: orig.variant_id,
                      quantity: exchangeQty,
                    },
                    newItem: {
                      variantId: replacementVariantId,
                      quantity: exchangeQty,
                    },
                    notes: exchangeNotes.trim() || undefined,
                  },
                })
              }}
            >
              Complete Exchange
            </Button>
          </>
        }
      >
        {selectedSale && (
          <div className="space-y-4 text-sm">
            <FormField label="Item to return">
              <select value={exchangeItemId} onChange={(e) => setExchangeItemId(e.target.value)} className={inputBaseClass}>
                {(selectedSale.items || [])
                  .filter((it: any) => Number(it.quantity) - Number(it.returnedQty || 0) > 0)
                  .map((it: any) => (
                    <option key={it.id} value={it.id}>
                      {it.article_name || it.sku} ({it.size_label || ''} {it.colour_name || ''}) — {it.sku}
                    </option>
                  ))}
              </select>
            </FormField>
            <FormField label="Quantity to exchange">
              <input
                type="number"
                min={1}
                value={exchangeQty}
                onChange={(e) => setExchangeQty(Math.max(1, parseInt(e.target.value || '1', 10) || 1))}
                className={inputBaseClass}
              />
            </FormField>
            <FormField label="Search replacement SKU / article / size">
              <input
                type="text"
                value={exchangeSearch}
                onChange={(e) => setExchangeSearch(e.target.value)}
                placeholder="Type SKU, size, or article name…"
                className={inputBaseClass}
              />
            </FormField>
            <FormField label="Replacement size / variant">
              <select value={replacementVariantId} onChange={(e) => setReplacementVariantId(e.target.value)} className={inputBaseClass}>
                <option value="">Select replacement variant…</option>
                {(Array.isArray(variantsList) ? variantsList : [])
                  .filter((v: any) => {
                    const q = exchangeSearch.trim().toLowerCase()
                    if (!q) return true
                    return (
                      String(v.sku || '').toLowerCase().includes(q) ||
                      String(v.articleName || v.article?.name || '').toLowerCase().includes(q) ||
                      String(v.sizeLabel || v.size?.label || '').toLowerCase().includes(q)
                    )
                  })
                  .slice(0, 60)
                  .map((v: any) => (
                    <option key={v.id} value={v.id}>
                      {v.sku} · {v.article?.name || v.articleName || ''} ({v.size?.label || v.sizeLabel || ''} / {v.colour?.name || v.colourName || ''}) — {formatINR(v.sellingPrice ?? v.mrp ?? 0)}
                    </option>
                  ))}
              </select>
            </FormField>
            <FormField label="Exchange notes">
              <input
                type="text"
                value={exchangeNotes}
                onChange={(e) => setExchangeNotes(e.target.value)}
                placeholder="e.g. Customer needed Size 9 instead of Size 8"
                className={inputBaseClass}
              />
            </FormField>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={showCancelConfirm}
        onClose={() => setShowCancelConfirm(false)}
        onConfirm={() => {
          if (!selectedSale) return
          voidMutation.mutate({
            id: selectedSale.id,
            reason: cancelReason.trim() || 'Voided by Super Admin',
          })
        }}
        title="Void this invoice?"
        description="Voiding marks the invoice as VOIDED in the sales register."
        confirmLabel="Void Invoice"
        variant="danger"
        loading={voidMutation.isPending}
      />
    </div>
  )
}
