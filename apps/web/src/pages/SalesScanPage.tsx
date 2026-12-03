import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, MapPin, ShoppingBag, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '../lib/api'
import { formatINR, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, Button, StatusBadge, FormField, CameraBarcodeScanner, inputBaseClass,
} from '../components/ui'

export function SalesScanPage() {
  const navigate = useNavigate()
  const [manualCode, setManualCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [scanError, setScanError] = useState('')
  const [scanResult, setScanResult] = useState<any | null>(null)

  const lookupCode = async (code: string) => {
    const clean = code.trim()
    if (!clean) {
      setScanError('Enter or scan a barcode or SKU.')
      return
    }
    setLoading(true)
    setScanError('')
    try {
      const res = await api.get(`/sales/scan/${encodeURIComponent(clean)}`)
      setScanResult(res.data?.data ?? null)
    } catch (err) {
      setScanResult(null)
      const msg = getApiErrorMessage(err, `Product not found for "${clean}"`)
      setScanError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <PageHeader
        title="Mobile Barcode & Rack Scanner"
        description="Scan footwear barcodes with your device camera or enter a barcode / SKU to check price, stock, and rack location."
        breadcrumbs={[{ label: 'Sales Executive Portal' }, { label: 'Scan' }]}
        primaryAction={
          <Button variant="primary" icon={<ShoppingBag className="w-4 h-4" />} onClick={() => navigate('/sales/pos')}>
            Open POS Billing
          </Button>
        }
      />

      <div className="bg-white rounded-xl border border-[#E5E7EB] p-5 space-y-4">
        <CameraBarcodeScanner
          loading={loading}
          onScan={(decoded) => {
            setManualCode(decoded)
            return lookupCode(decoded)
          }}
        />

        <form
          onSubmit={(e) => {
            e.preventDefault()
            lookupCode(manualCode)
          }}
          className="flex flex-col sm:flex-row gap-2 items-end"
        >
          <FormField label="Manual Barcode / SKU Entry" className="flex-1">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Scan or type barcode (e.g. 890…) or SKU…"
                className={`${inputBaseClass} pl-9 font-mono`}
              />
            </div>
          </FormField>
          <Button type="submit" variant="primary" loading={loading}>
            Lookup Footwear
          </Button>
        </form>

        {scanError && (
          <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{scanError}</span>
          </div>
        )}
      </div>

      {scanResult?.variant && (
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{scanResult.variant.article_name || scanResult.variant.sku}</h3>
              <p className="font-mono text-xs text-slate-500 mt-0.5">
                SKU: {scanResult.variant.sku} · Barcode: {scanResult.variant.barcode}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Size: <strong>{scanResult.variant.size_label || '—'}</strong> · Colour: <strong>{scanResult.variant.colour_name || '—'}</strong>
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold tabular-nums text-[#4F46E5]">
                {formatINR(scanResult.variant.selling_price ?? scanResult.variant.mrp ?? 0)}
              </p>
              <StatusBadge status={Number(scanResult.totalQty || 0) > 0 ? 'ACTIVE' : 'INACTIVE'} label={`${scanResult.totalQty || 0} pairs in stock`} />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-2">
            <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#4338CA]" />
              Rack & Shelf Locations
            </p>
            {Array.isArray(scanResult.locations) && scanResult.locations.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {scanResult.locations.map((loc: any, i: number) => (
                  <div key={i} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex justify-between text-xs">
                    <span>{loc.location_name || loc.location_code || 'Main Store'} ({loc.location_type || 'RACK'})</span>
                    <span className="font-semibold tabular-nums">{loc.quantity} pairs</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-red-600">Out of stock in all locations.</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
