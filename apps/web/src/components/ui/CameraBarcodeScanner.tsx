import * as React from 'react'
import { Camera, RefreshCw, ScanBarcode, VideoOff, CheckCircle2 } from 'lucide-react'
import { BrowserMultiFormatReader } from '@zxing/browser'
import { BarcodeFormat, DecodeHintType } from '@zxing/library'
import { Button } from './Button'

export interface CameraBarcodeScannerProps {
  onScan: (barcode: string) => void | Promise<void>
  autoStopOnScan?: boolean
  loading?: boolean
  className?: string
}

type ScannerStatus = 'idle' | 'starting' | 'active' | 'paused' | 'error'

function createZxingReader() {
  const hints = new Map()
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.CODE_128,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.CODE_39,
    BarcodeFormat.UPC_A,
    BarcodeFormat.QR_CODE,
  ])
  hints.set(DecodeHintType.TRY_HARDER, true)
  return new BrowserMultiFormatReader(hints)
}

export function CameraBarcodeScanner({
  onScan,
  autoStopOnScan = true,
  loading = false,
  className = '',
}: CameraBarcodeScannerProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null)
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const streamRef = React.useRef<MediaStream | null>(null)
  const timerRef = React.useRef<number | null>(null)
  const startingRef = React.useRef(false)
  const mountedRef = React.useRef(true)
  const lastScanRef = React.useRef<{ value: string; at: number }>({ value: '', at: 0 })
  const onScanRef = React.useRef(onScan)
  onScanRef.current = onScan

  const [status, setStatus] = React.useState<ScannerStatus>('idle')
  const [errorMsg, setErrorMsg] = React.useState('')
  const [lastDecoded, setLastDecoded] = React.useState('')
  const [decoderEngine, setDecoderEngine] = React.useState<'native+zxing' | 'zxing'>('zxing')

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const stopTracks = React.useCallback(() => {
    clearTimer()
    const stream = streamRef.current
    if (stream) {
      stream.getTracks().forEach((t) => {
        try { t.stop() } catch {}
      })
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [])

  const stopCamera = React.useCallback(() => {
    startingRef.current = false
    stopTracks()
    if (mountedRef.current) {
      setStatus('idle')
    }
  }, [stopTracks])

  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopTracks()
    }
  }, [stopTracks])

  const startCamera = React.useCallback(async () => {
    if (startingRef.current) return
    startingRef.current = true
    stopTracks()
    setErrorMsg('')
    setLastDecoded('')
    setStatus('starting')

    try {
      if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
        throw Object.assign(new Error('Camera access requires HTTPS or localhost.'), { name: 'SecurityError' })
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw Object.assign(new Error('Camera API is not supported in this browser.'), { name: 'NotSupportedError' })
      }

      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [])
      const videoInputs = devices.filter((d) => d.kind === 'videoinput')
      if (devices.length > 0 && videoInputs.length === 0) {
        throw Object.assign(new Error('No camera hardware detected.'), { name: 'NotFoundError' })
      }

      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
      } catch (constraintErr: any) {
        if (constraintErr?.name === 'OverconstrainedError' || constraintErr?.name === 'ConstraintNotSatisfiedError') {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        } else {
          throw constraintErr
        }
      }

      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }

      streamRef.current = stream
      const video = videoRef.current
      if (!video) {
        stream.getTracks().forEach((t) => t.stop())
        streamRef.current = null
        throw new Error('Video preview element is unavailable.')
      }

      video.srcObject = stream

      await new Promise<void>((resolve, reject) => {
        if (video.readyState >= 1 && video.videoWidth > 0) {
          resolve()
          return
        }
        const onLoaded = () => {
          cleanup()
          resolve()
        }
        const onErr = () => {
          cleanup()
          reject(new Error('Failed to load camera video stream.'))
        }
        const timeout = window.setTimeout(() => {
          cleanup()
          resolve()
        }, 4000)
        const cleanup = () => {
          window.clearTimeout(timeout)
          video.removeEventListener('loadedmetadata', onLoaded)
          video.removeEventListener('error', onErr)
        }
        video.addEventListener('loadedmetadata', onLoaded)
        video.addEventListener('error', onErr)
      })

      await video.play()

      if (!mountedRef.current || streamRef.current !== stream) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }

      setStatus('active')
      startingRef.current = false

      // Prepare native BarcodeDetector (if code_128 supported) + ZXing fallback
      let nativeDetector: any = null
      const BarcodeDetectorCtor = (window as any).BarcodeDetector
      if (BarcodeDetectorCtor) {
        try {
          const supported: string[] = typeof BarcodeDetectorCtor.getSupportedFormats === 'function'
            ? await BarcodeDetectorCtor.getSupportedFormats()
            : ['code_128', 'ean_13', 'ean_8', 'code_39', 'upc_a', 'qr_code']
          const wanted = ['code_128', 'ean_13', 'ean_8', 'code_39', 'upc_a', 'qr_code'].filter((f) => supported.includes(f))
          if (wanted.includes('code_128') || wanted.length > 0) {
            nativeDetector = new BarcodeDetectorCtor({ formats: wanted.length ? wanted : ['code_128'] })
            setDecoderEngine('native+zxing')
          }
        } catch {
          nativeDetector = null
        }
      }

      const zxingReader = createZxingReader()
      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas')
      }

      const decodeTick = async () => {
        if (!mountedRef.current || !streamRef.current || !videoRef.current) return
        const v = videoRef.current
        if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
          const canvas = canvasRef.current!
          if (canvas.width !== v.videoWidth || canvas.height !== v.videoHeight) {
            canvas.width = v.videoWidth
            canvas.height = v.videoHeight
          }
          const ctx = canvas.getContext('2d', { willReadFrequently: true })
          if (ctx) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
            let decoded = ''

            if (nativeDetector) {
              try {
                const hits = await nativeDetector.detect(canvas)
                if (hits?.length && hits[0]?.rawValue) {
                  decoded = String(hits[0].rawValue).trim()
                }
              } catch {}
            }

            if (!decoded) {
              try {
                const res = zxingReader.decodeFromCanvas(canvas)
                const txt = res?.getText?.()
                if (txt) decoded = String(txt).trim()
              } catch {
                // NotFoundException is expected on frames without a readable barcode
              }
            }

            if (decoded) {
              const now = Date.now()
              const isDuplicate =
                decoded === lastScanRef.current.value && now - lastScanRef.current.at < 2000
              if (!isDuplicate) {
                lastScanRef.current = { value: decoded, at: now }
                setLastDecoded(decoded)
                if (autoStopOnScan) {
                  stopTracks()
                  setStatus('paused')
                }
                await onScanRef.current(decoded)
                if (autoStopOnScan) return
              }
            }
          }
        }

        if (mountedRef.current && streamRef.current) {
          timerRef.current = window.setTimeout(decodeTick, 150)
        }
      }

      timerRef.current = window.setTimeout(decodeTick, 150)
    } catch (err: any) {
      startingRef.current = false
      stopTracks()
      if (!mountedRef.current) return
      const name = String(err?.name || '')
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg('Camera permission was denied. Allow camera access in browser settings or use manual barcode entry below.')
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMsg('No camera device found on this system. Use manual barcode or SKU entry below.')
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setErrorMsg('Camera is already in use by another application. Close other camera apps and retry.')
      } else if (name === 'SecurityError') {
        setErrorMsg('Camera requires a secure context (HTTPS or localhost).')
      } else {
        setErrorMsg(err?.message || 'Could not start camera. Use manual barcode or SKU entry below.')
      }
      setStatus('error')
    }
  }, [autoStopOnScan, stopTracks])

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#1D1D1F]">
          <Camera className="w-4 h-4 text-[#4338CA]" />
          <span>Camera Barcode Scanner</span>
          {status === 'active' && (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              Live · {decoderEngine === 'native+zxing' ? 'Auto + ZXing' : 'ZXing CODE128'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {status === 'active' ? (
            <Button size="sm" variant="outline" onClick={stopCamera}>
              Stop Camera
            </Button>
          ) : status === 'paused' ? (
            <Button
              size="sm"
              variant="primary"
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={startCamera}
            >
              Scan Again
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              icon={<Camera className="w-3.5 h-3.5" />}
              loading={status === 'starting'}
              onClick={startCamera}
            >
              Start Camera
            </Button>
          )}
        </div>
      </div>

      {status === 'error' && errorMsg && (
        <div role="alert" className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <VideoOff className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <Button size="sm" variant="outline" onClick={startCamera}>
            Retry
          </Button>
        </div>
      )}

      {lastDecoded && (
        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Decoded barcode: <strong className="font-mono">{lastDecoded}</strong>
              {loading ? ' — looking up variant…' : ''}
            </span>
          </div>
          {status !== 'active' && (
            <button
              type="button"
              onClick={startCamera}
              className="text-emerald-700 font-medium hover:underline"
            >
              Scan another
            </button>
          )}
        </div>
      )}

      <div
        className={`relative rounded-lg overflow-hidden bg-slate-950 aspect-video max-h-72 flex items-center justify-center ${
          status === 'active' || status === 'starting' ? 'block' : 'hidden'
        }`}
      >
        <video
          ref={videoRef}
          className="w-full h-full object-cover"
          muted
          playsInline
          autoPlay
        />
        {status === 'active' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6">
            <div className="w-64 sm:w-72 h-28 border-2 border-indigo-400/90 rounded-lg shadow-[0_0_0_9999px_rgba(15,23,42,0.35)] relative">
              <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-0.5 bg-red-500/80" />
            </div>
            <p className="mt-3 text-[11px] font-medium text-white bg-slate-900/75 px-2.5 py-1 rounded-full">
              Align CODE128 barcode inside the frame (15–25 cm away)
            </p>
          </div>
        )}
      </div>

      {status === 'idle' && !lastDecoded && (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-4 flex items-center gap-3 text-xs text-slate-500">
          <ScanBarcode className="w-5 h-5 text-slate-400 shrink-0" />
          <span>
            Click <strong>Start Camera</strong> to scan shoebox or thermal CODE128 barcodes, or enter a barcode / SKU manually below.
          </span>
        </div>
      )}
    </div>
  )
}
