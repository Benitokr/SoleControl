import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { PackageX, Plus, SearchCheck, Wrench, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, StatCard, FilterBar, DataTable, StatusBadge, Button, Drawer, ConfirmDialog,
  FullPageForm, FormField, SearchableCombobox, QuantityStepper, ColumnDef, inputBaseClass,
} from '../components/ui'

export function DamagedGoodsPage() {
  const qc = useQueryClient()
  const [mode, setMode] = useState<'list' | 'new'>('list')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  // Detail drawer & action confirmation
  const [selectedRecord, setSelectedRecord] = useState<any | null>(null)
  const [inspectNotes, setInspectNotes] = useState('')
  const [confirmAction, setConfirmAction] = useState<{ type: 'write-off' | 'dispose' | 'repair'; record: any } | null>(null)

  // Full-page batch entry state
  const [variantId, setVariantId] = useState('')
  const [locationId, setLocationId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState('Manufacturing sole defect')

  const { data: damagesData, isLoading, error, refetch } = useQuery({
    queryKey: ['damages'],
    queryFn: () => api.get('/damages').then((r) => r.data?.data ?? []),
  })

  const { data: stockData } = useQuery({
    queryKey: ['inventory-stock'],
    queryFn: () => api.get('/inventory/stock').then((r) => r.data?.data ?? []),
  })

  const { data: locationsData } = useQuery({
    queryKey: ['locations'],
    queryFn: () => api.get('/locations').then((r) => r.data?.data ?? []),
  })

  const { data: eventsData } = useQuery({
    queryKey: ['damage-events', selectedRecord?.id],
    queryFn: () => api.get(`/damages/${selectedRecord.id}/events`).then((r) => r.data?.data ?? []),
    enabled: Boolean(selectedRecord?.id),
  })

  const damages: any[] = Array.isArray(damagesData) ? damagesData : []
  const stockList: any[] = Array.isArray(stockData) ? stockData : []
  const locations: any[] = Array.isArray(locationsData) ? locationsData : []
  const events: any[] = Array.isArray(eventsData) ? eventsData : []

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return damages.filter((d) => {
      const st = String(d.status || 'REPORTED').toUpperCase()
      if (statusFilter !== 'ALL' && st !== statusFilter) return false
      if (!q) return true
      return (
        String(d.description || '').toLowerCase().includes(q) ||
        String(d.variant?.sku || d.variantId || '').toLowerCase().includes(q) ||
        String(d.location?.name || d.locationId || '').toLowerCase().includes(q)
      )
    })
  }, [damages, search, statusFilter])

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['damages'] })
    qc.invalidateQueries({ queryKey: ['inventory-stock'] })
    qc.invalidateQueries({ queryKey: ['damage-events', selectedRecord?.id] })
  }

  const reportMutation = useMutation({
    mutationFn: () =>
      api.post('/damages', {
        variantId,
        locationId,
        quantity,
        description: reason.trim(),
      }),
    onSuccess: () => {
      invalidateAll()
      toast.success('Damaged stock batch logged')
      setMode('list')
      setVariantId('')
      setQuantity(1)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to log damaged goods')),
  })

  const inspectMutation = useMutation({
    mutationFn: ({ id, notes }: { id: string; notes: string }) =>
      api.post(`/damages/${id}/inspect`, { notes: notes.trim() || 'Inspected' }),
    onSuccess: () => {
      invalidateAll()
      toast.success('Damage record marked as inspected')
      setInspectNotes('')
      setSelectedRecord((p: any) => (p ? { ...p, status: 'INSPECTED' } : null))
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to inspect record')),
  })

  const transitionMutation = useMutation({
    mutationFn: ({ id, type }: { id: string; type: 'write-off' | 'dispose' | 'repair' }) =>
      api.post(`/damages/${id}/${type}`, { notes: inspectNotes.trim() || undefined }),
    onSuccess: (_res, vars) => {
      invalidateAll()
      const msg =
        vars.type === 'repair'
          ? 'Marked as repaired and stock restored'
          : vars.type === 'dispose'
            ? 'Damaged stock disposed'
            : 'Damaged stock written off'
      toast.success(msg)
      setConfirmAction(null)
      setSelectedRecord(null)
    },
    onError: (err) => {
      setConfirmAction(null)
      toast.error(getApiErrorMessage(err, 'Failed to update damage status'))
    },
  })

  if (mode === 'new') {
    const chosen = stockList.find(
      (s) => (s.variantId || s.variant_id || s.id) === variantId && (!locationId || (s.locationId || s.location_id) === locationId)
    ) || stockList.find((s) => (s.variantId || s.variant_id || s.id) === variantId)
    const currentQty = Number(chosen?.quantity ?? 0)

    return (
      <FullPageForm
        title="Log Damaged Goods Batch"
        subtitle="Record defective or transit-damaged pairs and preview stock impact before confirming."
        backLabel="Damaged Goods"
        onCancel={() => setMode('list')}
        isDirty={Boolean(variantId)}
        primaryActionLabel="Confirm Damage Log"
        onPrimaryAction={() => {
          if (!variantId || !locationId) {
            toast.error('Please select a footwear SKU and origin location')
            return
          }
          if (!reason.trim()) {
            toast.error('Defect reason is required')
            return
          }
          if (quantity <= 0 || quantity > currentQty) {
            toast.error(`Damaged quantity must be between 1 and ${currentQty}`)
            return
          }
          reportMutation.mutate()
        }}
        primaryLoading={reportMutation.isPending}
        summaryPanel={
          <div className="space-y-4 text-sm">
            <h2 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-2">
              Stock Impact Preview
            </h2>
            <div className="flex justify-between">
              <span className="text-slate-600">Current on-hand</span>
              <span className="font-medium tabular-nums">{currentQty} pairs</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Damaged quantity</span>
              <span className="font-medium tabular-nums text-red-600">-{quantity} pairs</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold">
              <span>Remaining sellable</span>
              <span className="tabular-nums">{Math.max(0, currentQty - quantity)} pairs</span>
            </div>
          </div>
        }
      >
        <div className="bg-white rounded-lg border border-slate-200 p-5 space-y-4">
          <FormField label="Footwear SKU" required>
            <SearchableCombobox
              options={stockList
                .filter((s) => Number(s.quantity ?? 0) > 0)
                .map((s) => ({
                  value: s.variantId || s.variant_id || s.id,
                  label: `${s.sku} — ${s.article_name || s.articleName || 'Footwear'}`,
                  sublabel: `${s.location_name || 'Warehouse'} · On-hand: ${s.quantity ?? 0}`,
                }))}
              value={variantId}
              onChange={(val) => {
                setVariantId(val)
                const m = stockList.find((s) => (s.variantId || s.variant_id || s.id) === val)
                if (m?.locationId || m?.location_id) setLocationId(m.locationId || m.location_id)
              }}
              placeholder="Select stocked footwear SKU…"
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Damaged quantity" required>
              <QuantityStepper value={quantity} onChange={setQuantity} min={1} max={Math.max(1, currentQty)} />
            </FormField>
            <FormField label="Origin rack / location" required>
              <SearchableCombobox
                options={locations.map((l: any) => ({ value: l.id, label: `${l.name} (${l.code}) · ${l.type}` }))}
                value={locationId}
                onChange={setLocationId}
                placeholder="Select location…"
              />
            </FormField>
          </div>

          <FormField label="Defect reason" required>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={inputBaseClass}
            />
          </FormField>
        </div>
      </FullPageForm>
    )
  }

  const columns: ColumnDef<any>[] = [
    {
      id: 'sku',
      header: 'Variant',
      cell: (r) => (
        <div>
          <p className="font-mono text-xs text-red-600">{r.variant?.sku || String(r.id).slice(0, 10)}</p>
          <p className="text-xs text-slate-500">{r.variant?.article?.name || 'Footwear'}</p>
        </div>
      ),
    },
    {
      id: 'loc',
      header: 'Location',
      cell: (r) => r.location?.name || r.location_id || r.locationId || '—',
    },
    {
      id: 'qty',
      header: 'Qty',
      align: 'right',
      cell: (r) => <span className="font-semibold tabular-nums">{r.quantity || 1}</span>,
    },
    {
      id: 'desc',
      header: 'Defect reason',
      cell: (r) => r.description || '—',
    },
    {
      id: 'date',
      header: 'Reported',
      cell: (r) => formatDateIN(r.created_at || r.createdAt),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => <StatusBadge status={r.status || 'REPORTED'} />,
    },
  ]

  const isTerminal = (st?: string) => ['WRITTEN_OFF', 'DISPOSED', 'REPAIRED'].includes(String(st || '').toUpperCase())

  return (
    <div className="space-y-5">
      <PageHeader
        title="Damaged Goods & Write-Offs"
        description="Log defective footwear, inspect claims, repair back to stock, or write off losses."
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Damaged Goods' }]}
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setMode('new')}>
            Log Damaged Goods
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total incidents" value={damages.length} icon={<PackageX className="w-4 h-4" />} tone="danger" />
        <StatCard
          label="Pending inspection"
          value={damages.filter((d) => ['REPORTED', 'INSPECTED'].includes(String(d.status || '').toUpperCase())).length}
          tone="warning"
        />
        <StatCard
          label="Total pairs affected"
          value={damages.reduce((s, d) => s + Number(d.quantity || 1), 0)}
        />
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by defect reason, SKU, or location…"
        chips={[
          { key: 'ALL', label: 'All', count: damages.length },
          { key: 'REPORTED', label: 'Reported' },
          { key: 'INSPECTED', label: 'Inspected' },
          { key: 'REPAIRED', label: 'Repaired' },
          { key: 'WRITTEN_OFF', label: 'Written Off' },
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
        onRowClick={(r) => {
          setSelectedRecord(r)
          setInspectNotes('')
        }}
        exportFilename="solecontrol-damaged-goods"
        emptyIcon={<PackageX className="w-6 h-6" />}
        emptyTitle="No damaged goods logged"
        emptyDescription="Damaged pairs discovered during QC or shelf audits are tracked here."
      />

      {/* Detail & Inspection Workflow Drawer */}
      <Drawer
        open={Boolean(selectedRecord)}
        onClose={() => setSelectedRecord(null)}
        title={selectedRecord?.variant?.article?.name || 'Damage Record Detail'}
        subtitle={selectedRecord?.variant?.sku || selectedRecord?.id}
      >
        {selectedRecord && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <div className="mt-1"><StatusBadge status={selectedRecord.status || 'REPORTED'} /></div>
              </div>
              <div>
                <p className="text-xs text-slate-500">Quantity</p>
                <p className="font-semibold tabular-nums mt-1">{selectedRecord.quantity} pairs</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Location</p>
                <p className="font-medium mt-0.5">{selectedRecord.location?.name || selectedRecord.locationId}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Write-Off Value</p>
                <p className="font-medium tabular-nums mt-0.5">
                  {selectedRecord.writtenOffValue ? formatINR(selectedRecord.writtenOffValue) : '—'}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Defect description</p>
              <p className="text-slate-900 mt-0.5">{selectedRecord.description || '—'}</p>
            </div>

            {!isTerminal(selectedRecord.status) && (
              <div className="p-3.5 rounded-lg border border-slate-200 space-y-3">
                <FormField label="Inspection / Action notes">
                  <input
                    type="text"
                    value={inspectNotes}
                    onChange={(e) => setInspectNotes(e.target.value)}
                    placeholder="e.g. Verified sole separation"
                    className={inputBaseClass}
                  />
                </FormField>
                <div className="flex flex-wrap gap-2">
                  {selectedRecord.status === 'REPORTED' && (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<SearchCheck className="w-3.5 h-3.5" />}
                      loading={inspectMutation.isPending}
                      onClick={() => inspectMutation.mutate({ id: selectedRecord.id, notes: inspectNotes })}
                    >
                      Mark Inspected
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<Wrench className="w-3.5 h-3.5" />}
                    onClick={() => setConfirmAction({ type: 'repair', record: selectedRecord })}
                  >
                    Repair & Restore
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={() => setConfirmAction({ type: 'dispose', record: selectedRecord })}
                  >
                    Dispose
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setConfirmAction({ type: 'write-off', record: selectedRecord })}
                  >
                    Write Off
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-700">Audit & Status Timeline</h4>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                {events.length === 0 ? (
                  <p className="p-3 text-slate-500 text-center">No status events yet.</p>
                ) : (
                  events.map((ev: any) => (
                    <div key={ev.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-slate-800">
                          {ev.fromStatus ? `${ev.fromStatus} → ${ev.toStatus}` : ev.toStatus}
                        </span>
                        {ev.notes && <p className="text-slate-500">{ev.notes}</p>}
                      </div>
                      <span className="text-slate-400">{formatDateIN(ev.createdAt || new Date())}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => confirmAction && transitionMutation.mutate({ id: confirmAction.record.id, type: confirmAction.type })}
        title={
          confirmAction?.type === 'repair'
            ? 'Mark as Repaired & Restore Stock?'
            : confirmAction?.type === 'dispose'
              ? 'Dispose Damaged Stock?'
              : 'Write Off Damaged Stock?'
        }
        description={
          confirmAction?.type === 'repair'
            ? 'This restores the damaged units back to sellable stock at the original location.'
            : 'This action is irreversible and closes the damage incident.'
        }
        confirmLabel={
          confirmAction?.type === 'repair'
            ? 'Restore Stock'
            : confirmAction?.type === 'dispose'
              ? 'Dispose'
              : 'Confirm Write-Off'
        }
        variant={confirmAction?.type === 'repair' ? 'primary' : 'danger'}
        loading={transitionMutation.isPending}
      />
    </div>
  )
}
