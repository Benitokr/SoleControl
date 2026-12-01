import { useState, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ReceiptText, Plus, CheckCircle2, Truck, Pencil, RotateCcw } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, StatCard, FilterBar, DataTable, StatusBadge, Button,
  Drawer, StatusTracker, ConfirmDialog, HubTabs, FormField, ColumnDef, inputBaseClass,
} from '../components/ui'

export function PurchasesPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const qc = useQueryClient()

  const tabParam = searchParams.get('tab')
  const activeTab = tabParam === 'orders' ? 'orders' : tabParam === 'overview' ? 'overview' : 'bills'
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [selectedBill, setSelectedBill] = useState<any | null>(null)
  const [confirmFinalise, setConfirmFinalise] = useState<any | null>(null)
  const [showReturnForm, setShowReturnForm] = useState(false)
  const [returnReason, setReturnReason] = useState('Defective / damaged inward')
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({})

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['purchases'],
    queryFn: () => api.get('/purchases').then((r) => r.data?.data ?? []),
  })

  const { data: billDetail } = useQuery({
    queryKey: ['purchase-detail', selectedBill?.id],
    queryFn: () => api.get(`/purchases/${selectedBill.id}`).then((r) => r.data?.data ?? null),
    enabled: Boolean(selectedBill?.id),
  })

  const bills: any[] = Array.isArray(data) ? data : []

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return bills.filter((b) => {
      const status = String(b.status || 'DRAFT').toUpperCase()
      if (activeTab === 'orders' && !['ORDERED', 'PARTIALLY_RECEIVED', 'DRAFT'].includes(status)) {
        return false
      }
      if (statusFilter !== 'ALL' && status !== statusFilter) return false
      if (!q) return true
      const doc = String(b.document_number || b.docNumber || b.vendorBillNo || b.id || '').toLowerCase()
      const vendor = String(b.vendor?.name || b.vendor_name || b.vendorName || '').toLowerCase()
      return doc.includes(q) || vendor.includes(q)
    })
  }, [bills, activeTab, statusFilter, search])

  const finaliseMutation = useMutation({
    mutationFn: (id: string) => api.post(`/purchases/${id}/finalise`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchases'] })
      qc.invalidateQueries({ queryKey: ['purchase-detail', selectedBill?.id] })
      qc.invalidateQueries({ queryKey: ['inventory-stock'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('Stock received and purchase bill finalised')
      setConfirmFinalise(null)
      setSelectedBill(null)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to finalise purchase bill')),
  })

  const returnMutation = useMutation({
    mutationFn: ({ id, items, reason }: { id: string; items: { variantId: string; quantity: number }[]; reason: string }) =>
      api.post(`/purchases/${id}/return`, { items, reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchases'] })
      qc.invalidateQueries({ queryKey: ['inventory-stock'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('Purchase return recorded and stock reversed')
      setShowReturnForm(false)
      setReturnQtys({})
      setSelectedBill(null)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to record purchase return')),
  })

  const totalValue = bills.reduce((s, b) => s + Number(b.total_amount ?? b.totalAmount ?? 0), 0)
  const draftCount = bills.filter((b) => String(b.status || '').toUpperCase() === 'DRAFT').length
  const finalisedCount = bills.filter((b) =>
    ['FINALISED', 'FINALIZED', 'RECEIVED'].includes(String(b.status || '').toUpperCase())
  ).length

  const columns: ColumnDef<any>[] = [
    {
      id: 'doc',
      header: 'Bill / PO no.',
      sortable: true,
      accessor: (r) => r.document_number || r.docNumber || r.vendorBillNo || r.id,
      cell: (r) => (
        <span className="font-mono text-xs font-medium text-indigo-700">
          {r.document_number || r.docNumber || r.vendorBillNo || String(r.id).slice(0, 10)}
        </span>
      ),
    },
    {
      id: 'vendor',
      header: 'Vendor',
      sortable: true,
      accessor: (r) => r.vendor?.name || r.vendor_name || r.vendorName || 'Vendor',
      cell: (r) => (
        <span className="font-medium text-slate-900">
          {r.vendor?.name || r.vendor_name || r.vendorName || 'Vendor'}
        </span>
      ),
    },
    {
      id: 'date',
      header: 'Bill date',
      sortable: true,
      accessor: (r) => r.billDate || r.bill_date || r.created_at || r.createdAt || '',
      cell: (r) => (
        <span className="tabular-nums text-slate-600">
          {formatDateIN(r.billDate || r.bill_date || r.created_at || r.createdAt)}
        </span>
      ),
    },
    {
      id: 'class',
      header: 'Tax class',
      accessor: (r) => r.purchaseClass || r.purchase_class || 'A',
      cell: (r) => (
        <span className="text-xs text-slate-600">
          {(r.purchaseClass || r.purchase_class || 'A') === 'A' ? 'Class A (GST)' : 'Class B (Non-GST)'}
        </span>
      ),
    },
    {
      id: 'total',
      header: 'Grand total',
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
      accessor: (r) => r.status || 'DRAFT',
      cell: (r) => <StatusBadge status={r.status || 'DRAFT'} />,
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title={activeTab === 'orders' ? 'Purchase Orders' : 'Purchase Bills & Goods Inward'}
        description="Manage supplier purchase orders, inward footwear size runs, and GST billing."
        breadcrumbs={[{ label: 'Purchasing' }, { label: activeTab === 'orders' ? 'Purchase Orders' : 'Purchase Bills' }]}
        primaryAction={
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => navigate('/purchases/new')}
          >
            New Purchase Bill
          </Button>
        }
      />

      {/* Hub Tabs */}
      <HubTabs
        tabs={[
          { key: 'overview', label: 'Overview', active: activeTab === 'overview', onClick: () => setSearchParams({ tab: 'overview' }) },
          { key: 'orders', label: 'Purchase Orders', active: activeTab === 'orders', onClick: () => setSearchParams({ tab: 'orders' }) },
          { key: 'bills', label: 'Purchase Bills / GRN', active: activeTab === 'bills', onClick: () => setSearchParams({}) },
          { key: 'vendors', label: 'Vendors', to: '/vendors' },
        ]}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total bills" value={bills.length} subtext="Purchase documents" icon={<ReceiptText className="w-4 h-4" />} tone="teal" />
        <StatCard label="Total inward value" value={formatINR(totalValue)} subtext="Cumulative value" tone="success" />
        <StatCard label="Draft / Pending GRN" value={draftCount} subtext="Awaiting finalisation" tone={draftCount > 0 ? 'warning' : 'default'} />
        <StatCard label="Finalised / Received" value={finalisedCount} subtext="Posted to stock" icon={<Truck className="w-4 h-4" />} />
      </div>

      {activeTab === 'overview' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Needs attention</h2>
            {draftCount === 0 ? (
              <p className="text-sm text-slate-500">All purchase bills have been received into stock.</p>
            ) : (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between text-sm">
                <span className="text-amber-900">{draftCount} draft bills awaiting goods receipt</span>
                <Button size="sm" variant="outline" onClick={() => setSearchParams({})}>
                  Review bills
                </Button>
              </div>
            )}
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Recent purchase bills</h2>
              <button type="button" onClick={() => setSearchParams({})} className="text-xs font-medium text-indigo-700 hover:underline">
                View all
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {bills.slice(0, 5).map((b, i) => (
                <div key={b.id || i} className="py-2 flex items-center justify-between text-sm">
                  <span className="font-mono text-xs text-indigo-700">{b.document_number || b.docNumber || String(b.id).slice(0, 10)}</span>
                  <span className="font-semibold tabular-nums">{formatINR(b.total_amount ?? b.totalAmount ?? 0)}</span>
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
        searchPlaceholder="Search by bill number or vendor name…"
        chips={[
          { key: 'ALL', label: 'All', count: bills.length },
          { key: 'DRAFT', label: 'Draft', count: draftCount },
          { key: 'FINALISED', label: 'Finalised', count: finalisedCount },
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
        onRowClick={(row) => setSelectedBill(row)}
        exportFilename="solecontrol-purchases"
        emptyIcon={<ReceiptText className="w-6 h-6" />}
        emptyTitle="No purchase bills recorded"
        emptyDescription="Create a purchase bill using the full-page SizeRunGrid inward form."
        emptyAction={
          <Button variant="primary" onClick={() => navigate('/purchases/new')}>
            New Purchase Bill
          </Button>
        }
      />
        </>
      )}

      <Drawer
        open={!!selectedBill}
        onClose={() => {
          setSelectedBill(null)
          setShowReturnForm(false)
          setReturnQtys({})
        }}
        title={`Purchase Bill ${selectedBill?.documentNumber || selectedBill?.document_number || selectedBill?.billNumber || selectedBill?.docNumber || ''}`}
        subtitle={selectedBill ? `Vendor: ${billDetail?.vendor?.name || selectedBill.vendor?.name || selectedBill.vendor_name || selectedBill.vendorName || 'Vendor'}` : undefined}
        width="lg"
        footer={
          selectedBill && (
            <>
              <Button variant="outline" onClick={() => setSelectedBill(null)}>
                Close
              </Button>
              {String(selectedBill.status || '').toUpperCase() === 'DRAFT' && (
                <>
                  <Button
                    variant="outline"
                    icon={<Pencil className="w-4 h-4" />}
                    onClick={() => navigate(`/purchases/new?edit=${selectedBill.id}`)}
                  >
                    Edit Draft
                  </Button>
                  <Button
                    variant="primary"
                    icon={<CheckCircle2 className="w-4 h-4" />}
                    onClick={() => setConfirmFinalise(selectedBill)}
                  >
                    Receive Stock & Finalise
                  </Button>
                </>
              )}
              {['FINALISED', 'FINALIZED'].includes(String(selectedBill.status || '').toUpperCase()) && !showReturnForm && (
                <Button
                  variant="outline"
                  icon={<RotateCcw className="w-4 h-4" />}
                  onClick={() => setShowReturnForm(true)}
                >
                  Record Return
                </Button>
              )}
            </>
          )
        }
      >
        {selectedBill && (() => {
          const activeBill = billDetail || selectedBill
          const lineItems: any[] = Array.isArray(activeBill.items) ? activeBill.items : []
          const isFinalised = ['FINALISED', 'FINALIZED'].includes(String(activeBill.status || '').toUpperCase())
          return (
            <div className="space-y-4 text-sm">
              <StatusTracker
                steps={['Draft', 'Ordered', 'Partially received', 'Received', 'Billed']}
                currentStep={isFinalised ? 'Billed' : 'Draft'}
              />

              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <div>
                  <p className="text-xs text-slate-500">Bill date</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {formatDateIN(activeBill.billDate || activeBill.created_at || activeBill.createdAt)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Grand total</p>
                  <p className="text-base font-semibold tabular-nums text-indigo-700 mt-0.5">
                    {formatINR(activeBill.total_amount ?? activeBill.totalAmount ?? 0)}
                  </p>
                </div>
              </div>

              {lineItems.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    Inwarded line items ({lineItems.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {lineItems.map((it: any, idx: number) => (
                      <div key={it.id || idx} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-mono text-xs text-slate-800">{it.variant?.sku || it.sku || it.variantId}</p>
                          <p className="text-xs text-slate-500">
                            {it.variant?.article?.name || it.articleName || it.article_name || 'Footwear'} · Qty: {it.quantity}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          {showReturnForm && isFinalised && (
                            <input
                              type="number"
                              min={0}
                              max={Number(it.quantity || 0)}
                              value={returnQtys[it.variantId] ?? 0}
                              onChange={(e) =>
                                setReturnQtys((p) => ({ ...p, [it.variantId]: Number(e.target.value) }))
                              }
                              className="w-16 h-8 px-2 border border-slate-200 rounded text-right text-xs tabular-nums"
                              placeholder="Ret"
                            />
                          )}
                          <span className="font-medium tabular-nums">
                            {formatINR(Number(it.unitCost ?? it.costPrice ?? 0) * Number(it.quantity ?? 1))}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {showReturnForm && isFinalised && (
                <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/50 space-y-3">
                  <FormField label="Return reason" required>
                    <input
                      type="text"
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      className={inputBaseClass}
                    />
                  </FormField>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setShowReturnForm(false)}>
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={returnMutation.isPending}
                      onClick={() => {
                        const itemsToReturn = Object.entries(returnQtys)
                          .filter(([, q]) => Number(q) > 0)
                          .map(([variantId, quantity]) => ({ variantId, quantity: Number(quantity) }))
                        if (itemsToReturn.length === 0) {
                          toast.error('Enter at least 1 return quantity')
                          return
                        }
                        returnMutation.mutate({
                          id: activeBill.id,
                          items: itemsToReturn,
                          reason: returnReason.trim() || 'Purchase return',
                        })
                      }}
                    >
                      Confirm Return
                    </Button>
                  </div>
                </div>
              )}

              {isFinalised && !showReturnForm && (
                <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  This bill is finalised and read-only. To return defective pairs to the supplier, click Record Return.
                </p>
              )}
            </div>
          )
        })()}
      </Drawer>

      <ConfirmDialog
        open={!!confirmFinalise}
        onClose={() => setConfirmFinalise(null)}
        onConfirm={() => confirmFinalise && finaliseMutation.mutate(confirmFinalise.id)}
        title="Receive stock & finalise bill?"
        description="Finalising posts stock balances, generates barcodes, and updates vendor payables. After finalising, the bill becomes read-only."
        confirmLabel="Receive Stock"
        variant="primary"
        loading={finaliseMutation.isPending}
      />
    </div>
  )
}
