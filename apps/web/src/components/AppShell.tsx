import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect, useMemo } from 'react'
import {
  LayoutDashboard, Building2, Database, Users, ShieldCheck,
  ReceiptText, Boxes, ScanBarcode, Warehouse, Store, Receipt,
  ArrowLeftRight, Hourglass, PackageX, Truck, HeartHandshake,
  BadgePercent, BookOpen, Wallet, Landmark, BarChart3, ScrollText,
  Plug, ChevronLeft, ChevronRight, ChevronDown, Bell, LogOut, Search,
  Menu, X, ShoppingBag, Activity, Lightbulb, ClipboardList,
  Home, Keyboard, WifiOff, Plus,
} from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { resolveActivePortal, PORTAL_CONFIGS } from '../lib/portals'
import { cn } from '../lib/utils'
import { SearchableCombobox } from './ui/SearchableCombobox'

interface NavItem {
  label: string
  to: string
  icon: React.ReactNode
  permission?: string
}

interface NavGroup {
  id: string
  title: string
  items: NavItem[]
}

// Fixed sidebar group order: Overview, Sales, Inventory, Purchasing, Finance, Reports, Administration
const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    title: 'Overview',
    items: [
      { label: 'Dashboard', to: '/dashboard', icon: <LayoutDashboard className="w-4 h-4" />, permission: 'dashboard.view' },
    ],
  },
  {
    id: 'sales',
    title: 'Sales',
    items: [
      { label: 'Sales Overview', to: '/sales?tab=overview', icon: <Receipt className="w-4 h-4" />, permission: 'sales.view' },
      { label: 'POS Billing', to: '/sales/pos', icon: <ShoppingBag className="w-4 h-4" />, permission: 'sales.create' },
      { label: 'Sales History & Returns', to: '/sales', icon: <Receipt className="w-4 h-4" />, permission: 'sales.view' },
      { label: 'Mobile Barcode Scan', to: '/sales/scan', icon: <ScanBarcode className="w-4 h-4" />, permission: 'sales.view' },
      { label: 'Override Approvals', to: '/sales/approvals', icon: <ShieldCheck className="w-4 h-4" />, permission: 'sales.view' },
      { label: 'Customers', to: '/customers', icon: <HeartHandshake className="w-4 h-4" />, permission: 'customers.view' },
      { label: 'Follow-ups & Reminders', to: '/sales/follow-ups', icon: <Bell className="w-4 h-4" />, permission: 'customers.view' },
      { label: 'Customer Referrals', to: '/referrals', icon: <BadgePercent className="w-4 h-4" />, permission: 'customers.view' },
      { label: 'Offers & Discounts', to: '/offers', icon: <BadgePercent className="w-4 h-4" />, permission: 'offers.view' },
    ],
  },
  {
    id: 'inventory',
    title: 'Inventory',
    items: [
      { label: 'Inventory Overview', to: '/inventory?tab=overview', icon: <Boxes className="w-4 h-4" />, permission: 'inventory.view' },
      { label: 'Stock', to: '/inventory', icon: <Boxes className="w-4 h-4" />, permission: 'inventory.view' },
      { label: 'Display Stock', to: '/display', icon: <Store className="w-4 h-4" />, permission: 'display_stock.view' },
      { label: 'Stock Transfers', to: '/transfers', icon: <ArrowLeftRight className="w-4 h-4" />, permission: 'stock_transfers.view' },
      { label: 'Ageing & Clearance', to: '/ageing', icon: <Hourglass className="w-4 h-4" />, permission: 'ageing.view' },
      { label: 'Damaged Goods', to: '/damage', icon: <PackageX className="w-4 h-4" />, permission: 'damaged_goods.view' },
      { label: 'Barcodes & Labels', to: '/barcodes', icon: <ScanBarcode className="w-4 h-4" />, permission: 'barcodes.view' },
    ],
  },
  {
    id: 'purchasing',
    title: 'Purchasing',
    items: [
      { label: 'Purchasing Overview', to: '/purchases?tab=overview', icon: <ReceiptText className="w-4 h-4" />, permission: 'purchases.view' },
      { label: 'Purchase Orders', to: '/purchases?tab=orders', icon: <ClipboardList className="w-4 h-4" />, permission: 'purchases.view' },
      { label: 'Purchase Bills / GRN', to: '/purchases', icon: <ReceiptText className="w-4 h-4" />, permission: 'purchases.view' },
      { label: 'Vendors', to: '/vendors', icon: <Truck className="w-4 h-4" />, permission: 'vendors.view' },
    ],
  },
  {
    id: 'finance',
    title: 'Finance',
    items: [
      { label: 'Accounting & Ledgers', to: '/accounting', icon: <BookOpen className="w-4 h-4" />, permission: 'accounting.view' },
      { label: 'Cheques & Clearing', to: '/accounts/cheques', icon: <ClipboardList className="w-4 h-4" />, permission: 'accounting.view' },
      { label: 'Payment Allocation', to: '/accounts/payments/allocate', icon: <BookOpen className="w-4 h-4" />, permission: 'accounting.view' },
      { label: 'Purchase Class A/B', to: '/accounts/classification', icon: <ReceiptText className="w-4 h-4" />, permission: 'purchases.view' },
      { label: 'Capital & Withdrawals', to: '/capital', icon: <Wallet className="w-4 h-4" />, permission: 'capital.view' },
      { label: 'Bank & GST', to: '/bank-gst', icon: <Landmark className="w-4 h-4" />, permission: 'bank_gst.view' },
      { label: 'GSTR-1 (Outward)', to: '/accounts/gst/gstr-1', icon: <BarChart3 className="w-4 h-4" />, permission: 'bank_gst.view' },
      { label: 'GSTR-2 (ITC)', to: '/accounts/gst/gstr-2', icon: <BarChart3 className="w-4 h-4" />, permission: 'bank_gst.view' },
      { label: 'GSTR-3B Summary', to: '/accounts/gst/gstr-3b', icon: <BarChart3 className="w-4 h-4" />, permission: 'bank_gst.view' },
      { label: 'e-Invoice Prep', to: '/accounts/gst/e-invoice', icon: <Landmark className="w-4 h-4" />, permission: 'bank_gst.view' },
    ],
  },
  {
    id: 'reports',
    title: 'Reports',
    items: [
      { label: 'Reports & Exports', to: '/reports', icon: <BarChart3 className="w-4 h-4" />, permission: 'reports.view' },
      { label: 'Business Insights', to: '/insights', icon: <Lightbulb className="w-4 h-4" />, permission: 'reports.view' },
    ],
  },
  {
    id: 'administration',
    title: 'Administration',
    items: [
      { label: 'Master Data (Catalog)', to: '/masters', icon: <Database className="w-4 h-4" />, permission: 'masters.view' },
      { label: 'Company Settings', to: '/company', icon: <Building2 className="w-4 h-4" />, permission: 'company.view' },
      { label: 'Locations', to: '/locations', icon: <Warehouse className="w-4 h-4" />, permission: 'locations.view' },
      { label: 'Users', to: '/users', icon: <Users className="w-4 h-4" />, permission: 'users.view' },
      { label: 'Roles & Permissions', to: '/roles', icon: <ShieldCheck className="w-4 h-4" />, permission: 'roles.view' },
      { label: 'Notifications', to: '/notifications', icon: <Bell className="w-4 h-4" />, permission: 'audit.view' },
      { label: 'Audit Trail', to: '/audit', icon: <ScrollText className="w-4 h-4" />, permission: 'audit.view' },
      { label: 'Integrations', to: '/integrations', icon: <Plug className="w-4 h-4" />, permission: 'integrations.view' },
      { label: 'System Health', to: '/system-health', icon: <Activity className="w-4 h-4" />, permission: 'audit.view' },
      { label: 'Database Explorer', to: '/database', icon: <Database className="w-4 h-4" />, permission: 'audit.view' },
    ],
  },
]

