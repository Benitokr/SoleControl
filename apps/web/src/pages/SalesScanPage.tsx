import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, Search, MapPin, ShoppingBag, VideoOff } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '../lib/api'
import { formatINR, getApiErrorMessage } from '../lib/format'
import { PageHeader, Button, StatusBadge, FormField, inputBaseClass } from '../components/ui'

export function SalesScanPage() {
  const navigate = useNavigate()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [manualCode, setManualCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [scanResult, setScanResult] = useState<any | null>(null)

  const stopCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream | null
    stream?.getTracks().forEach((t) => t.stop())
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraActive(false)
  }

  useEffect(() => () => stopCamera(), [])

  const lookupCode = async (code: string) => {
    const clean = code.trim()
    if (!clean) return
    setLoading(true)
    try {
      const res = await api.get(`/sales/scan/${encodeURIComponent(clean)}`)
      setScanResult(res.data?.data ?? null)
    } catch (err) {
      setScanResult(null)
      toast.error(getApiErrorMessage(err, `No footwear variant found for "${clean}"`))
    } finally {
      setLoading(false)
    }
  }

  const startCamera = async () => {
    setCameraError('')
    stopCamera()
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser or requires HTTPS. Use manual barcode or SKU entry below.')
      return
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [])
      const videoInputs = devices.filter((d) => d.kind === 'videoinput')
      if (devices.length > 0 && videoInputs.length === 0) {
        setCameraError('No camera hardware detected on this device. Enter barcode or SKU manually below.')
        return
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setCameraActive(true)

      const BarcodeDetectorCtor = (window as any).BarcodeDetector
      if (!BarcodeDetectorCtor) {
        setCameraError('Live preview is active, but automatic BarcodeDetector is unsupported in this browser. Type the barcode or SKU manually below.')
        return
      }
      const detector = new BarcodeDetectorCtor({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'qr_code'] })
      let lastScanned = ''
      const tick = async () => {
        if (!videoRef.current || !videoRef.current.srcObject) return
        try {
          const codes = await detector.detect(videoRef.current)
          if (codes?.length && codes[0].rawValue && codes[0].rawValue !== lastScanned) {
            lastScanned = codes[0].rawValue
            stopCamera()
            setManualCode(lastScanned)
            lookupCode(lastScanned)
            return
          }
        } catch {}
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    } catch (err: any) {
      const name = String(err?.name || '')
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError('Camera permission was denied. Allow camera access in browser settings or enter barcode / SKU manually below.')
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraError('No camera device found. Enter barcode / SKU manually below.')
      } else {
        setCameraError('Could not start camera. Enter barcode / SKU manually below.')
      }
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
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1D1D1F]">
            <Camera className="w-4 h-4 text-[#4338CA]" />
            <span>Camera Barcode Scanner</span>
          </div>
          {cameraActive ? (
            <Button size="sm" variant="outline" onClick={stopCamera}>Stop Camera</Button>
          ) : (
            <Button size="sm" variant="outline" icon={<Camera className="w-3.5 h-3.5" />} onClick={startCamera}>
              Enable Camera
            </Button>
          )}
        </div>

        {cameraError && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
            <VideoOff className="w-4 h-4 shrink-0" />
            <span>{cameraError}</span>
          </div>
        )}

        {cameraActive && (
          <div className="rounded-lg overflow-hidden bg-slate-900 aspect-video max-h-64 flex items-center justify-center">
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
          </div>
        )}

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
