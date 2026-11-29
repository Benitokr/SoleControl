import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Store, ArrowRightLeft, RotateCcw } from 'lucide-react'
import { api } from '../lib/api'
import { getApiErrorMessage } from '../lib/format'
import {
  PageHeader, StatCard, Button, Drawer, FormField, SearchableCombobox, FilterBar,
  QuantityStepper, EmptyState, ErrorState, Skeleton, StatusBadge, ConfirmDialog,
} from '../components/ui'

export function DisplayStockPage() {
  const qc = useQueryClient()
  const [showMoveDrawer, setShowMoveDrawer] = useState(false)
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'RETURNED'>('ACTIVE')
  const [variantId, setVariantId] = useState('')
  const [fromLocationId, setFromLocationId] = useState('')
  const [displayLocationId, setDisplayLocationId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [confirmReturnItem, setConfirmReturnItem] = useState<any | null>(null)

  const { data: displaysData, isLoading, error, refetch } = useQuery({
    queryKey: ['display-stock'],
    queryFn: () => api.get('/display-stock').then((r) => r.data?.data ?? []),
  })

  const { data: stockData } = useQuery({
    queryKey: ['inventory-stock'],
    queryFn: () => api.get('/inventory/stock').then((r) => r.data?.data ?? []),
  })

  const { data: locationsData } = useQuery({
    queryKey: ['locations'],
    queryFn: () => api.get('/locations').then((r) => r.data?.data ?? []),
  })

  const displays: any[] = Array.isArray(displaysData) ? displaysData : []
  const stockVariants: any[] = Array.isArray(stockData) ? stockData : []
  const locations: any[] = Array.isArray(locationsData) ? locationsData : []

  const filteredDisplays = useMemo(() => {
    if (statusFilter === 'ALL') return displays
    return displays.filter((d) => String(d.status || 'ACTIVE').toUpperCase() === statusFilter)
  }, [displays, statusFilter])

  const groupedByShelf = useMemo(() => {
    const map = new Map<string, any[]>()
    filteredDisplays.forEach((d) => {
      const shelf = d.displayLocation?.name || d.display_location || d.displayLocationId || 'Display Shelf'
      if (!map.has(shelf)) map.set(shelf, [])
      map.get(shelf)!.push(d)
    })
    return Array.from(map.entries())
  }, [filteredDisplays])

  const allocateMutation = useMutation({
    mutationFn: () =>
      api.post('/display-stock/allocate', {
        variantId,
        fromLocationId,
        displayLocationId,
        quantity,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['display-stock'] })
      qc.invalidateQueries({ queryKey: ['inventory-stock'] })
      toast.success('Moved pairs to display shelf')
      setShowMoveDrawer(false)
      setVariantId('')
      setQuantity(1)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to allocate display stock')),
  })

  const returnMutation = useMutation({
    mutationFn: (id: string) => api.post(`/display-stock/${id}/return`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['display-stock'] })
      qc.invalidateQueries({ queryKey: ['inventory-stock'] })
      toast.success('Returned pair to warehouse')
      setConfirmReturnItem(null)
    },
    onError: (err) => {
      setConfirmReturnItem(null)
      toast.error(getApiErrorMessage(err, 'Failed to return display stock'))
    },
  })

  const activeDisplays = displays.filter((d) => String(d.status || 'ACTIVE').toUpperCase() === 'ACTIVE')
  const totalOnDisplay = activeDisplays.reduce((s, d) => s + Number(d.quantity ?? 1), 0)

  return (
    <div className="space-y-5">
      <PageHeader
        title="Display Stock"
        description="Track single-shoe or pair samples placed on retail shelves and return them to warehouse."
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Display Stock' }]}
        primaryAction={
          <Button
            variant="primary"
            icon={<ArrowRightLeft className="w-4 h-4" />}
            onClick={() => setShowMoveDrawer(true)}
          >
            Move to Display
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Units on display" value={totalOnDisplay} icon={<Store className="w-4 h-4" />} tone="teal" />
        <StatCard label="Display shelves" value={groupedByShelf.length} />
        <StatCard label="Active allocations" value={activeDisplays.length} />
      </div>

      <FilterBar
        chips={[
          { key: 'ACTIVE', label: 'Active', count: activeDisplays.length },
          { key: 'RETURNED', label: 'Returned' },
          { key: 'ALL', label: 'All', count: displays.length },
        ]}
        activeChip={statusFilter}
        onChipChange={(k) => setStatusFilter(k as 'ALL' | 'ACTIVE' | 'RETURNED')}
      />

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : error ? (
        <ErrorState message={getApiErrorMessage(error)} onRetry={refetch} />
      ) : groupedByShelf.length === 0 ? (
        <EmptyState
          icon={<Store className="w-6 h-6" />}
          title="No display allocations"
          description="Move footwear units from warehouse racks onto front-of-store display shelves."
          action={
            <Button variant="primary" onClick={() => setShowMoveDrawer(true)}>
              Move to Display
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {groupedByShelf.map(([shelf, items]) => (
            <div key={shelf} className="bg-white rounded-lg border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">{shelf}</span>
                <StatusBadge status="ACTIVE" label={`${items.length} items`} tone="teal" />
              </div>
              <div className="divide-y divide-slate-100">
                {items.map((item: any) => {
                  const isActive = String(item.status || 'ACTIVE').toUpperCase() === 'ACTIVE'
                  return (
                    <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-900">
                          {item.variant?.article?.name || item.article_name || item.articleName || item.variant?.sku || item.variantId}
                        </p>
                        <p className="text-xs font-mono text-slate-500">
                          {item.variant?.sku || item.sku || item.variantId} · Qty: {item.quantity ?? 1}
                          {item.fromLocation?.name ? ` · From ${item.fromLocation.name}` : ''}
                        </p>
                      </div>
                      {isActive ? (
                        <Button
                          size="sm"
                          variant="outline"
                          icon={<RotateCcw className="w-3.5 h-3.5" />}
                          loading={returnMutation.isPending}
                          onClick={() => setConfirmReturnItem(item)}
                        >
                          Return to Warehouse
                        </Button>
                      ) : (
                        <StatusBadge status="RETURNED" />
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <Drawer
        open={showMoveDrawer}
        onClose={() => setShowMoveDrawer(false)}
        title="Move Stock to Display"
        subtitle="Warehouse Rack → Retail Display Location"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowMoveDrawer(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={allocateMutation.isPending}
              onClick={() => {
                if (!variantId || !fromLocationId || !displayLocationId) {
                  toast.error('Select variant, source rack, and display location')
                  return
                }
                if (fromLocationId === displayLocationId) {
                  toast.error('Source and display locations must be different')
                  return
                }
                allocateMutation.mutate()
              }}
            >
              Allocate to Display
            </Button>
          </>
        }
      >
        <FormField label="Footwear Variant / SKU" required>
          <SearchableCombobox
            options={stockVariants
              .filter((s) => Number(s.quantity ?? 0) > 0)
              .map((s) => ({
                value: s.variantId || s.variant_id || s.id,
                label: `${s.sku} — ${s.article_name || s.articleName || 'Footwear'}`,
                sublabel: `${s.location_name || 'Warehouse'} · On-hand: ${s.quantity ?? 0}`,
              }))}
            value={variantId}
            onChange={(val) => {
              setVariantId(val)
              const matched = stockVariants.find((s) => (s.variantId || s.variant_id || s.id) === val)
              if (matched?.locationId || matched?.location_id) {
                setFromLocationId(matched.locationId || matched.location_id)
              }
            }}
            placeholder="Select stocked SKU…"
          />
        </FormField>

        <FormField label="From warehouse location" required>
          <SearchableCombobox
            options={locations.map((l: any) => ({ value: l.id, label: `${l.name} (${l.code}) · ${l.type}` }))}
            value={fromLocationId}
            onChange={setFromLocationId}
            placeholder="Select source rack…"
          />
        </FormField>

        <FormField label="To display location" required>
          <SearchableCombobox
            options={locations.map((l: any) => ({ value: l.id, label: `${l.name} (${l.code}) · ${l.type}` }))}
            value={displayLocationId}
            onChange={setDisplayLocationId}
            placeholder="Select display counter/shelf…"
          />
        </FormField>

        <FormField label="Quantity" required>
          <QuantityStepper value={quantity} onChange={setQuantity} min={1} max={50} />
        </FormField>
      </Drawer>

      <ConfirmDialog
        open={Boolean(confirmReturnItem)}
        onClose={() => setConfirmReturnItem(null)}
        onConfirm={() => confirmReturnItem && returnMutation.mutate(confirmReturnItem.id)}
        title="Return display stock to warehouse?"
        description="This moves the display units back to the original warehouse rack and creates a return stock movement."
        confirmLabel="Return to Warehouse"
        loading={returnMutation.isPending}
      />
    </div>
  )
}