const ROUTE_META: Record<string, { title: string; group: string }> = {
  '/dashboard': { title: 'Dashboard', group: 'Overview' },
  '/sales/pos': { title: 'POS Billing', group: 'Sales' },
  '/sales': { title: 'Sales & POS', group: 'Sales' },
  '/customers': { title: 'Customers', group: 'Sales' },
  '/offers': { title: 'Offers & Discounts', group: 'Sales' },
  '/inventory': { title: 'Inventory & Stock', group: 'Inventory' },
  '/display': { title: 'Display Stock', group: 'Inventory' },
  '/transfers': { title: 'Stock Transfers', group: 'Inventory' },
  '/ageing': { title: 'Ageing & Clearance', group: 'Inventory' },
  '/damage': { title: 'Damaged Goods', group: 'Inventory' },
  '/barcodes': { title: 'Barcodes & Labels', group: 'Inventory' },
  '/purchases': { title: 'Purchasing & Goods Inward', group: 'Purchasing' },
  '/purchases/new': { title: 'New Purchase Bill', group: 'Purchasing' },
  '/vendors': { title: 'Vendors', group: 'Purchasing' },
  '/accounting': { title: 'Accounting & Ledgers', group: 'Finance' },
  '/capital': { title: 'Capital & Withdrawals', group: 'Finance' },
  '/bank-gst': { title: 'Bank & GST', group: 'Finance' },
  '/accounts/gst/gstr-1': { title: 'GSTR-1 Outward Supplies', group: 'Finance' },
  '/accounts/gst/gstr-2': { title: 'GSTR-2 Input Tax Credit', group: 'Finance' },
  '/accounts/gst/gstr-3b': { title: 'GSTR-3B Summary', group: 'Finance' },
  '/accounts/gst/e-invoice': { title: 'e-Invoice Management', group: 'Finance' },
  '/referrals': { title: 'Customer Referrals', group: 'Sales' },
  '/profile': { title: 'My Profile & Security', group: 'Account' },
  '/reports': { title: 'Reports & Exports', group: 'Reports' },
  '/insights': { title: 'Business Insights', group: 'Reports' },
  '/masters': { title: 'Catalog & Master Data', group: 'Administration' },
  '/masters/articles/new': { title: 'New Footwear Article', group: 'Administration' },
  '/company': { title: 'Company Settings', group: 'Administration' },
  '/locations': { title: 'Locations', group: 'Administration' },
  '/users': { title: 'Users & Personnel', group: 'Administration' },
  '/roles': { title: 'Roles & Permissions', group: 'Administration' },
  '/notifications': { title: 'Notifications & Alerts', group: 'Administration' },
  '/audit': { title: 'Audit Trail', group: 'Administration' },
  '/integrations': { title: 'Integrations', group: 'Administration' },
  '/system-health': { title: 'System Health', group: 'Administration' },
  '/database': { title: 'Database Explorer', group: 'Administration' },
}

