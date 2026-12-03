import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ScanBarcode, Printer, Plus, CheckCircle2, Search, Camera } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, Button, FormField, SearchableCombobox, QuantityStepper,
  PrintPreview, Code128Barcode, CameraBarcodeScanner, DataTable, StatusBadge, FilterBar, ColumnDef, inputBaseClass,
} from '../components/ui'

type PrintableLabelItem = {
  variantId?: string
  articleName: string
  sku: string
  barcode: string
  sizeLabel: string
  mrp: number
  copies: number
}

export function BarcodesPage() {
  const qc = useQueryClient()
  const [selectedSku, setSelectedSku] = useState('')
  const [copies, setCopies] = useState(4)
  const [templateSize, setTemplateSize] = useState('50x25')
  const [showPrint, setShowPrint] = useState(false)
  const [printBatch, setPrintBatch] = useState<PrintableLabelItem[]>([])
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [queueFilter, setQueueFilter] = useState<'ALL' | 'PENDING' | 'PRINTED'>('ALL')
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // Barcode scan lookup
  const [scanInput, setScanInput] = useState('')
  const [scanResult, setScanResult] = useState<any | null>(null)
  const [scanError, setScanError] = useState('')
  const [scanning, setScanning] = useState(false)
  const [showCameraScanner, setShowCameraScanner] = useState(false)

  const { data: variantsData } = useQuery({
    queryKey: ['masters', 'variants'],
    queryFn: () => api.get('/masters/variants').then((r) => r.data?.data ?? []),
  })

  const { data: stockData } = useQuery({
    queryKey: ['inventory-stock'],
    queryFn: () => api.get('/inventory/stock').then((r) => r.data?.data ?? []),
  })

  const { data: templatesData } = useQuery({
    queryKey: ['barcode-templates'],
    queryFn: () => api.get('/barcodes/templates').then((r) => r.data?.data ?? []),
  })

  const { data: queueData, isLoading, error, refetch } = useQuery({
    queryKey: ['barcode-queue'],
    queryFn: () => api.get('/barcodes/queue').then((r) => r.data?.data ?? []),
  })

  const variants: any[] = Array.isArray(variantsData) ? variantsData : []
  const stockList: any[] = Array.isArray(stockData) ? stockData : []
  const templates: any[] = Array.isArray(templatesData) ? templatesData : []
  const queue: any[] = Array.isArray(queueData) ? queueData : []

  const pickerList = useMemo(() => {
    const map = new Map<string, any>()
    variants.forEach((v) => {
      if (v.sku) map.set(v.sku, { ...v, variantId: v.id })
    })
    stockList.forEach((s) => {
      if (s.sku) {
        const prev = map.get(s.sku) || {}
        const resolvedVariantId = prev.variantId || s.variant_id || s.variantId || prev.id
        map.set(s.sku, { ...prev, ...s, id: resolvedVariantId, variantId: resolvedVariantId })
      }
    })
    return Array.from(map.values())
  }, [variants, stockList])

  const activeVariant =
    pickerList.find((s) => s.sku === selectedSku) || pickerList[0] || null

  const filteredQueue = useMemo(() => {
    if (queueFilter === 'ALL') return queue
    return queue.filter((q) => String(q.status || 'PENDING').toUpperCase() === queueFilter)
  }, [queue, queueFilter])

  const templateOptions = useMemo(() => {
    const defaults = [
      { value: '50x25', label: '50 × 25 mm (Shoe Box Sticker)' },
      { value: '38x25', label: '38 × 25 mm (Compact Sole Label)' },
      { value: 'A4-24', label: 'A4 Sheet (24 Labels)' },
    ]
    const custom = templates.map((t: any) => ({
      value: t.id || t.name,
      label: `${t.name} (${t.widthMm ?? 50} × ${t.heightMm ?? 25} mm)`,
    }))
    return [...defaults, ...custom]
  }, [templates])

  const addQueueMutation = useMutation({
    mutationFn: () => {
      const resolvedId = activeVariant?.variantId || activeVariant?.variant_id || activeVariant?.id
      if (!activeVariant || (!resolvedId && !activeVariant.sku)) {
        throw new Error('No printable product variant available. Create a footwear article/variant first.')
      }
      return api.post('/barcodes/queue', {
        variantId: resolvedId || undefined,
        variantSku: activeVariant.sku,
        copies,
        templateSize,
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['barcode-queue'] })
      toast.success(`Added ${copies} labels to print queue`)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to queue labels')),
  })

  const markPrintedMutation = useMutation({
    mutationFn: (ids: string[]) => api.post('/barcodes/queue/mark-printed', { ids }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['barcode-queue'] })
      setSelectedIds([])
      toast.success(`Marked ${res.data?.data?.updated ?? 0} label batch(es) as printed`)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to mark printed')),
  })

  const printMutation = useMutation({
    mutationFn: (labelIds: string[]) => api.post('/barcodes/print', { labelIds }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['barcode-queue'] })
      const serverLabels: any[] = res.data?.data?.labels ?? []
      const mapped: PrintableLabelItem[] = serverLabels
        .filter((entry) => entry?.variant)
        .map((entry) => ({
          variantId: entry.variant.id,
          articleName: entry.variant.article?.name || 'Footwear',
          sku: entry.variant.sku || '',
          barcode: entry.variant.barcode || entry.variant.sku || '',
          sizeLabel: entry.variant.size?.name || 'UK 8',
          mrp: Number(entry.variant.mrp ?? entry.variant.sellingPrice ?? 0),
          copies: Number(entry.quantity ?? entry.label?.quantity ?? 1),
        }))
      if (mapped.length > 0) {
        setPrintBatch(mapped)
      } else if (activeVariant) {
        setPrintBatch([{
          variantId: activeVariant.variantId || activeVariant.variant_id || activeVariant.id,
          articleName: activeVariant.article?.name || activeVariant.article_name || activeVariant.articleName || 'Footwear',
          sku: activeVariant.sku || '',
          barcode: activeVariant.barcode || activeVariant.sku || '',
          sizeLabel: activeVariant.size?.name || activeVariant.size_label || activeVariant.size || 'UK 8',
          mrp: Number(activeVariant.mrp ?? activeVariant.selling_price ?? 0),
          copies,
        }])
      }
      setShowPrint(true)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to print labels')),
  })

  const expandedPrintLabels = useMemo(() => {
    const out: PrintableLabelItem[] = []
    for (const item of printBatch) {
      for (let i = 0; i < item.copies && out.length < 200; i++) {
        out.push(item)
      }
    }
    return out
  }, [printBatch])

  const handleDownloadPdf = async () => {
    if (printBatch.length === 0) {
      toast.error('No barcode labels to export')
      return
    }
    setDownloadingPdf(true)
    try {
      const res = await api.post('/barcodes/print/pdf', { items: printBatch }, { responseType: 'blob' })
      const blob = new Blob([res.data], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `barcode-labels-${Date.now()}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success('Barcode labels PDF downloaded')
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to generate barcode PDF'))
    } finally {
      setDownloadingPdf(false)
    }
  }

  const handleScanLookup = async (overrideCode?: string) => {
    const code = (overrideCode ?? scanInput).trim()
    if (!code) {
      setScanError('Enter or scan a barcode')
      return
    }
    setScanning(true)
    setScanError('')
    try {
      const res = await api.get(`/barcodes/scan/${encodeURIComponent(code)}`)
      setScanResult(res.data?.data ?? null)
    } catch (err) {
      setScanResult(null)
      setScanError(getApiErrorMessage(err, 'Barcode not found'))
    } finally {
      setScanning(false)
    }
  }

  const columns: ColumnDef<any>[] = [
    {
      id: 'sku',
      header: 'SKU',
      cell: (r) => (
        <span className="font-mono text-xs text-indigo-700">
          {r.variant?.sku || r.variant_sku || r.sku || '—'}
        </span>
      ),
    },
    {
      id: 'article',
      header: 'Article',
      cell: (r) =>
        r.variant?.article?.name || r.article_name || r.articleName || 'Footwear',
    },
    {
      id: 'copies',
      header: 'Copies',
      align: 'right',
      cell: (r) => <span className="font-semibold tabular-nums">{r.quantity ?? r.copies ?? 1}</span>,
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
        r.status !== 'PRINTED' ? (
          <Button
            size="sm"
            variant="outline"
            icon={<CheckCircle2 className="w-3 h-3" />}
            loading={markPrintedMutation.isPending}
            onClick={() => markPrintedMutation.mutate([r.id])}
          >
            Mark Printed
          </Button>
        ) : null,
    },
  ]

  const pendingIds = queue.filter((q) => q.status !== 'PRINTED').map((q) => q.id)

  return (
    <div className="space-y-5">
      <PageHeader
        title="Barcodes & Thermal Labels"
        description="Configure thermal box/sole stickers, scan barcodes, preview layout, and manage the print queue."
        breadcrumbs={[{ label: 'Inventory' }, { label: 'Barcodes & Labels' }]}
        secondaryActions={
          pendingIds.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              icon={<CheckCircle2 className="w-3.5 h-3.5" />}
              loading={markPrintedMutation.isPending}
              onClick={() => markPrintedMutation.mutate(pendingIds)}
            >
              Mark All Printed ({pendingIds.length})
            </Button>
          ) : undefined
        }
        primaryAction={
          <Button
            variant="primary"
            icon={<Printer className="w-4 h-4" />}
            loading={printMutation.isPending}
            onClick={() => {
              const targetIds = selectedIds.length > 0 ? selectedIds : pendingIds
              if (targetIds.length > 0) {
                printMutation.mutate(targetIds)
              } else if (activeVariant) {
                setPrintBatch([{
                  variantId: activeVariant.variantId || activeVariant.variant_id || activeVariant.id,
                  articleName: activeVariant.article?.name || activeVariant.article_name || activeVariant.articleName || 'Footwear',
                  sku: activeVariant.sku || '',
                  barcode: activeVariant.barcode || activeVariant.sku || '',
                  sizeLabel: activeVariant.size?.name || activeVariant.size_label || activeVariant.size || 'UK 8',
                  mrp: Number(activeVariant.mrp ?? activeVariant.selling_price ?? 0),
                  copies,
                }])
                setShowPrint(true)
              } else {
                toast.error('Select a footwear SKU or queue labels first')
              }
            }}
          >
            {selectedIds.length > 0 ? `Print Selected (${selectedIds.length})` : 'Print Preview'}
          </Button>
        }
      />

      {/* Barcode Scan / Lookup */}
      <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
          <FormField label="Barcode Scan / Lookup" className="flex-1">
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleScanLookup()}
              placeholder="Scan or type barcode (e.g. 8901234567890)…"
              className={`${inputBaseClass} font-mono`}
            />
          </FormField>
          <Button variant="outline" icon={<Search className="w-4 h-4" />} loading={scanning} onClick={() => handleScanLookup()}>
            Lookup
          </Button>
          <Button
            variant={showCameraScanner ? 'primary' : 'outline'}
            icon={<Camera className="w-4 h-4" />}
            onClick={() => setShowCameraScanner((v) => !v)}
          >
            {showCameraScanner ? 'Hide Camera' : 'Camera Scan'}
          </Button>
        </div>
        {showCameraScanner && (
          <div className="pt-2 border-t border-slate-100">
            <CameraBarcodeScanner
              loading={scanning}
              onScan={(decoded) => {
                setScanInput(decoded)
                return handleScanLookup(decoded)
              }}
            />
          </div>
        )}
        {scanError && <p className="text-xs text-red-600">{scanError}</p>}
        {scanResult && (
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 flex-wrap text-xs">
            <div>
              <p className="font-semibold text-slate-900">
                {scanResult.variant?.article?.name || scanResult.article?.name || 'Footwear'} ·{' '}
                <span className="font-mono text-indigo-700">{scanResult.variant?.sku || scanResult.sku}</span>
              </p>
              <p className="text-slate-500">
                Barcode: <span className="font-mono">{scanResult.variant?.barcode || scanResult.barcode}</span> · Size:{' '}
                {scanResult.variant?.size?.name || scanResult.size?.name || '—'} · MRP{' '}
                {formatINR(scanResult.variant?.mrp ?? scanResult.mrp ?? 0)} · Stock:{' '}
                <span className="font-semibold tabular-nums">{scanResult.stockQty ?? 0}</span>
              </p>
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                const sku = scanResult.variant?.sku || scanResult.sku
                if (sku) setSelectedSku(sku)
                toast.success(`Selected ${sku}`)
              }}
            >
              Use for Label
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white rounded-lg border border-slate-200 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Label Configuration</h2>

          <FormField label="Footwear SKU" required>
            <SearchableCombobox
              options={pickerList.map((s) => ({
                value: s.sku,
                label: `${s.sku} — ${s.article?.name || s.article_name || s.articleName || 'Footwear'}`,
                sublabel: `${s.size?.name || s.size_label || s.size || 'UK 8'} · MRP ${formatINR(s.mrp ?? s.selling_price ?? 0)}`,
              }))}
              value={selectedSku || activeVariant?.sku || ''}
              onChange={setSelectedSku}
              placeholder="Select footwear SKU…"
            />
          </FormField>

          <FormField label="Label template">
            <SearchableCombobox
              options={templateOptions}
              value={templateSize}
              onChange={setTemplateSize}
            />
          </FormField>

          <FormField label="Copies">
            <QuantityStepper value={copies} onChange={setCopies} min={1} max={200} />
          </FormField>

          <Button
            variant="primary"
            className="w-full"
            icon={<Plus className="w-4 h-4" />}
            loading={addQueueMutation.isPending}
            onClick={() => addQueueMutation.mutate()}
          >
            Add to Print Queue
          </Button>
        </div>

        {/* Live WYSIWYG Preview & Queue */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white rounded-lg border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Live Label Preview ({templateSize})</h2>
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-lg p-6 flex justify-center">
              <div className="w-64 bg-white border border-slate-300 rounded p-3 shadow-xs space-y-1.5 text-slate-900">
                <div className="flex justify-between items-start gap-2">
                  <span className="text-xs font-bold leading-tight">
                    {activeVariant?.article?.name || activeVariant?.article_name || activeVariant?.articleName || 'Select Footwear'}
                  </span>
                  <span className="text-xs font-semibold px-1.5 py-0.5 bg-slate-100 rounded">
                    {activeVariant?.size?.name || activeVariant?.size_label || activeVariant?.size || 'UK 8'}
                  </span>
                </div>
                <div className="py-2 flex flex-col items-center border-y border-slate-100">
                  {activeVariant ? (
                    <Code128Barcode value={activeVariant.barcode || activeVariant.sku || ''} height={40} />
                  ) : (
                    <span className="text-xs text-slate-400">No variant selected</span>
                  )}
                </div>
                <div className="flex justify-between items-baseline text-xs">
                  <span className="font-mono text-[10px] text-slate-500">{activeVariant?.sku || '—'}</span>
                  <span className="font-bold tabular-nums">
                    MRP {formatINR(activeVariant?.mrp ?? activeVariant?.selling_price ?? 0)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <FilterBar
            chips={[
              { key: 'ALL', label: 'All', count: queue.length },
              { key: 'PENDING', label: 'Pending', count: pendingIds.length },
              { key: 'PRINTED', label: 'Printed' },
            ]}
            activeChip={queueFilter}
            onChipChange={(k) => setQueueFilter(k as 'ALL' | 'PENDING' | 'PRINTED')}
          />

          <DataTable
            data={filteredQueue}
            columns={columns}
            getRowId={(r, i) => r.id || String(i)}
            isLoading={isLoading}
            error={error}
            onRetry={refetch}
            selectable
            onSelectionChange={(ids) => setSelectedIds(ids)}
            emptyIcon={<ScanBarcode className="w-6 h-6" />}
            emptyTitle="Print queue is empty"
            emptyDescription="Select a footwear SKU on the left to queue barcode stickers."
          />
        </div>
      </div>

      <PrintPreview
        open={showPrint}
        onClose={() => setShowPrint(false)}
        title="Barcode Label Batch"
        onDownloadPdf={handleDownloadPdf}
        downloadingPdf={downloadingPdf}
      >
        <div className="grid grid-cols-2 gap-3">
          {expandedPrintLabels.map((lbl, i) => (
            <div key={`${lbl.sku}-${i}`} className="label-card border border-slate-300 p-2.5 rounded bg-white text-slate-900 space-y-1.5">
              <div className="flex items-start justify-between gap-1.5">
                <div className="text-xs font-bold leading-tight truncate">
                  {lbl.articleName}
                </div>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 bg-slate-100 rounded shrink-0">
                  {lbl.sizeLabel}
                </span>
              </div>
              <div className="py-1 border-y border-slate-100 flex justify-center">
                <Code128Barcode value={lbl.barcode} height={36} />
              </div>
              <div className="flex justify-between items-baseline text-[11px]">
                <span className="font-mono text-slate-600 truncate">{lbl.sku}</span>
                <span className="font-bold tabular-nums shrink-0">MRP {formatINR(lbl.mrp)}</span>
              </div>
            </div>
          ))}
        </div>
      </PrintPreview>
    </div>
  )
}
