import * as React from 'react'
import { createPortal } from 'react-dom'
import { Download, Printer, X } from 'lucide-react'
import { Button } from './Button'

interface PrintPreviewProps {
  open: boolean
  onClose: () => void
  title: string
  onDownloadPdf?: () => void
  downloadingPdf?: boolean
  children: React.ReactNode
}

export function PrintPreview({
  open,
  onClose,
  title,
  onDownloadPdf,
  downloadingPdf = false,
  children,
}: PrintPreviewProps) {
  React.useEffect(() => {
    if (!open) return
    document.body.classList.add('has-print-preview')
    return () => {
      document.body.classList.remove('has-print-preview')
    }
  }, [open])

  if (!open) return null

  return createPortal(
    <div
      className="print-preview-root fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="print-preview-dialog w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="no-print px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <div className="flex items-center gap-2">
            {onDownloadPdf && (
              <Button
                size="sm"
                variant="outline"
                icon={<Download className="w-4 h-4" />}
                loading={downloadingPdf}
                onClick={onDownloadPdf}
              >
                Download PDF
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              icon={<Printer className="w-4 h-4" />}
              onClick={() => window.print()}
            >
              Print
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              aria-label="Close print preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="print-preview-scroll flex-1 overflow-y-auto p-6 bg-slate-100 flex justify-center">
          <div className="print-preview-sheet bg-white shadow-sm border border-slate-200 p-6 w-full max-w-lg text-slate-900">
            {children}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
