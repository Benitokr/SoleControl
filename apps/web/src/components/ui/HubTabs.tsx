import { useNavigate } from 'react-router-dom'
import { cn } from '../../lib/utils'

export interface HubTabItem {
  key: string
  label: string
  to?: string
  active?: boolean
  onClick?: () => void
}

export function HubTabs({ tabs }: { tabs: HubTabItem[] }) {
  const navigate = useNavigate()

  return (
    <div
      role="tablist"
      className="inline-flex max-w-full items-center gap-1 bg-white border border-slate-200/80 rounded-xl p-1 shadow-xs overflow-x-auto"
    >
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={!!t.active}
          type="button"
          onClick={() => {
            if (t.onClick) t.onClick()
            else if (t.to) navigate(t.to)
          }}
          className={cn(
            'px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors',
            t.active
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-slate-100/70'
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
