import * as React from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { ConfirmDialog } from './ConfirmDialog'

interface DrawerProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  width?: 'md' | 'lg' | 'xl'
  isDirty?: boolean
  footer?: React.ReactNode
  children: React.ReactNode
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  width = 'md',
  isDirty = false,
  footer,
  children,
}: DrawerProps) {
  const [confirmDiscard, setConfirmDiscard] = React.useState(false)

  const attemptClose = React.useCallback(() => {
    if (isDirty) {
      setConfirmDiscard(true)
    } else {
      onClose()
    }
  }, [isDirty, onClose])

  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') attemptClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, attemptClose])

  if (!open) return null

  const widthClass =
    width === 'xl' ? 'max-w-2xl' : width === 'lg' ? 'max-w-xl' : 'max-w-md'

  const content = (
    <>
      <div
        className="fixed inset-0 !mt-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex justify-end"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) attemptClose()
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          className={`w-full ${widthClass} bg-white h-full shadow-2xl border-l border-slate-200/80 flex flex-col`}
        >
          <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0 bg-white">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#1D1D1F] tracking-tight">{title}</h2>
              {subtitle && <p className="text-xs text-[#6E6E73] mt-0.5">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={attemptClose}
              aria-label="Close drawer"
              className="p-1.5 rounded-lg text-slate-400 hover:text-[#1D1D1F] hover:bg-slate-100 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4 bg-white">{children}</div>

          {footer && (
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2.5 shrink-0">
              {footer}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false)
          onClose()
        }}
        title="Discard unsaved changes?"
        description="You have unsaved changes in this form. If you close now, your edits will be lost."
        confirmLabel="Discard changes"
        variant="warning"
      />
    </>
  )

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content
}
