import { useState, useMemo, useEffect } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Boxes, SlidersHorizontal, ChevronDown, ChevronRight, Layers, List, ClipboardCheck, CheckCircle2,
} from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, StatCard, FilterBar, DataTable, Button, Drawer, StatusBadge, ConfirmDialog,
  FormField, SearchableCombobox, QuantityStepper, EmptyState, ErrorState,
  TableSkeleton, HubTabs, ColumnDef, inputBaseClass,
} from '../components/ui'
import { SizeRunGrid, DEFAULT_UK_SIZES, ColourSwatch, StockBadge } from '../components/footwear'

export function InventoryPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')
  const hubTab: 'overview' | 'stock' | 'adjustments' | 'audits' | 'valuation' =
    rawTab === 'overview' || rawTab === 'adjustments' || rawTab === 'audits' || rawTab === 'valuation'
      ? rawTab
      : 'stock'
  const urlFilter = searchParams.get('filter')

  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>(() =>
    urlFilter === 'LOW' ? 'flat' : 'grouped'
  )
  const [search, setSearch] = useState('')
  const [stockFilter, setStockFilter] = useState(() =>
    urlFilter && ['IN_STOCK', 'LOW', 'OUT'].includes(urlFilter) ? urlFilter : 'ALL'
  )
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (urlFilter && ['IN_STOCK', 'LOW', 'OUT'].includes(urlFilter)) {
      setStockFilter(urlFilter)
      setViewMode('flat')
    }
  }, [urlFilter])

  // Stock adjustment drawer
  const [showAdjDrawer, setShowAdjDrawer] = useState(false)
  const [adjSku, setAdjSku] = useState('')
  const [adjLocationId, setAdjLocationId] = useState('')
  const [adjQty, setAdjQty] = useState(1)
  const [adjReason, setAdjReason] = useState('Physical audit cycle discrepancy')
  const [confirmAdjOpen, setConfirmAdjOpen] = useState(false)

  // Stock audit drawers & state
  const [showAuditCreateDrawer, setShowAuditCreateDrawer] = useState(false)
  const [auditLocId, setAuditLocId] = useState('')
  const [auditNotes, setAuditNotes] = useState('')
  const [selectedAuditId, setSelectedAuditId] = useState<string | null>(null)
  const [confirmApproveAudit, setConfirmApproveAudit] = useState(false)
  const [lineCounts, setLineCounts] = useState<Record<string, number>>({})

  // Item detail drawer
  const [selectedItem, setSelectedItem] = useState<any | null>(null)

  const { data: stockData, isLoading, error, refetch } = useQuery({
    queryKey: ['inventory-stock'],
    queryFn: () => api.get('/inventory/stock').then((r) => r.data?.data ?? []),
  })

  const { data: locationsData } = useQuery({
    queryKey: ['locations'],
    queryFn: () => api.get('/locations').then((r) => r.data?.data ?? []),
  })

  const { data: variantsData } = useQuery({
    queryKey: ['masters', 'variants'],
    queryFn: () => api.get('/masters/variants').then((r) => r.data?.data ?? []),
  })

  const { data: adjustmentsData, isLoading: adjLoading } = useQuery({
    queryKey: ['inventory-adjustments'],
    queryFn: () => api.get('/inventory/adjustments').then((r) => r.data?.data ?? []),
  })

  const { data: auditsData, isLoading: auditsLoading } = useQuery({
    queryKey: ['inventory-audits'],
    queryFn: () => api.get('/inventory/audits').then((r) => r.data?.data ?? []),
  })

  const { data: valuationData, isLoading: valLoading } = useQuery({
    queryKey: ['inventory-valuation'],
    queryFn: () => api.get('/inventory/valuation').then((r) => r.data?.data ?? null),
    enabled: hubTab === 'valuation',
  })

  const { data: auditDetail, isLoading: auditDetailLoading } = useQuery({
    queryKey: ['inventory-audit-detail', selectedAuditId],
    queryFn: () => api.get(`/inventory/audits/${selectedAuditId}`).then((r) => r.data?.data ?? null),
    enabled: Boolean(selectedAuditId),
  })

  const selectedVariantId = selectedItem?.variantId || selectedItem?.variant_id || selectedItem?.id || ''
  const { data: ledgerData, isLoading: ledgerLoading } = useQuery({
    queryKey: ['inventory-ledger', selectedVariantId],
    queryFn: () => api.get(`/inventory/stock/ledger/${selectedVariantId}`).then((r) => r.data?.data ?? []),
    enabled: Boolean(selectedVariantId),
  })

  const stockRows: any[] = Array.isArray(stockData) ? stockData : []
  const locations: any[] = Array.isArray(locationsData) ? locationsData : []
  const catalogVariants: any[] = Array.isArray(variantsData) ? variantsData : []
  const adjustments: any[] = Array.isArray(adjustmentsData) ? adjustmentsData : []
  const audits: any[] = Array.isArray(auditsData) ? auditsData : []
  const ledgerRows: any[] = Array.isArray(ledgerData) ? ledgerData : []

  const allPickerVariants = useMemo(() => {
    const map = new Map<string, any>()
    catalogVariants.forEach((v) => {
      if (v.sku) map.set(v.sku, { ...v, quantity: Number(v.quantity ?? 0) })
    })
    stockRows.forEach((s) => {
      if (s.sku) map.set(s.sku, { ...map.get(s.sku), ...s })
    })
    return Array.from(map.values())
  }, [catalogVariants, stockRows])

  const filteredFlat = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allPickerVariants.filter((s) => {
      const qty = Number(s.quantity ?? 0)
      if (stockFilter === 'IN_STOCK' && qty <= 5) return false
      if (stockFilter === 'LOW' && (qty <= 0 || qty > 5)) return false
      if (stockFilter === 'OUT' && qty > 0) return false
      if (!q) return true
      return (
        String(s.sku || '').toLowerCase().includes(q) ||
        String(s.article_name || s.articleName || '').toLowerCase().includes(q) ||
        String(s.colour || s.colour_name || '').toLowerCase().includes(q)
      )
    })
  }, [allPickerVariants, search, stockFilter])

  const groupedArticles = useMemo(() => {
    const artMap = new Map<string, any>()
    filteredFlat.forEach((row) => {
      const artName = row.article_name || row.articleName || row.sku || 'Footwear'
      const colour = row.colour_name || row.colour || 'Standard'
      const size = row.size_label || row.size || 'UK 8'
      if (!artMap.has(artName)) {
        artMap.set(artName, {
          articleName: artName,
          totalQty: 0,
          costValue: 0,
          mrpValue: 0,
          colours: new Map<string, Record<string, number>>(),
          items: [],
        })
      }
      const art = artMap.get(artName)
      const qty = Number(row.quantity ?? 0)
      art.totalQty += qty
      art.costValue += qty * Number(row.cost_price ?? row.costPrice ?? 0)
      art.mrpValue += qty * Number(row.selling_price ?? row.mrp ?? 0)
      art.items.push(row)
      if (!art.colours.has(colour)) {
        art.colours.set(colour, {})
      }
      const sizeMap = art.colours.get(colour)!
      sizeMap[size] = (sizeMap[size] || 0) + qty
    })
    return Array.from(artMap.values()).map((a) => ({
      ...a,
      colourEntries: Array.from(a.colours.entries()) as [string, Record<string, number>][],
    }))
  }, [filteredFlat])

  const totalPairs = allPickerVariants.reduce((s, r) => s + Number(r.quantity ?? 0), 0)
  const totalCost = allPickerVariants.reduce(
    (s, r) => s + Number(r.quantity ?? 0) * Number(r.cost_price ?? r.costPrice ?? 0),
    0
  )
  const totalMrp = allPickerVariants.reduce(
    (s, r) => s + Number(r.quantity ?? 0) * Number(r.selling_price ?? r.mrp ?? 0),
    0
  )

  const adjustMutation = useMutation({
    mutationFn: (payload: { reason: string; items: { variantId: string; locationId: string; delta: number }[] }) =>
      api.post('/inventory/adjustments', payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-stock'] })
      qc.invalidateQueries({ queryKey: ['inventory-adjustments'] })
      qc.invalidateQueries({ queryKey: ['inventory-valuation'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      toast.success('Stock adjustment posted')
      setConfirmAdjOpen(false)
      setShowAdjDrawer(false)
      setAdjSku('')
      setAdjQty(1)
    },
    onError: (err) => {
      setConfirmAdjOpen(false)
      toast.error(getApiErrorMessage(err, 'Failed to post stock adjustment'))
    },
  })

  const createAuditMutation = useMutation({
    mutationFn: () =>
      api.post('/inventory/audits', {
        locationId: auditLocId || undefined,
        notes: auditNotes.trim() || undefined,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['inventory-audits'] })
      toast.success('Stock audit session created')
      setShowAuditCreateDrawer(false)
      setAuditNotes('')
      const createdId = res.data?.data?.id
      if (createdId) setSelectedAuditId(createdId)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to create audit')),
  })

  const updateAuditLineMutation = useMutation({
    mutationFn: ({ auditId, lineId, countedQty }: { auditId: string; lineId: string; countedQty: number }) =>
      api.put(`/inventory/audits/${auditId}/lines/${lineId}`, { countedQty }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-audit-detail', selectedAuditId] })
      toast.success('Count saved')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to update audit line')),
  })

  const approveAuditMutation = useMutation({
    mutationFn: (auditId: string) => api.post(`/inventory/audits/${auditId}/approve`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory-audits'] })
      qc.invalidateQueries({ queryKey: ['inventory-audit-detail', selectedAuditId] })
      qc.invalidateQueries({ queryKey: ['inventory-stock'] })
      toast.success('Audit approved and stock variances posted')
      setConfirmApproveAudit(false)
    },
    onError: (err) => {
      setConfirmApproveAudit(false)
      toast.error(getApiErrorMessage(err, 'Failed to approve audit'))
    },
  })

  const columns: ColumnDef<any>[] = [
    {
      id: 'sku',
      header: 'SKU',
      sortable: true,
      accessor: (r) => r.sku,
      cell: (r) => <span className="font-mono text-xs font-medium text-indigo-700">{r.sku}</span>,
    },
    {
      id: 'article',
      header: 'Article',
      sortable: true,
      accessor: (r) => r.article_name || r.articleName || '',
      cell: (r) => (
        <span className="font-medium text-slate-900">
          {r.article_name || r.articleName || 'Footwear'}
        </span>
      ),
    },
    {
      id: 'size',
      header: 'Size',
      sortable: true,
      accessor: (r) => r.size_label || r.size || '',
      cell: (r) => <span className="text-slate-700">{r.size_label || r.size || 'UK 8'}</span>,
    },
    {
      id: 'colour',
      header: 'Colour',
      cell: (r) => <ColourSwatch name={r.colour_name || r.colour || 'Standard'} />,
    },
    {
      id: 'qty',
      header: 'On hand',
      align: 'right',
      sortable: true,
      accessor: (r) => Number(r.quantity ?? 0),
      cell: (r) => <StockBadge quantity={Number(r.quantity ?? 0)} />,
    },
    {
      id: 'mrp',
      header: 'Retail MRP',
      align: 'right',
      sortable: true,
      accessor: (r) => Number(r.selling_price ?? r.mrp ?? 0),
      cell: (r) => formatINR(r.selling_price ?? r.mrp ?? 0),
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Warehouse Inventory & Stock"
        description="Live footwear balances grouped by article and size run, with location tracking and cycle adjustments."
        breadcrumbs={[{ label: 'Inventory' }, { label: hubTab === 'overview' ? 'Overview' : 'Stock' }]}
        secondaryActions={
          hubTab === 'stock' ? (
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={
                  viewMode === 'grouped'
                    ? 'px-2.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white inline-flex items-center gap-1'
                    : 'px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1'
                }
              >
                <Layers className="w-3.5 h-3.5" />
                Size Run
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                className={
                  viewMode === 'flat'
                    ? 'px-2.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white inline-flex items-center gap-1'
                    : 'px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1'
                }
              >
                <List className="w-3.5 h-3.5" />
                Flat SKUs
              </button>
            </div>
          ) : undefined
        }
        primaryAction={
          <Button
            variant="primary"
            icon={<SlidersHorizontal className="w-4 h-4" />}
            onClick={() => setShowAdjDrawer(true)}
          >
            Adjust Stock
          </Button>
        }
      />

      <HubTabs
        tabs={[
          { key: 'overview', label: 'Overview', active: hubTab === 'overview', onClick: () => setSearchParams({ tab: 'overview' }) },
          { key: 'stock', label: 'Stock Balances', active: hubTab === 'stock', onClick: () => setSearchParams({}) },
          { key: 'adjustments', label: 'Adjustments', active: hubTab === 'adjustments', onClick: () => setSearchParams({ tab: 'adjustments' }) },
          { key: 'audits', label: 'Stock Audits', active: hubTab === 'audits', onClick: () => setSearchParams({ tab: 'audits' }) },
          { key: 'valuation', label: 'Valuation', active: hubTab === 'valuation', onClick: () => setSearchParams({ tab: 'valuation' }) },
          { key: 'display', label: 'Display Stock', to: '/display' },
          { key: 'transfers', label: 'Transfers', to: '/transfers' },
          { key: 'damage', label: 'Damaged Goods', to: '/damage' },
          { key: 'ageing', label: 'Ageing & Clearance', to: '/ageing' },
          { key: 'barcodes', label: 'Barcodes', to: '/barcodes' },
        ]}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Active SKUs" value={allPickerVariants.length} subtext="Catalog variants" icon={<Boxes className="w-4 h-4" />} tone="teal" />
        <StatCard label="Total pairs on hand" value={totalPairs.toLocaleString('en-IN')} subtext="Across warehouse" tone="success" />
        <StatCard label="Weighted cost value" value={formatINR(totalCost)} subtext="At purchase cost" />
        <StatCard label="Retail MRP value" value={formatINR(totalMrp)} subtext="Gross shelf value" />
      </div>

      {hubTab === 'overview' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Needs attention</h2>
            {allPickerVariants.filter((x) => Number(x.quantity ?? 0) <= 5).length === 0 ? (
              <p className="text-sm text-slate-500">All SKUs are healthy above 5 pairs.</p>
            ) : (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between text-sm">
                <span className="text-amber-900">
                  {allPickerVariants.filter((x) => Number(x.quantity ?? 0) <= 5).length} SKUs at ≤5 pairs
                </span>
                <Button size="sm" variant="outline" onClick={() => setSearchParams({ filter: 'LOW' })}>
                  View low stock
                </Button>
              </div>
            )}
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Quick inventory actions</h2>
              <button type="button" onClick={() => setSearchParams({})} className="text-xs font-medium text-indigo-700 hover:underline">
                View all stock
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => navigate('/purchases/new')}>Inward Purchase</Button>
              <Button size="sm" variant="outline" onClick={() => navigate('/transfers')}>Transfer Stock</Button>
              <Button size="sm" variant="outline" onClick={() => navigate('/barcodes')}>Print Labels</Button>
              <Button size="sm" variant="outline" onClick={() => setSearchParams({ tab: 'audits' })}>Stock Audits</Button>
            </div>
          </div>
        </div>
      ) : hubTab === 'adjustments' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Stock Adjustments History</h2>
            <Button variant="primary" size="sm" icon={<SlidersHorizontal className="w-3.5 h-3.5" />} onClick={() => setShowAdjDrawer(true)}>
              New Adjustment
            </Button>
          </div>
          <DataTable
            data={adjustments}
            columns={[
              { id: 'date', header: 'Date', cell: (r: any) => formatDateIN(r.createdAt || r.created_at || new Date()) },
              { id: 'reason', header: 'Reason', cell: (r: any) => <span className="font-medium text-slate-900">{r.reason}</span> },
              { id: 'notes', header: 'Notes', cell: (r: any) => <span className="text-slate-500">{r.notes || '—'}</span> },
              { id: 'status', header: 'Status', cell: (r: any) => <StatusBadge status={r.status || 'APPROVED'} /> },
            ]}
            getRowId={(r, i) => r.id || String(i)}
            isLoading={adjLoading}
            emptyIcon={<SlidersHorizontal className="w-6 h-6" />}
            emptyTitle="No stock adjustments yet"
            emptyDescription="Post cycle count gains or damage write-offs from Adjust Stock."
          />
        </div>
      ) : hubTab === 'audits' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Physical Stock Audits</h2>
              <p className="text-xs text-slate-500">Create a cycle count, record physical quantities, and approve variances.</p>
            </div>
            <Button variant="primary" size="sm" icon={<ClipboardCheck className="w-3.5 h-3.5" />} onClick={() => setShowAuditCreateDrawer(true)}>
              Start New Audit
            </Button>
          </div>
          <DataTable
            data={audits}
            columns={[
              { id: 'date', header: 'Created', cell: (r: any) => formatDateIN(r.createdAt || r.created_at || new Date()) },
              { id: 'notes', header: 'Notes', cell: (r: any) => <span className="font-medium text-slate-900">{r.notes || 'Cycle Audit'}</span> },
              { id: 'status', header: 'Status', cell: (r: any) => <StatusBadge status={r.status || 'OPEN'} /> },
            ]}
            getRowId={(r, i) => r.id || String(i)}
            isLoading={auditsLoading}
            onRowClick={(r: any) => {
              setLineCounts({})
              setSelectedAuditId(r.id)
            }}
            emptyIcon={<ClipboardCheck className="w-6 h-6" />}
            emptyTitle="No stock audits yet"
            emptyDescription="Start an audit session to count physical footwear stock by location."
          />
        </div>
      ) : hubTab === 'valuation' ? (
        <div className="space-y-4">
          {valLoading ? (
            <TableSkeleton rows={5} />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <StatCard label="Total pairs" value={totalPairs.toLocaleString('en-IN')} tone="teal" />
                <StatCard label="Total cost valuation" value={formatINR(valuationData?.costValue ?? totalCost)} />
                <StatCard label="Total retail value" value={formatINR(valuationData?.mrpValue ?? totalMrp)} tone="success" />
              </div>
              <DataTable
                data={Array.isArray(valuationData?.items) ? valuationData.items : allPickerVariants}
                columns={[
                  { id: 'sku', header: 'SKU', cell: (r: any) => <span className="font-mono text-xs text-indigo-700">{r.sku}</span> },
                  { id: 'qty', header: 'Qty', align: 'right', cell: (r: any) => <span className="tabular-nums">{r.quantity ?? 0}</span> },
                  { id: 'cost', header: 'Unit Cost', align: 'right', cell: (r: any) => formatINR(r.costPrice ?? r.cost_price ?? 0) },
                  { id: 'val', header: 'Cost Value', align: 'right', cell: (r: any) => formatINR(Number(r.quantity ?? 0) * Number(r.costPrice ?? r.cost_price ?? 0)) },
                ]}
                getRowId={(r, i) => r.variantId || r.sku || String(i)}
                emptyIcon={<Boxes className="w-6 h-6" />}
                emptyTitle="No valuation data"
                emptyDescription="Stock valuation updates automatically as purchases and sales post."
              />
            </>
          )}
        </div>
      ) : (
        <>
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by SKU, article name, or colour…"
            chips={[
              { key: 'ALL', label: 'All SKUs', count: allPickerVariants.length },
              {
                key: 'IN_STOCK',
                label: 'In stock',
                count: allPickerVariants.filter((x) => Number(x.quantity ?? 0) > 5).length,
              },
              {
                key: 'LOW',
                label: 'Low stock (1–5)',
                count: allPickerVariants.filter((x) => {
                  const q = Number(x.quantity ?? 0)
                  return q > 0 && q <= 5
                }).length,
              },
              {
                key: 'OUT',
                label: 'Out of stock',
                count: allPickerVariants.filter((x) => Number(x.quantity ?? 0) <= 0).length,
              },
            ]}
            activeChip={stockFilter}
            onChipChange={setStockFilter}
            onReset={() => {
              setSearch('')
              setStockFilter('ALL')
            }}
          />

          {viewMode === 'flat' ? (
            <DataTable
              data={filteredFlat}
              columns={columns}
              getRowId={(r, i) => r.sku || r.id || String(i)}
              isLoading={isLoading}
              error={error}
              onRetry={refetch}
              onRowClick={(r) => setSelectedItem(r)}
              exportFilename="solecontrol-stock"
            />
          ) : isLoading ? (
            <TableSkeleton rows={5} cols={4} />
          ) : error ? (
            <ErrorState message={getApiErrorMessage(error)} onRetry={refetch} />
          ) : groupedArticles.length === 0 ? (
            <EmptyState
              icon={<Boxes className="w-6 h-6" />}
              title="No stock items match"
              description="Adjust your search filter or inward footwear stock via Purchase Bills."
            />
          ) : (
            <div className="space-y-3">
              {groupedArticles.map((art) => {
                const expanded = expandedKeys[art.articleName] !== false
                return (
                  <div
                    key={art.articleName}
                    className="bg-white rounded-xl border border-slate-200 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedKeys((p) => ({ ...p, [art.articleName]: !expanded }))
                      }
                      className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 hover:bg-slate-50 text-left border-b border-slate-100"
                    >
                      <div className="flex items-center gap-2.5">
                        {expanded ? (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        )}
                        <span className="text-sm font-semibold text-slate-900">{art.articleName}</span>
                        <span className="text-xs text-slate-500">
                          ({art.colourEntries.length} {art.colourEntries.length === 1 ? 'colour' : 'colours'})
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        <StockBadge quantity={art.totalQty} />
                        <span className="tabular-nums text-slate-600">
                          Cost: <strong className="text-slate-900">{formatINR(art.costValue)}</strong>
                        </span>
                      </div>
                    </button>

                    {expanded && (
                      <div className="p-4 space-y-3">
                        {art.colourEntries.map(([colour, sizeMap]) => (
                          <div key={colour} className="space-y-1.5">
                            <ColourSwatch name={colour} />
                            <SizeRunGrid
                              readOnly
                              sizes={Array.from(new Set([...DEFAULT_UK_SIZES, ...Object.keys(sizeMap)]))}
                              values={sizeMap}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {/* Stock Adjustment Drawer */}
      <Drawer
        open={showAdjDrawer}
        onClose={() => setShowAdjDrawer(false)}
        title="Record Stock Adjustment"
        subtitle="Adjust warehouse balances with a mandatory audit reason."
        isDirty={Boolean(adjSku)}
        footer={
          <>
            <Button variant="outline" onClick={() => setShowAdjDrawer(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={adjustMutation.isPending}
              onClick={() => {
                if (!adjSku) {
                  toast.error('Please select a footwear SKU')
                  return
                }
                if (adjQty === 0) {
                  toast.error('Quantity adjustment cannot be 0')
                  return
                }
                if (!adjReason.trim()) {
                  toast.error('Reason is required')
                  return
                }
                setConfirmAdjOpen(true)
              }}
            >
              Post Adjustment
            </Button>
          </>
        }
      >
        <FormField label="Footwear SKU / Variant" required helperText="Includes catalog variants even at 0 stock.">
          <SearchableCombobox
            options={allPickerVariants.map((v) => ({
              value: v.sku,
              label: `${v.sku} — ${v.article_name || v.articleName || 'Footwear'}`,
              sublabel: `${v.size_label || v.size || 'UK 8'} · ${v.colour_name || v.colour || 'Standard'} · On-hand: ${v.quantity ?? 0}`,
            }))}
            value={adjSku}
            onChange={(sku) => {
              setAdjSku(sku)
              const matched = allPickerVariants.find((v) => v.sku === sku)
              if (matched?.locationId || matched?.location_id) {
                setAdjLocationId(matched.locationId || matched.location_id)
              }
            }}
            placeholder="Select footwear SKU…"
            searchPlaceholder="Search by SKU or article…"
          />
        </FormField>

        <FormField label="Location (optional)">
          <SearchableCombobox
            options={[
              { value: '', label: 'Default / Store Root' },
              ...locations.map((l: any) => ({ value: l.id, label: `${l.name} (${l.code})` })),
            ]}
            value={adjLocationId}
            onChange={setAdjLocationId}
            placeholder="Select rack/location…"
          />
        </FormField>

        <FormField label="Quantity adjustment (+ / -)" required helperText="Positive adds stock; negative writes off units.">
          <QuantityStepper value={adjQty} onChange={setAdjQty} min={-500} max={500} />
        </FormField>

        <FormField label="Reason" required>
          <SearchableCombobox
            options={[
              { value: 'Physical audit cycle discrepancy', label: 'Physical audit cycle discrepancy' },
              { value: 'Opening stock entry', label: 'Opening stock entry' },
              { value: 'Damaged in display shelf transfer', label: 'Damaged in display shelf transfer' },
              { value: 'Supplier consignment excess inward', label: 'Supplier consignment excess inward' },
              { value: 'Customer sample test write-off', label: 'Customer sample test write-off' },
            ]}
            value={adjReason}
            onChange={setAdjReason}
          />
        </FormField>

        {adjustments.length > 0 && (
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <h4 className="text-xs font-semibold text-slate-700">Recent adjustments</h4>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {adjustments.slice(0, 5).map((a: any, i: number) => (
                <div key={a.id || i} className="px-3 py-2 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono text-slate-800">{a.variant_sku || a.variantSku}</span>
                    <p className="text-slate-500">{a.reason}</p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {Number(a.quantity_change ?? a.quantityChange ?? 0) > 0 ? '+' : ''}
                    {a.quantity_change ?? a.quantityChange ?? 0}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Drawer>

      {/* Item Detail Drawer */}
      <Drawer
        open={!!selectedItem}
        onClose={() => setSelectedItem(null)}
        title={selectedItem?.article_name || selectedItem?.articleName || 'SKU Details'}
        subtitle={selectedItem?.sku}
      >
        {selectedItem && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <p className="text-xs text-slate-500">SKU</p>
                <p className="font-mono font-medium text-slate-900 mt-0.5">{selectedItem.sku}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">On hand</p>
                <div className="mt-0.5">
                  <StockBadge quantity={Number(selectedItem.quantity ?? 0)} />
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-500">Cost price</p>
                <p className="font-medium tabular-nums mt-0.5">
                  {formatINR(selectedItem.cost_price ?? selectedItem.costPrice ?? 0)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Retail MRP</p>
                <p className="font-medium tabular-nums mt-0.5">
                  {formatINR(selectedItem.selling_price ?? selectedItem.mrp ?? 0)}
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Location</p>
              <p className="font-medium text-slate-900 mt-0.5">
                {selectedItem.location_name || 'Main Warehouse'}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Updated: {formatDateIN(selectedItem.updated_at || new Date())}
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-700">Stock Movement Ledger</h4>
              {ledgerLoading ? (
                <TableSkeleton rows={3} />
              ) : ledgerRows.length === 0 ? (
                <p className="text-xs text-slate-500 p-3 border border-slate-200 rounded-lg text-center">
                  No stock movements recorded for this variant yet.
                </p>
              ) : (
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                  {ledgerRows.map((m: any, idx: number) => (
                    <div key={m.id || idx} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-slate-800">{m.type}</span>
                        <p className="text-slate-400">{formatDateIN(m.createdAt || m.created_at || new Date())}</p>
                      </div>
                      <span className={Number(m.quantity) >= 0 ? 'font-semibold text-emerald-700 tabular-nums' : 'font-semibold text-red-600 tabular-nums'}>
                        {Number(m.quantity) >= 0 ? `+${m.quantity}` : m.quantity}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Start Audit Drawer */}
      <Drawer
        open={showAuditCreateDrawer}
        onClose={() => setShowAuditCreateDrawer(false)}
        title="Start Physical Stock Audit"
        subtitle="Snapshots current system stock for counting."
        footer={
          <>
            <Button variant="outline" onClick={() => setShowAuditCreateDrawer(false)}>Cancel</Button>
            <Button variant="primary" loading={createAuditMutation.isPending} onClick={() => createAuditMutation.mutate()}>
              Create Audit Session
            </Button>
          </>
        }
      >
        <FormField label="Location scope (optional)">
          <SearchableCombobox
            options={[
              { value: '', label: 'All store locations' },
              ...locations.map((l: any) => ({ value: l.id, label: `${l.name} (${l.code})` })),
            ]}
            value={auditLocId}
            onChange={setAuditLocId}
          />
        </FormField>
        <FormField label="Audit notes">
          <input
            type="text"
            value={auditNotes}
            onChange={(e) => setAuditNotes(e.target.value)}
            placeholder="e.g. Bi-monthly cycle count"
            className={inputBaseClass}
          />
        </FormField>
      </Drawer>

      {/* Audit Detail Drawer */}
      <Drawer
        open={Boolean(selectedAuditId)}
        onClose={() => setSelectedAuditId(null)}
        title="Stock Audit Session"
        subtitle={auditDetail?.notes || selectedAuditId || ''}
        width="xl"
        footer={
          auditDetail?.status === 'OPEN' ? (
            <Button
              variant="primary"
              icon={<CheckCircle2 className="w-4 h-4" />}
              loading={approveAuditMutation.isPending}
              onClick={() => setConfirmApproveAudit(true)}
            >
              Approve & Post Variances
            </Button>
          ) : undefined
        }
      >
        {auditDetailLoading ? (
          <TableSkeleton rows={4} />
        ) : auditDetail ? (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span>Status</span>
              <StatusBadge status={auditDetail.status || 'OPEN'} />
            </div>
            {(auditDetail.lines || []).length === 0 ? (
              <p className="text-slate-500 text-center py-4">No stock lines snapshotted in this scope.</p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {(auditDetail.lines || []).map((ln: any) => {
                  const val = lineCounts[ln.id] ?? ln.countedQty ?? ln.snapshotQty ?? 0
                  return (
                    <div key={ln.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-mono text-slate-800">{ln.variantId}</p>
                        <p className="text-slate-500">System: {ln.snapshotQty} · Variance: {ln.variance ?? '—'}</p>
                      </div>
                      {auditDetail.status === 'OPEN' ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            value={val}
                            onChange={(e) => setLineCounts((p) => ({ ...p, [ln.id]: Number(e.target.value) }))}
                            className="w-20 h-8 px-2 border border-slate-200 rounded text-right tabular-nums"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            loading={updateAuditLineMutation.isPending}
                            onClick={() =>
                              updateAuditLineMutation.mutate({
                                auditId: auditDetail.id,
                                lineId: ln.id,
                                countedQty: Number(val),
                              })
                            }
                          >
                            Save
                          </Button>
                        </div>
                      ) : (
                        <span className="font-semibold tabular-nums">Counted: {ln.countedQty ?? ln.snapshotQty}</span>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={confirmAdjOpen}
        onClose={() => setConfirmAdjOpen(false)}
        onConfirm={() => {
          const matched = allPickerVariants.find((v) => v.sku === adjSku)
          const variantId = matched?.variantId || matched?.variant_id || matched?.id
          if (!variantId) {
            toast.error('Variant ID not found for selected SKU')
            setConfirmAdjOpen(false)
            return
          }
          adjustMutation.mutate({
            reason: adjReason.trim(),
            items: [{ variantId, locationId: adjLocationId || '', delta: Number(adjQty) }],
          })
        }}
        title="Confirm Stock Adjustment"
        description={`Post ${adjQty > 0 ? `+${adjQty}` : adjQty} units for ${adjSku}? This creates an immutable stock movement.`}
        confirmLabel="Post Adjustment"
        loading={adjustMutation.isPending}
      />

      <ConfirmDialog
        open={confirmApproveAudit}
        onClose={() => setConfirmApproveAudit(false)}
        onConfirm={() => selectedAuditId && approveAuditMutation.mutate(selectedAuditId)}
        title="Approve Stock Audit"
        description="Approving this audit will post stock variance movements and lock all audit lines."
        confirmLabel="Approve Audit"
        loading={approveAuditMutation.isPending}
      />
    </div>
  )
}
