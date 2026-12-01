import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Hourglass, Plus, Sparkles, Pencil, Power, CheckCircle2 } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, StatCard, DataTable, Button, Drawer, FormField, FilterBar,
  StatusBadge, SearchableCombobox, HubTabs, ColumnDef, inputBaseClass,
} from '../components/ui'
import { AgeingBadge } from '../components/footwear'

export function AgeingPage() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'stock' | 'rules' | 'recommendations'>('stock')
  const [bucket, setBucket] = useState<'ALL' | '0-30' | '31-60' | '61-90' | '90+'>('ALL')
  const [search, setSearch] = useState('')
  const [selectedRow, setSelectedRow] = useState<any | null>(null)

  // Rule drawer (create / edit)
  const [showRuleDrawer, setShowRuleDrawer] = useState(false)
  const [editingRule, setEditingRule] = useState<any | null>(null)
  const [label, setLabel] = useState('Clearance 20% Off')
  const [thresholdDays, setThresholdDays] = useState(90)
  const [discountPct, setDiscountPct] = useState(20)
  const [categoryId, setCategoryId] = useState('')

  const { data: heatmapPayload, isLoading, error, refetch } = useQuery({
    queryKey: ['ageing-heatmap'],
    queryFn: () => api.get('/ageing/heatmap').then((r) => r.data ?? {}),
  })

  const { data: rulesData, isLoading: rulesLoading } = useQuery({
    queryKey: ['ageing-rules'],
    queryFn: () => api.get('/ageing/rules').then((r) => r.data?.data ?? []),
  })

  const { data: recsData, isLoading: recsLoading } = useQuery({
    queryKey: ['ageing-recommendations'],
    queryFn: () => api.get('/ageing/recommendations').then((r) => r.data?.data ?? []),
  })

  const { data: categoriesData } = useQuery({
    queryKey: ['masters', 'categories'],
    queryFn: () => api.get('/masters/categories').then((r) => r.data?.data ?? []),
  })

  const heatmapRows: any[] = Array.isArray(heatmapPayload?.data) ? heatmapPayload.data : []
  const stockItems: any[] = Array.isArray(heatmapPayload?.items) ? heatmapPayload.items : []
  const rules: any[] = Array.isArray(rulesData) ? rulesData : []
  const recommendations: any[] = Array.isArray(recsData) ? recsData : []
  const categories: any[] = Array.isArray(categoriesData) ? categoriesData : []

  const b0_30 = stockItems.filter((h) => Number(h.ageDays || 0) <= 30)
  const b31_60 = stockItems.filter((h) => Number(h.ageDays || 0) > 30 && Number(h.ageDays || 0) <= 60)
  const b61_90 = stockItems.filter((h) => Number(h.ageDays || 0) > 60 && Number(h.ageDays || 0) <= 90)
  const b90_plus = stockItems.filter((h) => Number(h.ageDays || 0) > 90)

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const byBucket =
      bucket === '0-30'
        ? b0_30
        : bucket === '31-60'
          ? b31_60
          : bucket === '61-90'
            ? b61_90
            : bucket === '90+'
              ? b90_plus
              : stockItems
    if (!q) return byBucket
    return byBucket.filter(
      (r) =>
        String(r.sku || '').toLowerCase().includes(q) ||
        String(r.articleName || '').toLowerCase().includes(q) ||
        String(r.categoryName || '').toLowerCase().includes(q) ||
        String(r.locationName || '').toLowerCase().includes(q)
    )
  }, [bucket, stockItems, b0_30, b31_60, b61_90, b90_plus, search])

  const openRuleDrawer = (rule?: any) => {
    setEditingRule(rule ?? null)
    setLabel(rule?.label || 'Clearance 20% Off')
    setThresholdDays(Number(rule?.thresholdDays ?? 90))
    setDiscountPct(Number(rule?.discountPct ?? 20))
    setCategoryId(rule?.categoryId || '')
    setShowRuleDrawer(true)
  }

  const saveRuleMutation = useMutation({
    mutationFn: () => {
      const payload = {
        label: label.trim(),
        thresholdDays: Number(thresholdDays),
        discountPct: Number(discountPct),
        categoryId: categoryId || null,
      }
      return editingRule
        ? api.put(`/ageing/rules/${editingRule.id}`, payload)
        : api.post('/ageing/rules', payload)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ageing-rules'] })
      toast.success(editingRule ? 'Clearance rule updated' : 'Clearance rule saved')
      setShowRuleDrawer(false)
      setEditingRule(null)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to save clearance rule')),
  })

  const toggleRuleMutation = useMutation({
    mutationFn: (r: any) =>
      api.post(`/ageing/rules/${r.id}/${r.isActive === false ? 'activate' : 'deactivate'}`),
    onSuccess: (_res, r) => {
      qc.invalidateQueries({ queryKey: ['ageing-rules'] })
      toast.success(r.isActive === false ? 'Rule activated' : 'Rule deactivated')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to update rule status')),
  })

  const computeMutation = useMutation({
    mutationFn: () => api.post('/ageing/compute-recommendations', {}),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['ageing-recommendations'] })
      const count = res.data?.data?.computed ?? 0
      toast.success(`Computed ${count} clearance recommendation(s)`)
      setTab('recommendations')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to compute recommendations')),
  })

  const acceptRecMutation = useMutation({
    mutationFn: (id: string) => api.post(`/ageing/recommendations/${id}/accept`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ageing-recommendations'] })
      toast.success('Clearance recommendation accepted')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to accept recommendation')),
  })

  const sumVal = (arr: any[]) =>
    arr.reduce((s, x) => s + Number(x.quantity || 0) * Number(x.costPrice || 0), 0)

  const stockColumns: ColumnDef<any>[] = [
    {
      id: 'sku',
      header: 'SKU',
      cell: (r) => <span className="font-mono text-xs text-indigo-700">{r.sku}</span>,
    },
    {
      id: 'article',
      header: 'Article & Category',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.articleName}</p>
          <p className="text-xs text-slate-500">{r.categoryName} · {r.locationName}</p>
        </div>
      ),
    },
    {
      id: 'age',
      header: 'Days in stock',
      sortable: true,
      accessor: (r) => Number(r.ageDays || 0),
      cell: (r) => <AgeingBadge days={Number(r.ageDays || 0)} />,
    },
    {
      id: 'qty',
      header: 'Pairs',
      align: 'right',
      cell: (r) => <span className="tabular-nums">{Number(r.quantity || 0)}</span>,
    },
    {
      id: 'value',
      header: 'Cost value',
      align: 'right',
      cell: (r) => formatINR(Number(r.quantity || 0) * Number(r.costPrice || 0)),
    },
  ]

  const recColumns: ColumnDef<any>[] = [
    {
      id: 'sku',
      header: 'Variant',
      cell: (r) => (
        <div>
          <p className="font-mono text-xs text-indigo-700">{r.variant?.sku || r.variantId}</p>
          <p className="text-xs text-slate-500">{r.variant?.article?.name || 'Footwear'} · {r.location?.name || 'Main Store'}</p>
        </div>
      ),
    },
    {
      id: 'age',
      header: 'Age',
      cell: (r) => <AgeingBadge days={Number(r.ageDays || 0)} />,
    },
    {
      id: 'qty',
      header: 'Qty',
      align: 'right',
      cell: (r) => <span className="tabular-nums">{r.currentQty ?? 0}</span>,
    },
    {
      id: 'discount',
      header: 'Suggested Discount',
      align: 'right',
      cell: (r) => (
        <div className="text-right">
          <span className="font-semibold text-amber-700">{r.suggestedDiscountPct ?? 0}% off</span>
          {r.variant?.mrp && (
            <p className="text-xs text-slate-500 tabular-nums">
              {formatINR(r.variant.mrp)} → {formatINR(Number(r.variant.mrp) * (1 - Number(r.suggestedDiscountPct || 0) / 100))}
            </p>
          )}
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => <StatusBadge status={r.status || 'PENDING'} />,
    },
    {
      id: 'actions',
      header: '',
      align: 'right',
      cell: (r) =>
        r.status === 'PENDING' ? (
          <Button
            size="sm"
            variant="outline"
            icon={<CheckCircle2 className="w-3.5 h-3.5" />}
            loading={acceptRecMutation.isPending}
            onClick={() => acceptRecMutation.mutate(r.id)}
          >
            Accept
          </Button>
        ) : null,
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ageing & Clearance"
        description="Identify slow-moving footwear stock by age bucket, configure clearance rules, and compute markdown recommendations."
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Ageing & Clearance' }]}
        secondaryActions={
          <Button
            variant="outline"
            icon={<Sparkles className="w-4 h-4" />}
            loading={computeMutation.isPending}
            onClick={() => computeMutation.mutate()}
          >
            Compute Recommendations
          </Button>
        }
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => openRuleDrawer()}>
            Add Clearance Rule
          </Button>
        }
      />

      <HubTabs
        tabs={[
          { key: 'stock', label: `Ageing Stock (${stockItems.length})`, active: tab === 'stock', onClick: () => setTab('stock') },
          { key: 'rules', label: `Clearance Rules (${rules.length})`, active: tab === 'rules', onClick: () => setTab('rules') },
          { key: 'recommendations', label: `Recommendations (${recommendations.length})`, active: tab === 'recommendations', onClick: () => setTab('recommendations') },
        ]}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="0–30 days (Fresh)"
          value={formatINR(sumVal(b0_30))}
          subtext={`${b0_30.length} variant-locations`}
          tone="success"
          active={bucket === '0-30'}
          onClick={() => setBucket(bucket === '0-30' ? 'ALL' : '0-30')}
        />
        <StatCard
          label="31–60 days"
          value={formatINR(sumVal(b31_60))}
          subtext={`${b31_60.length} variant-locations`}
          tone="teal"
          active={bucket === '31-60'}
          onClick={() => setBucket(bucket === '31-60' ? 'ALL' : '31-60')}
        />
        <StatCard
          label="61–90 days (Slow)"
          value={formatINR(sumVal(b61_90))}
          subtext={`${b61_90.length} variant-locations`}
          tone="warning"
          active={bucket === '61-90'}
          onClick={() => setBucket(bucket === '61-90' ? 'ALL' : '61-90')}
        />
        <StatCard
          label="90+ days (Deadstock)"
          value={formatINR(sumVal(b90_plus))}
          subtext={`${b90_plus.length} variant-locations`}
          tone="danger"
          active={bucket === '90+'}
          onClick={() => setBucket(bucket === '90+' ? 'ALL' : '90+')}
        />
      </div>

      {tab === 'stock' && (
        <div className="space-y-4">
          {heatmapRows.length > 0 && (
            <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                Category × Age Bucket Heatmap (Pairs)
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="text-left px-4 py-2">Category</th>
                    <th className="text-right px-3 py-2">0–30d</th>
                    <th className="text-right px-3 py-2">31–60d</th>
                    <th className="text-right px-3 py-2">61–90d</th>
                    <th className="text-right px-3 py-2">91–120d</th>
                    <th className="text-right px-4 py-2">120+d</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {heatmapRows.map((h: any) => (
                    <tr key={h.category}>
                      <td className="px-4 py-2 font-medium text-slate-900">{h.category}</td>
                      <td className="text-right px-3 py-2">{h['0-30'] || 0}</td>
                      <td className="text-right px-3 py-2">{h['31-60'] || 0}</td>
                      <td className="text-right px-3 py-2">{h['61-90'] || 0}</td>
                      <td className="text-right px-3 py-2">{h['91-120'] || 0}</td>
                      <td className="text-right px-4 py-2 font-semibold text-red-600">{h['120+'] || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by SKU, article, category, or location…"
            onReset={() => {
              setSearch('')
              setBucket('ALL')
            }}
          />

          <DataTable
            data={filteredItems}
            columns={stockColumns}
            getRowId={(r, i) => `${r.variantId}-${r.locationId || i}`}
            isLoading={isLoading}
            error={error}
            onRetry={refetch}
            onRowClick={(r) => setSelectedRow(r)}
            exportFilename="solecontrol-ageing"
            emptyIcon={<Hourglass className="w-6 h-6" />}
            emptyTitle="No ageing stock in this bucket"
            emptyDescription="Select another bucket card or clear your search filter."
          />
        </div>
      )}

      {tab === 'rules' && (
        <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Clearance Rules</h2>
            <Button size="sm" variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => openRuleDrawer()}>
              New Rule
            </Button>
          </div>
          {rulesLoading ? (
            <p className="text-xs text-slate-500">Loading rules…</p>
          ) : rules.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No clearance rules configured yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {rules.map((r: any) => (
                <div key={r.id} className="p-3.5 flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900">{r.label || `${r.thresholdDays}+ days`}</span>
                      <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} />
                      <StatusBadge status="PENDING" label={`${r.discountPct}% off`} tone="teal" />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Threshold: ≥ {r.thresholdDays} days · Scope: {r.category?.name || 'All Categories'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="outline" icon={<Pencil className="w-3 h-3" />} onClick={() => openRuleDrawer(r)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Power className="w-3 h-3" />}
                      loading={toggleRuleMutation.isPending}
                      onClick={() => toggleRuleMutation.mutate(r)}
                    >
                      {r.isActive === false ? 'Activate' : 'Deactivate'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'recommendations' && (
        <DataTable
          data={recommendations}
          columns={recColumns}
          getRowId={(r, i) => r.id || String(i)}
          isLoading={recsLoading}
          emptyIcon={<Sparkles className="w-6 h-6" />}
          emptyTitle="No clearance recommendations computed"
          emptyDescription="Click Compute Recommendations to evaluate current stock against active clearance rules."
          emptyAction={
            <Button variant="primary" onClick={() => computeMutation.mutate()}>
              Compute Recommendations
            </Button>
          }
        />
      )}

      <Drawer
        open={Boolean(selectedRow)}
        onClose={() => setSelectedRow(null)}
        title={selectedRow?.articleName || 'Ageing Stock Detail'}
        subtitle={selectedRow?.sku}
      >
        {selectedRow && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div><p className="text-xs text-slate-500">Category</p><p className="font-medium">{selectedRow.categoryName}</p></div>
              <div><p className="text-xs text-slate-500">Location</p><p className="font-medium">{selectedRow.locationName}</p></div>
              <div><p className="text-xs text-slate-500">Age</p><AgeingBadge days={selectedRow.ageDays} /></div>
              <div><p className="text-xs text-slate-500">Quantity</p><p className="font-semibold tabular-nums">{selectedRow.quantity} pairs</p></div>
              <div><p className="text-xs text-slate-500">Cost Value</p><p className="font-medium tabular-nums">{formatINR(selectedRow.quantity * selectedRow.costPrice)}</p></div>
              <div><p className="text-xs text-slate-500">MRP</p><p className="font-medium tabular-nums">{formatINR(selectedRow.mrp)}</p></div>
            </div>
          </div>
        )}
      </Drawer>

      <Drawer
        open={showRuleDrawer}
        onClose={() => {
          setShowRuleDrawer(false)
          setEditingRule(null)
        }}
        title={editingRule ? 'Edit Clearance Rule' : 'Add Clearance Rule'}
        footer={
          <>
            <Button variant="outline" onClick={() => setShowRuleDrawer(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={saveRuleMutation.isPending}
              onClick={() => {
                if (!label.trim()) {
                  toast.error('Rule label is required')
                  return
                }
                if (!Number.isInteger(Number(thresholdDays)) || Number(thresholdDays) < 1) {
                  toast.error('Threshold days must be a positive integer')
                  return
                }
                if (Number(discountPct) < 0 || Number(discountPct) > 90) {
                  toast.error('Discount % must be between 0 and 90')
                  return
                }
                saveRuleMutation.mutate()
              }}
            >
              {editingRule ? 'Save Changes' : 'Save Rule'}
            </Button>
          </>
        }
      >
        <FormField label="Rule label" required>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className={inputBaseClass}
          />
        </FormField>
        <FormField label="Category scope (optional)">
          <SearchableCombobox
            options={[
              { value: '', label: 'All Categories' },
              ...categories.map((c: any) => ({ value: c.id, label: c.name })),
            ]}
            value={categoryId}
            onChange={setCategoryId}
          />
        </FormField>
        <FormField label="Minimum age threshold (days)" required>
          <input
            type="number"
            min={1}
            value={thresholdDays}
            onChange={(e) => setThresholdDays(Number(e.target.value))}
            className={inputBaseClass}
          />
        </FormField>
        <FormField label="Suggested markdown (%)" required helperText="0 to 90%">
          <input
            type="number"
            min={0}
            max={90}
            value={discountPct}
            onChange={(e) => setDiscountPct(Number(e.target.value))}
            className={inputBaseClass}
          />
        </FormField>
      </Drawer>
    </div>
  )
}
