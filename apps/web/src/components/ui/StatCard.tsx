import * as React from 'react'
import { cn } from '../../lib/utils'

interface StatCardProps {
  label: string
  value: string | number
  subtext?: string
  icon?: React.ReactNode
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'teal'
  onClick?: () => void
  active?: boolean
  className?: string
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  tone = 'default',
  onClick,
  active,
  className,
}: StatCardProps) {
  const toneStyles: Record<string, string> = {
    default: 'text-slate-900',
    success: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-600',
    teal: 'text-indigo-700',
  }

  const iconBg: Record<string, string> = {
    default: 'bg-slate-100 text-slate-600',
    success: 'bg-emerald-50 text-emerald-700',
    warning: 'bg-amber-50 text-amber-700',
    danger: 'bg-red-50 text-red-600',
    teal: 'bg-indigo-50 text-indigo-700',
  }

  const Comp = onClick ? 'button' : 'div'

  const accentBar: Record<string, string> = {
    default: 'bg-slate-200',
    success: 'bg-emerald-500/80',
    warning: 'bg-amber-500/80',
    danger: 'bg-red-500/80',
    teal: 'bg-indigo-500/80',
  }

  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'w-full h-full text-left bg-white/75 backdrop-blur-2xl rounded-2xl border p-5 shadow-[0_6px_28px_rgba(15,23,42,0.04)] transition-all flex flex-col justify-between gap-3',
        active
          ? 'border-indigo-500 ring-2 ring-indigo-500/15 bg-white/95'
          : 'border-white/85 ring-1 ring-slate-200/60 hover:bg-white/90 hover:ring-slate-300/80',
        onClick && 'cursor-pointer hover:shadow-md',
        className
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
          <p className={cn('text-lg sm:text-xl 2xl:text-2xl font-semibold tabular-nums tracking-tight leading-tight break-words', toneStyles[tone])}>
            {value}
          </p>
        </div>
        {icon && (
          <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs', iconBg[tone])}>
            {icon}
          </div>
        )}
      </div>
      <div className="space-y-2">
        {subtext && <p className="text-xs text-slate-500 truncate">{subtext}</p>}
        <div className="h-1 w-full rounded-full bg-slate-100/90 overflow-hidden">
          <div className={cn('h-full w-2/5 rounded-full', accentBar[tone])} />
        </div>
      </div>
    </Comp>
  )
}