export function AppShell() {
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const { user, logout, setUser, hasPermission } = useAuthStore()

  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sc-sidebar') === 'true')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [showPalette, setShowPalette] = useState(false)
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [paletteQuery, setPaletteQuery] = useState('')
  const [activeStoreId, setActiveStoreId] = useState('')
  const [isOnline, setIsOnline] = useState(() => navigator.onLine)
  const routeMeta = useMemo(() => {
    const base = ROUTE_META[location.pathname] || { title: 'SoleControl', group: 'Overview' }
    const params = new URLSearchParams(location.search)
    const tab = params.get('tab')
    if (location.pathname === '/purchases' && tab === 'orders') {
      return { title: 'Purchase Orders', group: 'Purchasing' }
    }
    if (location.pathname === '/purchases' && tab === 'overview') {
      return { title: 'Purchasing Overview', group: 'Purchasing' }
    }
    if (location.pathname === '/sales' && tab === 'overview') {
      return { title: 'Sales Overview', group: 'Sales' }
    }
    if (location.pathname === '/inventory' && tab === 'overview') {
      return { title: 'Inventory Overview', group: 'Inventory' }
    }
    return base
  }, [location.pathname, location.search])

  // Expand the group containing the active page (Administration collapsed by default unless active)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    [routeMeta.group.toLowerCase()]: true,
  }))

  useEffect(() => {
    const activeId = routeMeta.group.toLowerCase()
    setOpenGroups((prev) => (prev[activeId] ? prev : { ...prev, [activeId]: true }))
    document.title = `${routeMeta.title} · SoleControl`
  }, [routeMeta.group, routeMeta.title])

  useEffect(() => {
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  // Verify current session and sync authoritative role/permissions from server
  useEffect(() => {
    let active = true
    api.get('/auth/me')
      .then((res) => {
        if (active && res.data?.data) {
          setUser(res.data.data)
        }
      })
      .catch((err) => {
        if (active && err?.response?.status === 401) {
          logout()
          queryClient.clear()
          navigate('/login', { replace: true })
        }
      })
    return () => { active = false }
  }, [])

  const { data: storesData } = useQuery({
    queryKey: ['stores'],
    enabled: hasPermission('company.view'),
    queryFn: () =>
      api.get('/company/stores').then((r) =>
        (r.data?.data ?? []).map((st: any) => ({
          ...st,
          name: /forty\s*v/i.test(String(st?.name || '')) ? 'SoleControl Demo Store' : st.name,
        }))
      ),
  })

  const { data: alertsData } = useQuery({
    queryKey: ['alerts'],
    queryFn: () => api.get('/alerts').then((r) => r.data?.data ?? []),
  })

  const { data: profileData } = useQuery({
    queryKey: ['company-profile'],
    queryFn: () => api.get('/company/profile').then((r) => r.data?.data ?? {}),
  })

  const clientLogo = profileData?.logoUrl || profileData?.logo_url || ''
  const stores: any[] = Array.isArray(storesData) ? storesData : []
  const activeStores = stores.filter((s) => s.isActive !== false && s.is_active !== false)
  const currentStore =
    activeStores.find((s) => s.id === activeStoreId) ||
    activeStores[0] || { id: 'store-1', name: 'Main Store' }

  const alertsList: any[] = Array.isArray(alertsData) ? alertsData : []
  const unreadCount = alertsList.filter((a) => !a.isRead && !a.is_read).length

  const activePortal = useMemo(
    () => resolveActivePortal(user?.roleCode, location.pathname),
    [user?.roleCode, location.pathname]
  )

  const portalIcon = (key: string) => {
    const map: Record<string, React.ReactNode> = {
      dashboard: <LayoutDashboard className="w-4 h-4" strokeWidth={1.6} />,
      pos: <ShoppingBag className="w-4 h-4" strokeWidth={1.6} />,
      sales: <Receipt className="w-4 h-4" strokeWidth={1.6} />,
      inventory: <Boxes className="w-4 h-4" strokeWidth={1.6} />,
      customers: <HeartHandshake className="w-4 h-4" strokeWidth={1.6} />,
      offers: <BadgePercent className="w-4 h-4" strokeWidth={1.6} />,
      purchases: <ReceiptText className="w-4 h-4" strokeWidth={1.6} />,
      masters: <Database className="w-4 h-4" strokeWidth={1.6} />,
      locations: <Warehouse className="w-4 h-4" strokeWidth={1.6} />,
      barcodes: <ScanBarcode className="w-4 h-4" strokeWidth={1.6} />,
      display: <Store className="w-4 h-4" strokeWidth={1.6} />,
      transfers: <ArrowLeftRight className="w-4 h-4" strokeWidth={1.6} />,
      ageing: <Hourglass className="w-4 h-4" strokeWidth={1.6} />,
      damage: <PackageX className="w-4 h-4" strokeWidth={1.6} />,
      accounting: <BookOpen className="w-4 h-4" strokeWidth={1.6} />,
      cheques: <ClipboardList className="w-4 h-4" strokeWidth={1.6} />,
      followups: <Bell className="w-4 h-4" strokeWidth={1.6} />,
      vendors: <Truck className="w-4 h-4" strokeWidth={1.6} />,
      bank: <Landmark className="w-4 h-4" strokeWidth={1.6} />,
      capital: <Wallet className="w-4 h-4" strokeWidth={1.6} />,
      reports: <BarChart3 className="w-4 h-4" strokeWidth={1.6} />,
      insights: <Lightbulb className="w-4 h-4" strokeWidth={1.6} />,
      notifications: <Bell className="w-4 h-4" strokeWidth={1.6} />,
      audit: <ScrollText className="w-4 h-4" strokeWidth={1.6} />,
      company: <Building2 className="w-4 h-4" strokeWidth={1.6} />,
      users: <Users className="w-4 h-4" strokeWidth={1.6} />,
      roles: <ShieldCheck className="w-4 h-4" strokeWidth={1.6} />,
      integrations: <Plug className="w-4 h-4" strokeWidth={1.6} />,
    }
    return map[key] || <LayoutDashboard className="w-4 h-4" strokeWidth={1.6} />
  }

  const visibleGroups = useMemo(() => {
    if (activePortal.id !== 'superadmin' && activePortal.groups.length > 0) {
      return activePortal.groups
        .map((g, idx) => ({
          id: `${activePortal.id}-${idx}`,
          title: g.label,
          items: g.items
            .filter((item) => !item.permission || hasPermission(item.permission))
            .map((item) => ({
              to: item.to,
              label: item.label,
              icon: portalIcon(item.iconKey),
              permission: item.permission,
            })),
        }))
        .filter((g) => g.items.length > 0)
    }
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => !item.permission || hasPermission(item.permission)),
    })).filter((g) => g.items.length > 0)
  }, [activePortal, hasPermission])

  const allVisibleItems = useMemo(
    () => visibleGroups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.title }))),
    [visibleGroups]
  )

  const QUICK_ACTIONS = useMemo(
    () =>
      [
        { label: 'Action: New Sale (POS)', to: '/sales/pos', group: 'Quick Action', permission: 'sales.create', icon: <Plus className="w-4 h-4 text-indigo-600" /> },
        { label: 'Action: New Purchase Bill', to: '/purchases/new', group: 'Quick Action', permission: 'purchases.create', icon: <Plus className="w-4 h-4 text-indigo-600" /> },
        { label: 'Action: New Footwear Article', to: '/masters/articles/new', group: 'Quick Action', permission: 'masters.create', icon: <Plus className="w-4 h-4 text-indigo-600" /> },
      ].filter((a) => hasPermission(a.permission)),
    [hasPermission]
  )

  const { data: searchRecords = [], isFetching: searchingRecords } = useQuery({
    queryKey: ['global-search', paletteQuery.trim()],
    enabled: showPalette && paletteQuery.trim().length >= 2,
    queryFn: () =>
      api.get(`/search?q=${encodeURIComponent(paletteQuery.trim())}`).then((r) => r.data?.data ?? []),
  })

  const filteredPalette = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase()
    const pool = [...QUICK_ACTIONS, ...allVisibleItems]
    if (!q) return pool.slice(0, 14)
    return pool.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    )
  }, [allVisibleItems, QUICK_ACTIONS, paletteQuery])

  useEffect(() => {
    setMobileOpen(false)
    setShowUserMenu(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const isInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setShowPalette((p) => !p)
      } else if (!isInput && e.key === '?') {
        e.preventDefault()
        setShowShortcuts((s) => !s)
      } else if (e.key === 'Escape') {
        setShowPalette(false)
        setShowShortcuts(false)
        setMobileOpen(false)
        setShowUserMenu(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const toggleCollapse = () => {
    const next = !collapsed
    setCollapsed(next)
    localStorage.setItem('sc-sidebar', String(next))
  }

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      // Proceed with local sign-out
    } finally {
      logout()
      queryClient.clear()
      navigate('/login', { replace: true })
    }
  }

  const renderSidebarContent = (isMobile = false) => (
    <div
      className={cn(
        'flex flex-col h-full bg-white/70 backdrop-blur-2xl text-[#1D1D1F] border border-white/85 ring-1 ring-slate-200/50 select-none shadow-[0_8px_32px_rgba(15,23,42,0.05)]',
        !isMobile && 'lg:rounded-3xl overflow-hidden'
      )}
    >
      {/* Brand header — Clean Apple-inspired light sidebar */}
      <div className="h-14 px-3.5 flex items-center justify-between border-b border-slate-200/70 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {clientLogo ? (
            <img src={clientLogo} alt="Store logo" className="h-7 w-auto rounded-lg bg-white p-0.5 object-contain shrink-0 border border-slate-200" />
          ) : (
            <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center shrink-0 shadow-xs">
              SC
            </span>
          )}
          {(!collapsed || isMobile) && (
            <span className="text-[15px] font-semibold tracking-tight text-[#1D1D1F] truncate">
              SoleControl
            </span>
          )}
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-[#1D1D1F] hover:bg-slate-100"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleCollapse}
            className="p-1.5 rounded-lg text-slate-500 hover:text-[#1D1D1F] hover:bg-slate-100 hidden lg:flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Fixed-order collapsible navigation groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-2.5 divide-y divide-slate-100" aria-label="Main navigation">
        {visibleGroups.map((group, gIdx) => {
          const isAlwaysOpen = group.id === 'overview'
          const isOpen =
            isAlwaysOpen ||
            (activePortal.id !== 'superadmin' ? openGroups[group.id] !== false : Boolean(openGroups[group.id])) ||
            (collapsed && !isMobile)
          return (
            <div key={group.id} className={cn('space-y-0.5', gIdx > 0 && 'pt-2.5')}>
              {(!collapsed || isMobile) && !isAlwaysOpen && (
                <button
                  type="button"
                  onClick={() => setOpenGroups((cur) => ({ ...cur, [group.id]: !cur[group.id] }))}
                  className="w-full px-2.5 py-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73] hover:text-[#1D1D1F] rounded-lg"
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    className={cn(
                      'w-3.5 h-3.5 transition-transform',
                      isOpen ? 'rotate-0' : '-rotate-90'
                    )}
                  />
                </button>
              )}

              {isOpen && (
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const isPurchaseOrders = item.to.includes('tab=orders')
                    const isOverviewTab = item.to.includes('tab=overview')
                    const isActive = isPurchaseOrders
                      ? location.pathname === '/purchases' && location.search.includes('tab=orders')
                      : isOverviewTab
                      ? location.pathname === item.to.split('?')[0] && location.search.includes('tab=overview')
                      : item.to === '/purchases'
                      ? location.pathname.startsWith('/purchases') && !location.search.includes('tab=')
                      : item.to === '/sales'
                      ? location.pathname === '/sales' && !location.search.includes('tab=overview')
                      : item.to === '/inventory'
                      ? location.pathname === '/inventory' && !location.search.includes('tab=overview')
                      : location.pathname === item.to

                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        title={collapsed && !isMobile ? item.label : undefined}
                        className={cn(
                          'flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] transition-colors',
                          collapsed && !isMobile && 'justify-center px-2',
                          isActive
                            ? 'bg-indigo-50 text-indigo-700 font-semibold'
                            : 'text-[#6E6E73] font-medium hover:bg-slate-100/80 hover:text-[#1D1D1F]'
                        )}
                      >
                        <span className={cn('shrink-0', isActive ? 'text-indigo-600' : 'text-slate-400')}>
                          {item.icon}
                        </span>
                        {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                      </NavLink>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      {/* Footer user card */}
      <div className="p-3 border-t border-slate-200/70 bg-slate-50/70 shrink-0">
        {!collapsed || isMobile ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold flex items-center justify-center shrink-0">
                {(user?.name || 'A').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1D1D1F] truncate">{user?.name || 'Admin'}</div>
                <div className="text-[11px] text-[#6E6E73] truncate">{user?.roleName || 'Super Admin'}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="w-full flex justify-center p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  )

  return (
    <div className="relative min-h-screen flex bg-gradient-to-br from-[#EDF3F9] via-[#F4F5FB] to-[#EBF3F7] text-[#1D1D1F] pb-16 md:pb-0">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-40 left-1/4 w-[520px] h-[520px] rounded-full bg-indigo-200/25 blur-3xl" />
        <div className="absolute bottom-0 right-1/5 w-[440px] h-[440px] rounded-full bg-sky-200/25 blur-3xl" />
      </div>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'relative z-20 hidden lg:block shrink-0 sticky top-0 h-screen lg:p-3 transition-all duration-150',
          collapsed ? 'w-[92px]' : 'w-[268px]'
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile / Tablet Drawer Sidebar */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/50 flex"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false)
          }}
        >
          <aside className="w-[260px] h-full shadow-2xl">{renderSidebarContent(true)}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {!isOnline && (
          <div className="bg-red-600 text-white text-xs font-medium px-4 py-1.5 text-center flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5" />
            You&apos;re offline. Saving records is disabled until connection returns.
          </div>
        )}

        {/* Top Bar */}
        <header className="h-14 bg-white/70 backdrop-blur-2xl border border-white/85 ring-1 ring-slate-200/50 sticky top-0 lg:top-3 z-30 lg:mx-3 lg:mt-3 lg:rounded-2xl shadow-[0_6px_24px_rgba(15,23,42,0.04)] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#6E6E73] hover:bg-[#F1F5F9]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#6E6E73] hidden sm:inline">{routeMeta.group}</span>
              <span className="text-[#E5E7EB] hidden sm:inline">/</span>
              <span className="font-semibold text-[#1D1D1F] truncate">{routeMeta.title}</span>
              <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-[#EEF2FF] text-[#4F46E5]">
                {activePortal.shortLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setShowPalette(true)}
              className="h-9 px-3.5 rounded-full border border-[#E5E7EB] bg-[#F1F5F9]/70 hover:bg-[#EEF2FF]/50 text-[#6E6E73] text-xs flex items-center gap-2 transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-[#6E6E73]" />
              <span className="hidden md:inline">Search or jump…</span>
            </button>

            {activeStores.length > 1 ? (
              <div className="hidden sm:block w-48">
                <SearchableCombobox
                  options={activeStores.map((st) => ({ value: st.id, label: st.name }))}
                  value={currentStore.id}
                  onChange={setActiveStoreId}
                />
              </div>
            ) : (
              <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F1F5F9]/70 border border-[#E5E7EB] text-xs font-medium text-[#1D1D1F] max-w-[180px] truncate">
                <Store className="w-3.5 h-3.5 text-[#4338CA] shrink-0" />
                <span className="truncate">{currentStore.name}</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label="Notifications"
              className="relative p-2 rounded-full text-[#6E6E73] hover:bg-[#F1F5F9] hover:text-[#1D1D1F] transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#4338CA] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {hasPermission('sales.create') && (
              <button
                type="button"
                onClick={() => navigate('/sales/pos')}
                className="h-9 px-4 rounded-full bg-gradient-to-r from-[#4F46E5] to-[#4338CA] hover:opacity-95 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-opacity"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>New Sale</span>
              </button>
            )}

            {/* Header Account Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowUserMenu((v) => !v)}
                aria-label="Account menu"
                aria-expanded={showUserMenu}
                className="h-9 pl-1.5 pr-3 rounded-full border border-[#E5E7EB] bg-white hover:bg-[#F1F5F9]/60 flex items-center gap-2 text-xs font-medium text-[#1D1D1F] transition-colors"
              >
                <span className="w-6 h-6 rounded-full bg-gradient-to-br from-[#4F46E5] to-[#4338CA] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                  {(user?.name || 'A').slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden xl:inline max-w-[110px] truncate">{user?.name || 'Admin'}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#6E6E73] hidden sm:inline" />
              </button>
              {showUserMenu && (
                <>
                  <div className="fixed inset-0 z-40" onMouseDown={() => setShowUserMenu(false)} />
                  <div className="absolute right-0 mt-1.5 w-56 bg-white rounded-2xl border border-[#E5E7EB] shadow-dialog z-50 py-1.5">
                    <div className="px-3.5 py-2 border-b border-[#E5E7EB]">
                      <p className="text-xs font-semibold text-[#1D1D1F] truncate">{user?.name || 'Super Administrator'}</p>
                      <p className="text-[11px] text-[#6E6E73] truncate">{user?.email || ''}</p>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#4F46E5] text-[10px] font-semibold">
                        {user?.roleName || 'Super Admin'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setShowUserMenu(false); navigate('/profile') }}
                      className="w-full px-3.5 py-2 text-left text-xs text-[#1D1D1F] hover:bg-[#F1F5F9]/60 flex items-center gap-2"
                    >
                      <Users className="w-3.5 h-3.5 text-[#6E6E73]" />
                      Profile &amp; password
                    </button>
                    <button
                      type="button"
                      onClick={() => { setShowUserMenu(false); setShowShortcuts(true) }}
                      className="w-full px-3.5 py-2 text-left text-xs text-[#1D1D1F] hover:bg-[#F1F5F9]/60 flex items-center gap-2"
                    >
                      <Keyboard className="w-3.5 h-3.5 text-[#6E6E73]" />
                      Keyboard shortcuts
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full px-3.5 py-2 text-left text-xs text-red-600 hover:bg-red-50 flex items-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation (<768px) */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 h-14"
      >
        {[
          { label: 'Home', to: '/dashboard', icon: <Home className="w-4 h-4" /> },
          { label: 'POS', to: '/sales/pos', icon: <ShoppingBag className="w-4 h-4" /> },
          { label: 'Stock', to: '/inventory', icon: <Boxes className="w-4 h-4" /> },
          { label: 'Sales', to: '/sales', icon: <Receipt className="w-4 h-4" /> },
        ].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px]',
                isActive ? 'text-indigo-700' : 'text-slate-500'
              )
            }
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-500 min-h-[44px]"
        >
          <Menu className="w-4 h-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Command Palette */}
      {showPalette && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-start justify-center pt-20 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowPalette(false)
          }}
        >
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-dialog overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2.5">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                autoFocus
                type="text"
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Search SKUs, invoices, customers, purchases, or pages…"
                className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPalette(false)}
                className="text-xs text-slate-400 hover:text-slate-600 px-1.5 py-0.5 border border-slate-200 rounded"
              >
                Esc
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-2 space-y-1">
              {paletteQuery.trim().length >= 2 && (
                <div className="space-y-0.5 pb-2 border-b border-slate-100">
                  <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {searchingRecords ? 'Searching records…' : `Matching Records (${searchRecords.length})`}
                  </p>
                  {!searchingRecords && searchRecords.length === 0 && (
                    <p className="px-3 py-2 text-xs text-slate-500">No matching database records found.</p>
                  )}
                  {(searchRecords as any[]).map((rec) => (
                    <button
                      key={`${rec.type}-${rec.id}`}
                      type="button"
                      onClick={() => {
                        navigate(rec.to)
                        setShowPalette(false)
                        setPaletteQuery('')
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left hover:bg-indigo-50 flex items-center justify-between gap-2 text-sm text-slate-700 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{rec.title}</p>
                        <p className="text-[11px] text-slate-500 truncate">{rec.subtitle}</p>
                      </div>
                      <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 shrink-0">
                        {rec.type}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {filteredPalette.length === 0 && (!paletteQuery.trim() || (searchRecords as any[]).length === 0) ? (
                <div className="py-8 text-center text-xs text-slate-500">No matching results</div>
              ) : (
                filteredPalette.map((item) => (
                  <button
                    key={`${item.group}-${item.to}-${item.label}`}
                    type="button"
                    onClick={() => {
                      navigate(item.to)
                      setShowPalette(false)
                      setPaletteQuery('')
                    }}
                    className="w-full px-3 py-2 rounded-lg text-left hover:bg-indigo-50 hover:text-teal-900 flex items-center justify-between gap-2 text-sm text-slate-700 transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="text-slate-400">{item.icon}</span>
                      <span className="font-medium">{item.label}</span>
                    </span>
                    <span className="text-xs text-slate-400">{item.group}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Help Dialog */}
      {showShortcuts && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowShortcuts(false)
          }}
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-dialog overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Keyboard Shortcuts</h3>
              <button type="button" onClick={() => setShowShortcuts(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-sm">
              {[
                ['Ctrl / Cmd + K', 'Open Command Palette'],
                ['?', 'Show this help dialog'],
                ['F2 (in POS)', 'Focus barcode / article search'],
                ['F4 (in POS)', 'Open Payment dialog'],
                ['F8 (in POS)', 'Hold current bill'],
                ['Esc', 'Close active drawer or dialog'],
              ].map(([k, desc]) => (
                <div key={k} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-b-0">
                  <span className="text-slate-600">{desc}</span>
                  <kbd className="px-2 py-0.5 text-xs font-mono bg-slate-100 border border-slate-200 rounded text-slate-800">{k}</kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
