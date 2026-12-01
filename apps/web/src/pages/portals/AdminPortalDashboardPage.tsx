import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Building2, Users, ShieldCheck, Database, ReceiptText, Boxes, ScanBarcode,
  Warehouse, Store, Receipt, ArrowLeftRight, Hourglass, PackageX, Truck,
  HeartHandshake, BadgePercent, BookOpen, Wallet, Landmark, BarChart3,
  Bell, Plug, ArrowRight, IndianRupee,
} from 'lucide-react'
import { api } from '../../lib/api'
import { formatINR } from '../../lib/format'
import { PageHeader, StatCard, Button, Card } from '../../components/ui'

const ADMIN_MODULES = [
  {
    group: 'Setup, Access & Configuration',
    items: [
      { label: 'Business Configuration', desc: 'Company, stores, GST & FY', to: '/admin/configuration/company', icon: Building2 },
      { label: 'Product & Master Data', desc: 'Articles, brands, sizes & colours', to: '/admin/masters', icon: Database },
      { label: 'Users & Staff', desc: 'Accounts, resets & lockouts', to: '/admin/users', icon: Users },
      { label: 'Roles & Permissions', desc: 'RBAC permission matrix', to: '/admin/roles', icon: ShieldCheck },
      { label: 'Notifications', desc: 'Operational alerts & rules', to: '/admin/notifications', icon: Bell },
      { label: 'Integrations', desc: 'WhatsApp, GST & printer status', to: '/admin/integrations', icon: Plug },
    ],
  },
  {
    group: 'Inventory & Supply Chain',
    items: [
      { label: 'Purchase Management', desc: 'Bills, GRN, Class A/B & returns', to: '/admin/purchases', icon: ReceiptText },
      { label: 'Inventory Management', desc: 'Stock, movements, audits & adjustments', to: '/admin/inventory', icon: Boxes },
      { label: 'Barcode Management', desc: 'Labels, scan & bulk print', to: '/admin/barcodes', icon: ScanBarcode },
      { label: 'Rack & Location', desc: 'Floor, rack & shelf hierarchy', to: '/admin/racks', icon: Warehouse },
      { label: 'Display Stock', desc: 'Showroom shelf allocations', to: '/admin/display', icon: Store },
      { label: 'Stock Transfers', desc: 'Inter-location movements', to: '/admin/transfers', icon: ArrowLeftRight },
      { label: 'Ageing & Clearance', desc: 'Age buckets & markdown rules', to: '/admin/ageing', icon: Hourglass },
      { label: 'Damaged Goods', desc: 'Inspection, repair & write-offs', to: '/admin/damaged', icon: PackageX },
    ],
  },
  {
    group: 'Sales, Partners & Finance',
    items: [
      { label: 'Sales & POS', desc: 'Billing, returns & size exchanges', to: '/admin/sales', icon: Receipt },
      { label: 'Vendors', desc: 'Suppliers & payables ledger', to: '/admin/vendors', icon: Truck },
      { label: 'Customers', desc: 'CRM, credit & follow-ups', to: '/admin/customers', icon: HeartHandshake },
      { label: 'Offers & Discounts', desc: 'Promotions & bill simulator', to: '/admin/offers', icon: BadgePercent },
      { label: 'Accounting & Finance', desc: 'COA, journals, expenses & P&L', to: '/admin/accounts', icon: BookOpen },
      { label: 'Capital & Withdrawals', desc: 'Owner equity & drawings', to: '/admin/capital', icon: Wallet },
      { label: 'Bank & GST', desc: 'Bank import, reconciliation & GSTR', to: '/admin/bank-gst', icon: Landmark },
      { label: 'Reports & Analytics', desc: 'CSV, XLSX & PDF exports', to: '/admin/reports', icon: BarChart3 },
    ],
  },
]

export function AdminPortalDashboardPage() {
  const navigate = useNavigate()

  const { data: kpis } = useQuery({
    queryKey: ['admin-dashboard-kpis'],
    queryFn: () => api.get('/dashboard/kpis', { params: { period: 'today' } }).then((r) => r.data?.data ?? {}),
  })

  const { data: usersData = [] } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get('/users').then((r) => r.data?.data ?? []),
  })

  const { data: rolesData = [] } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api.get('/roles').then((r) => r.data?.data ?? []),
  })

  const { data: storesData = [] } = useQuery({
    queryKey: ['company-stores'],
    queryFn: () => api.get('/company/stores').then((r) => r.data?.data ?? []),
  })

  const { data: alertsData = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: () => api.get('/alerts').then((r) => r.data?.data ?? []),
  })

  const users: any[] = Array.isArray(usersData) ? usersData : []
  const roles: any[] = Array.isArray(rolesData) ? rolesData : []
  const stores: any[] = Array.isArray(storesData) ? storesData : []
  const alerts: any[] = Array.isArray(alertsData) ? alertsData : []
  const unreadAlerts = alerts.filter((a) => !a.isRead && !a.is_read).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administrator Portal"
        description="Complete 20-module retail operations, configuration, inventory, finance, and staff access."
        breadcrumbs={[{ label: 'Administrator Portal' }, { label: 'Dashboard' }]}
        secondaryActions={
          <Button variant="outline" icon={<Building2 className="w-4 h-4" />} onClick={() => navigate('/admin/configuration/company')}>
            Business Config
          </Button>
        }
        primaryAction={
          <Button variant="primary" icon={<Users className="w-4 h-4" />} onClick={() => navigate('/admin/users')}>
            Manage Users
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Today's Sales"
          value={formatINR(Number(kpis?.salesRevenue || 0))}
          subtext={`${kpis?.billsCount || 0} bills today`}
          icon={<IndianRupee className="w-4 h-4" />}
          tone="teal"
          onClick={() => navigate('/admin/sales')}
        />
        <StatCard
          label="Stock Value (Cost)"
          value={formatINR(Number(kpis?.stockCostValue || 0))}
          subtext={`${kpis?.totalUnits || 0} units on hand`}
          icon={<Boxes className="w-4 h-4" />}
          onClick={() => navigate('/admin/inventory')}
        />
        <StatCard
          label="Active Staff & Roles"
          value={`${users.length} / ${roles.length}`}
          subtext={`${stores.length} active store(s)`}
          icon={<Users className="w-4 h-4" />}
          tone="success"
          onClick={() => navigate('/admin/users')}
        />
        <StatCard
          label="Operational Alerts"
          value={unreadAlerts}
          subtext={`${alerts.length} total notices`}
          icon={<Bell className="w-4 h-4" />}
          tone={unreadAlerts > 0 ? 'warning' : 'default'}
          onClick={() => navigate('/admin/notifications')}
        />
      </div>

      <div className="space-y-5">
        {ADMIN_MODULES.map((section) => (
          <Card key={section.group} className="p-5 space-y-3.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6E6E73]">
              {section.group}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {section.items.map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => navigate(item.to)}
                    className="group text-left p-3.5 rounded-xl border border-slate-200/80 bg-white hover:border-indigo-300 hover:bg-indigo-50/30 transition-all flex items-start gap-3"
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 group-hover:bg-indigo-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                      <Icon className="w-4 h-4" strokeWidth={1.6} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-semibold text-[#1D1D1F] truncate">{item.label}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-600 shrink-0" />
                      </div>
                      <p className="text-xs text-[#6E6E73] truncate mt-0.5">{item.desc}</p>
                    </div>
                  </button>
                )
              })}
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
