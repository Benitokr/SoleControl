import * as React from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

export interface BreadcrumbItem {
  label: string
  to?: string
}

interface PageHeaderProps {
  title: string
  description?: string
  breadcrumbs?: BreadcrumbItem[]
  primaryAction?: React.ReactNode
  secondaryActions?: React.ReactNode
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  primaryAction,
  secondaryActions,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-5 border-b border-slate-200/80">
      <div className="min-w-0 space-y-1">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#6E6E73] flex-wrap">
            {breadcrumbs.map((b, i) => (
              <React.Fragment key={i}>
                {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                {b.to ? (
                  <Link to={b.to} className="hover:text-indigo-600 transition-colors">
                    {b.label}
                  </Link>
                ) : (
                  <span className="text-[#1D1D1F] font-medium">{b.label}</span>
                )}
              </React.Fragment>
            ))}
          </nav>
        )}
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1D1D1F]">
          {title}
        </h1>
        {description && (
          <p className="text-sm text-[#6E6E73] max-w-2xl">{description}</p>
        )}
      </div>

      {(secondaryActions || primaryAction) && (
        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          {secondaryActions}
          {primaryAction}
        </div>
      )}
    </div>
  )
}
