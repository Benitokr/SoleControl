import { Routes, Route, Navigate, Link } from 'react-router-dom'
import { Component, ErrorInfo, ReactNode, Suspense, lazy } from 'react'
import { useAuthStore } from './store/authStore'
import { getPortalHome } from './lib/portals'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { AppShell } from './components/AppShell'
import { Skeleton } from './components/ui'

const SalesPortalHomePage = lazy(() => import('./pages/portals/SalesPortalHomePage').then((m) => ({ default: m.SalesPortalHomePage })))
const InventoryPortalDashboardPage = lazy(() => import('./pages/portals/InventoryPortalDashboardPage').then((m) => ({ default: m.InventoryPortalDashboardPage })))
const AccountsPortalDashboardPage = lazy(() => import('./pages/portals/AccountsPortalDashboardPage').then((m) => ({ default: m.AccountsPortalDashboardPage })))
const ManagementPortalDashboardPage = lazy(() => import('./pages/portals/ManagementPortalDashboardPage').then((m) => ({ default: m.ManagementPortalDashboardPage })))
const ChequesPage = lazy(() => import('./pages/ChequesPage').then((m) => ({ default: m.ChequesPage })))
const FollowUpsPage = lazy(() => import('./pages/FollowUpsPage').then((m) => ({ default: m.FollowUpsPage })))
const PurchaseClassificationPage = lazy(() => import('./pages/PurchaseClassificationPage').then((m) => ({ default: m.PurchaseClassificationPage })))
const PaymentAllocationPage = lazy(() => import('./pages/PaymentAllocationPage').then((m) => ({ default: m.PaymentAllocationPage })))
const SalesScanPage = lazy(() => import('./pages/SalesScanPage').then((m) => ({ default: m.SalesScanPage })))
const ApprovalsPage = lazy(() => import('./pages/ApprovalsPage').then((m) => ({ default: m.ApprovalsPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const ReferralsPage = lazy(() => import('./pages/ReferralsPage').then((m) => ({ default: m.ReferralsPage })))
const Gstr1Page = lazy(() => import('./pages/Gstr1Page').then((m) => ({ default: m.Gstr1Page })))
const Gstr2Page = lazy(() => import('./pages/Gstr2Page').then((m) => ({ default: m.Gstr2Page })))
const Gstr3bPage = lazy(() => import('./pages/Gstr3bPage').then((m) => ({ default: m.Gstr3bPage })))
const EInvoicePage = lazy(() => import('./pages/EInvoicePage').then((m) => ({ default: m.EInvoicePage })))

// Route-level code splitting for fast initial load
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })))
const RolesPage = lazy(() => import('./pages/RolesPage').then((m) => ({ default: m.RolesPage })))
const CompanyConfigPage = lazy(() => import('./pages/CompanyConfigPage').then((m) => ({ default: m.CompanyConfigPage })))
const MastersPage = lazy(() => import('./pages/MastersPage').then((m) => ({ default: m.MastersPage })))
const ArticleNewPage = lazy(() => import('./pages/ArticleNewPage').then((m) => ({ default: m.ArticleNewPage })))
const LocationsPage = lazy(() => import('./pages/LocationsPage').then((m) => ({ default: m.LocationsPage })))
const VendorsPage = lazy(() => import('./pages/VendorsPage').then((m) => ({ default: m.VendorsPage })))
const PurchasesPage = lazy(() => import('./pages/PurchasesPage').then((m) => ({ default: m.PurchasesPage })))
const PurchaseNewPage = lazy(() => import('./pages/PurchaseNewPage').then((m) => ({ default: m.PurchaseNewPage })))
const InventoryPage = lazy(() => import('./pages/InventoryPage').then((m) => ({ default: m.InventoryPage })))
const SalesPage = lazy(() => import('./pages/SalesPage').then((m) => ({ default: m.SalesPage })))
const PosBillingPage = lazy(() => import('./pages/PosBillingPage').then((m) => ({ default: m.PosBillingPage })))
const CustomersPage = lazy(() => import('./pages/CustomersPage').then((m) => ({ default: m.CustomersPage })))
const OffersPage = lazy(() => import('./pages/OffersPage').then((m) => ({ default: m.OffersPage })))
const BarcodesPage = lazy(() => import('./pages/BarcodesPage').then((m) => ({ default: m.BarcodesPage })))
const AccountingPage = lazy(() => import('./pages/AccountingPage').then((m) => ({ default: m.AccountingPage })))
const CapitalPage = lazy(() => import('./pages/CapitalPage').then((m) => ({ default: m.CapitalPage })))
const BankGSTPage = lazy(() => import('./pages/BankGSTPage').then((m) => ({ default: m.BankGSTPage })))
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })))
const AuditPage = lazy(() => import('./pages/AuditPage').then((m) => ({ default: m.AuditPage })))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })))
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage').then((m) => ({ default: m.IntegrationsPage })))
const TransfersPage = lazy(() => import('./pages/TransfersPage').then((m) => ({ default: m.TransfersPage })))
const DisplayStockPage = lazy(() => import('./pages/DisplayStockPage').then((m) => ({ default: m.DisplayStockPage })))
const AgeingPage = lazy(() => import('./pages/AgeingPage').then((m) => ({ default: m.AgeingPage })))
const DamagedGoodsPage = lazy(() => import('./pages/DamagedGoodsPage').then((m) => ({ default: m.DamagedGoodsPage })))
const DatabasePage = lazy(() => import('./pages/DatabasePage').then((m) => ({ default: m.DatabasePage })))
const InsightsPage = lazy(() => import('./pages/InsightsPage').then((m) => ({ default: m.InsightsPage })))
const SystemHealthPage = lazy(() => import('./pages/SystemHealthPage').then((m) => ({ default: m.SystemHealthPage })))

function PageFallback() {
  return (
    <div className="space-y-4 py-4">
      <Skeleton className="h-8 w-56" />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  )
}

function NotFoundPage() {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-10 text-center max-w-md mx-auto my-12 space-y-3">
      <p className="text-xs font-mono font-semibold text-indigo-700">404</p>
      <h1 className="text-xl font-semibold text-slate-900">Page not found</h1>
      <p className="text-sm text-slate-500">
        The screen you requested does not exist or may have moved.
      </p>
      <div className="pt-2">
        <Link
          to="/dashboard"
          className="inline-flex items-center px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
        >
          Back to Dashboard
        </Link>
      </div>
    </div>
  )
}

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F7F8FA] text-slate-900">
          <div className="max-w-md w-full p-8 rounded-xl bg-white shadow-lg border border-slate-200 text-center space-y-4">
            <p className="text-xs font-mono font-semibold text-red-600">500</p>
            <h2 className="text-lg font-semibold">Something went wrong</h2>
            <p className="text-sm text-slate-500">
              {this.state.error?.message || 'An unexpected error occurred while rendering this page.'}
            </p>
            <div className="pt-2 flex gap-3 justify-center">
              <button
                onClick={() => { this.setState({ hasError: false, error: null }); window.location.href = '/dashboard' }}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Go to Dashboard
              </button>
              <button
                onClick={() => { this.setState({ hasError: false, error: null }); window.location.reload() }}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 hover:bg-slate-50"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const accessToken = useAuthStore((s) => s.accessToken)
  if (!user || !accessToken) return <Navigate to="/login" replace />
  return <>{children}</>
}

function RequireRole({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  if (!user || !roles.includes(String(user.roleCode || '').toUpperCase())) {
    return <AccessDeniedPage />
  }
  return <>{children}</>
}

function RoleHomeRedirect() {
  const user = useAuthStore((s) => s.user)
  return <Navigate to={getPortalHome(user?.roleCode)} replace />
}

function AccessDeniedPage() {
  const user = useAuthStore((s) => s.user)
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-10 text-center max-w-md mx-auto my-12 space-y-3">
      <p className="text-xs font-mono font-semibold text-red-600">403 · ACCESS RESTRICTED</p>
      <h1 className="text-xl font-semibold text-slate-900">Permission Required</h1>
      <p className="text-sm text-slate-500">
        Your current role ({user?.roleName || 'User'}) does not have access to this module.
      </p>
      <div className="pt-2">
        <Link
          to={getPortalHome(user?.roleCode)}
          className="inline-flex items-center px-4 py-2 rounded-lg bg-[#4F46E5] text-white text-sm font-medium hover:bg-[#4338CA]"
        >
          Return to Portal Home
        </Link>
      </div>
    </div>
  )
}

function RequirePermission({ permission, children }: { permission: string; children: React.ReactNode }) {
  const hasPermission = useAuthStore((s) => s.hasPermission)
  if (!hasPermission(permission)) return <AccessDeniedPage />
  return <>{children}</>
}

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login/super-admin" element={<LoginPage portal="superadmin" />} />
        <Route path="/login/administrator" element={<Navigate to="/login" replace />} />
        <Route path="/login/management" element={<LoginPage portal="management" />} />
        <Route path="/login/sales" element={<LoginPage portal="sales" />} />
        <Route path="/login/inventory" element={<LoginPage portal="inventory" />} />
        <Route path="/login/accounts" element={<LoginPage portal="accounts" />} />
        <Route path="/retail/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage mode="sales" />} />
        <Route path="/register/super-admin" element={<RegisterPage mode="admin" />} />
        <Route
          path="/sales/pos"
          element={
            <RequireAuth>
              <RequirePermission permission="sales.create">
                <div className="min-h-screen bg-gradient-to-br from-[#EDF3F9] via-[#F4F5FB] to-[#EBF3F7] p-3 sm:p-5">
                  <Suspense fallback={<PageFallback />}>
                    <PosBillingPage />
                  </Suspense>
                </div>
              </RequirePermission>
            </RequireAuth>
          }
        />
        <Route path="/" element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route index element={<RoleHomeRedirect />} />
          <Route path="dashboard" element={<RequireRole roles={['SUPER_ADMIN']}><Suspense fallback={<PageFallback />}><DashboardPage /></Suspense></RequireRole>} />
          <Route path="sales/home" element={<RequireRole roles={['SALES_EXECUTIVE', 'SUPER_ADMIN']}><RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><SalesPortalHomePage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="inventory/dashboard" element={<RequireRole roles={['INVENTORY_USER', 'SUPER_ADMIN']}><RequirePermission permission="inventory.view"><Suspense fallback={<PageFallback />}><InventoryPortalDashboardPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="accounts/dashboard" element={<RequireRole roles={['ACCOUNTS_USER', 'SUPER_ADMIN']}><RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><AccountsPortalDashboardPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="management" element={<RequireRole roles={['MANAGEMENT', 'ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="dashboard.view"><Suspense fallback={<PageFallback />}><ManagementPortalDashboardPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/dashboard" element={<RoleHomeRedirect />} />
          <Route path="users" element={<RequirePermission permission="users.view"><Suspense fallback={<PageFallback />}><UsersPage /></Suspense></RequirePermission>} />
          <Route path="roles" element={<RequirePermission permission="roles.view"><Suspense fallback={<PageFallback />}><RolesPage /></Suspense></RequirePermission>} />
          <Route path="company" element={<RequirePermission permission="company.view"><Suspense fallback={<PageFallback />}><CompanyConfigPage /></Suspense></RequirePermission>} />
          <Route path="masters" element={<RequirePermission permission="masters.view"><Suspense fallback={<PageFallback />}><MastersPage /></Suspense></RequirePermission>} />
          <Route path="masters/articles/new" element={<RequirePermission permission="masters.create"><Suspense fallback={<PageFallback />}><ArticleNewPage /></Suspense></RequirePermission>} />
          <Route path="locations" element={<RequirePermission permission="locations.view"><Suspense fallback={<PageFallback />}><LocationsPage /></Suspense></RequirePermission>} />
          <Route path="vendors" element={<RequirePermission permission="vendors.view"><Suspense fallback={<PageFallback />}><VendorsPage /></Suspense></RequirePermission>} />
          <Route path="purchases" element={<RequirePermission permission="purchases.view"><Suspense fallback={<PageFallback />}><PurchasesPage /></Suspense></RequirePermission>} />
          <Route path="purchases/new" element={<RequirePermission permission="purchases.create"><Suspense fallback={<PageFallback />}><PurchaseNewPage /></Suspense></RequirePermission>} />
          <Route path="inventory" element={<RequirePermission permission="inventory.view"><Suspense fallback={<PageFallback />}><InventoryPage /></Suspense></RequirePermission>} />
          <Route path="display" element={<RequirePermission permission="display_stock.view"><Suspense fallback={<PageFallback />}><DisplayStockPage /></Suspense></RequirePermission>} />
          <Route path="transfers" element={<RequirePermission permission="stock_transfers.view"><Suspense fallback={<PageFallback />}><TransfersPage /></Suspense></RequirePermission>} />
          <Route path="ageing" element={<RequirePermission permission="ageing.view"><Suspense fallback={<PageFallback />}><AgeingPage /></Suspense></RequirePermission>} />
          <Route path="damage" element={<RequirePermission permission="damaged_goods.view"><Suspense fallback={<PageFallback />}><DamagedGoodsPage /></Suspense></RequirePermission>} />
          <Route path="sales" element={<RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><SalesPage /></Suspense></RequirePermission>} />
          <Route path="sales/scan" element={<RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><SalesScanPage /></Suspense></RequirePermission>} />
          <Route path="scan" element={<RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><SalesScanPage /></Suspense></RequirePermission>} />
          <Route path="sales/approvals" element={<RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><ApprovalsPage /></Suspense></RequirePermission>} />
          <Route path="approvals" element={<RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><ApprovalsPage /></Suspense></RequirePermission>} />
          <Route path="sales/follow-ups" element={<RequirePermission permission="customers.view"><Suspense fallback={<PageFallback />}><FollowUpsPage /></Suspense></RequirePermission>} />
          <Route path="follow-ups" element={<RequirePermission permission="customers.view"><Suspense fallback={<PageFallback />}><FollowUpsPage /></Suspense></RequirePermission>} />
          <Route path="customers" element={<RequirePermission permission="customers.view"><Suspense fallback={<PageFallback />}><CustomersPage /></Suspense></RequirePermission>} />
          <Route path="offers" element={<RequirePermission permission="offers.view"><Suspense fallback={<PageFallback />}><OffersPage /></Suspense></RequirePermission>} />
          <Route path="barcodes" element={<RequirePermission permission="barcodes.view"><Suspense fallback={<PageFallback />}><BarcodesPage /></Suspense></RequirePermission>} />
          <Route path="accounting" element={<RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><AccountingPage /></Suspense></RequirePermission>} />
          <Route path="cheques" element={<RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><ChequesPage /></Suspense></RequirePermission>} />
          <Route path="accounts/cheques" element={<RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><ChequesPage /></Suspense></RequirePermission>} />
          <Route path="accounts/classification" element={<RequirePermission permission="purchases.view"><Suspense fallback={<PageFallback />}><PurchaseClassificationPage /></Suspense></RequirePermission>} />
          <Route path="purchases/classification" element={<RequirePermission permission="purchases.view"><Suspense fallback={<PageFallback />}><PurchaseClassificationPage /></Suspense></RequirePermission>} />
          <Route path="accounts/payments/allocate" element={<RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><PaymentAllocationPage /></Suspense></RequirePermission>} />
          <Route path="accounting/allocate" element={<RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><PaymentAllocationPage /></Suspense></RequirePermission>} />
          <Route path="accounts/ledgers" element={<RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><AccountingPage /></Suspense></RequirePermission>} />
          <Route path="accounts/expenses" element={<RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><AccountingPage /></Suspense></RequirePermission>} />
          <Route path="accounts/bank" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><BankGSTPage /></Suspense></RequirePermission>} />
          <Route path="accounts/gst" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><BankGSTPage /></Suspense></RequirePermission>} />
          <Route path="accounts/gst/gstr-1" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><Gstr1Page /></Suspense></RequirePermission>} />
          <Route path="gst/gstr-1" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><Gstr1Page /></Suspense></RequirePermission>} />
          <Route path="accounts/gst/gstr-2" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><Gstr2Page /></Suspense></RequirePermission>} />
          <Route path="gst/gstr-2" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><Gstr2Page /></Suspense></RequirePermission>} />
          <Route path="accounts/gst/gstr-3b" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><Gstr3bPage /></Suspense></RequirePermission>} />
          <Route path="gst/gstr-3b" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><Gstr3bPage /></Suspense></RequirePermission>} />
          <Route path="accounts/gst/e-invoice" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><EInvoicePage /></Suspense></RequirePermission>} />
          <Route path="gst/e-invoice" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><EInvoicePage /></Suspense></RequirePermission>} />
          <Route path="referrals" element={<RequirePermission permission="customers.view"><Suspense fallback={<PageFallback />}><ReferralsPage /></Suspense></RequirePermission>} />
          <Route path="customers/referrals" element={<RequirePermission permission="customers.view"><Suspense fallback={<PageFallback />}><ReferralsPage /></Suspense></RequirePermission>} />
          <Route path="accounts/capital" element={<RequirePermission permission="capital.view"><Suspense fallback={<PageFallback />}><CapitalPage /></Suspense></RequirePermission>} />
          <Route path="accounts/reports" element={<RequirePermission permission="reports.view"><Suspense fallback={<PageFallback />}><ReportsPage /></Suspense></RequirePermission>} />
          <Route path="inventory/stock" element={<RequirePermission permission="inventory.view"><Suspense fallback={<PageFallback />}><InventoryPage /></Suspense></RequirePermission>} />
          <Route path="inventory/racks" element={<RequirePermission permission="locations.view"><Suspense fallback={<PageFallback />}><LocationsPage /></Suspense></RequirePermission>} />
          <Route path="inventory/barcodes" element={<RequirePermission permission="barcodes.view"><Suspense fallback={<PageFallback />}><BarcodesPage /></Suspense></RequirePermission>} />
          <Route path="inventory/display" element={<RequirePermission permission="display_stock.view"><Suspense fallback={<PageFallback />}><DisplayStockPage /></Suspense></RequirePermission>} />
          <Route path="inventory/transfers" element={<RequirePermission permission="stock_transfers.view"><Suspense fallback={<PageFallback />}><TransfersPage /></Suspense></RequirePermission>} />
          <Route path="inventory/ageing" element={<RequirePermission permission="ageing.view"><Suspense fallback={<PageFallback />}><AgeingPage /></Suspense></RequirePermission>} />
          <Route path="inventory/damaged" element={<RequirePermission permission="damaged_goods.view"><Suspense fallback={<PageFallback />}><DamagedGoodsPage /></Suspense></RequirePermission>} />
          <Route path="capital" element={<RequirePermission permission="capital.view"><Suspense fallback={<PageFallback />}><CapitalPage /></Suspense></RequirePermission>} />
          <Route path="bank-gst" element={<RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><BankGSTPage /></Suspense></RequirePermission>} />
          <Route path="reports" element={<RequirePermission permission="reports.view"><Suspense fallback={<PageFallback />}><ReportsPage /></Suspense></RequirePermission>} />
          <Route path="notifications" element={<RequirePermission permission="audit.view"><Suspense fallback={<PageFallback />}><NotificationsPage /></Suspense></RequirePermission>} />
          <Route path="audit" element={<RequirePermission permission="audit.view"><Suspense fallback={<PageFallback />}><AuditPage /></Suspense></RequirePermission>} />
          <Route path="integrations" element={<RequirePermission permission="integrations.view"><Suspense fallback={<PageFallback />}><IntegrationsPage /></Suspense></RequirePermission>} />
          <Route path="database" element={<RequirePermission permission="audit.view"><Suspense fallback={<PageFallback />}><DatabasePage /></Suspense></RequirePermission>} />
          <Route path="insights" element={<RequirePermission permission="reports.view"><Suspense fallback={<PageFallback />}><InsightsPage /></Suspense></RequirePermission>} />
          <Route path="system-health" element={<RequirePermission permission="audit.view"><Suspense fallback={<PageFallback />}><SystemHealthPage /></Suspense></RequirePermission>} />
          {/* Self-service profile & password */}
          <Route path="profile" element={<Suspense fallback={<PageFallback />}><ProfilePage /></Suspense>} />
          <Route path="me" element={<Suspense fallback={<PageFallback />}><ProfilePage /></Suspense>} />
          <Route path="change-password" element={<Suspense fallback={<PageFallback />}><ProfilePage /></Suspense>} />
          <Route path="account/profile" element={<Suspense fallback={<PageFallback />}><ProfilePage /></Suspense>} />
          <Route path="account/change-password" element={<Suspense fallback={<PageFallback />}><ProfilePage /></Suspense>} />
          <Route path="settings/change-password" element={<Suspense fallback={<PageFallback />}><ProfilePage /></Suspense>} />
          {/* Reference portal route aliases */}
          <Route path="sales/history" element={<RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><SalesPage /></Suspense></RequirePermission>} />
          <Route path="bills" element={<RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><SalesPage /></Suspense></RequirePermission>} />
          <Route path="bills/new" element={<RequirePermission permission="sales.create"><Suspense fallback={<PageFallback />}><PosBillingPage /></Suspense></RequirePermission>} />
          <Route path="payment-reminders" element={<RequirePermission permission="customers.view"><Suspense fallback={<PageFallback />}><FollowUpsPage /></Suspense></RequirePermission>} />
          <Route path="inventory/products" element={<RequirePermission permission="masters.view"><Suspense fallback={<PageFallback />}><MastersPage /></Suspense></RequirePermission>} />
          <Route path="inventory/products/new" element={<RequirePermission permission="masters.create"><Suspense fallback={<PageFallback />}><ArticleNewPage /></Suspense></RequirePermission>} />
          <Route path="inventory/reports" element={<RequirePermission permission="reports.view"><Suspense fallback={<PageFallback />}><ReportsPage /></Suspense></RequirePermission>} />
          <Route path="accounts/purchases" element={<RequirePermission permission="purchases.view"><Suspense fallback={<PageFallback />}><PurchasesPage /></Suspense></RequirePermission>} />
          <Route path="accounts/purchases/new" element={<RequirePermission permission="purchases.create"><Suspense fallback={<PageFallback />}><PurchaseNewPage /></Suspense></RequirePermission>} />
          <Route path="accounts/vendors" element={<RequirePermission permission="vendors.view"><Suspense fallback={<PageFallback />}><VendorsPage /></Suspense></RequirePermission>} />
          <Route path="accounts/profit-loss" element={<RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><AccountingPage /></Suspense></RequirePermission>} />
          <Route path="accounts/withdrawals" element={<RequirePermission permission="capital.view"><Suspense fallback={<PageFallback />}><CapitalPage /></Suspense></RequirePermission>} />
          <Route path="management/sales" element={<RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><SalesPage /></Suspense></RequirePermission>} />
          <Route path="management/inventory" element={<RequirePermission permission="inventory.view"><Suspense fallback={<PageFallback />}><InventoryPage /></Suspense></RequirePermission>} />
          <Route path="management/financial" element={<RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><AccountingPage /></Suspense></RequirePermission>} />
          <Route path="management/locations" element={<RequirePermission permission="locations.view"><Suspense fallback={<PageFallback />}><LocationsPage /></Suspense></RequirePermission>} />
          <Route path="management/alerts" element={<RequirePermission permission="audit.view"><Suspense fallback={<PageFallback />}><NotificationsPage /></Suspense></RequirePermission>} />
          <Route path="management/reports/runs" element={<RequirePermission permission="reports.view"><Suspense fallback={<PageFallback />}><ReportsPage /></Suspense></RequirePermission>} />
          <Route path="management/settings" element={<RequirePermission permission="company.view"><Suspense fallback={<PageFallback />}><CompanyConfigPage /></Suspense></RequirePermission>} />
          <Route path="admin/users" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="users.view"><Suspense fallback={<PageFallback />}><UsersPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/roles" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="roles.view"><Suspense fallback={<PageFallback />}><RolesPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/configuration/company" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="company.view"><Suspense fallback={<PageFallback />}><CompanyConfigPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/audit" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="audit.view"><Suspense fallback={<PageFallback />}><AuditPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/notifications" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="audit.view"><Suspense fallback={<PageFallback />}><NotificationsPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/integrations" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="integrations.view"><Suspense fallback={<PageFallback />}><IntegrationsPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/masters" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="masters.view"><Suspense fallback={<PageFallback />}><MastersPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/purchases" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="purchases.view"><Suspense fallback={<PageFallback />}><PurchasesPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/inventory" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="inventory.view"><Suspense fallback={<PageFallback />}><InventoryPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/barcodes" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="barcodes.view"><Suspense fallback={<PageFallback />}><BarcodesPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/racks" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="locations.view"><Suspense fallback={<PageFallback />}><LocationsPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/display" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="display_stock.view"><Suspense fallback={<PageFallback />}><DisplayStockPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/transfers" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="stock_transfers.view"><Suspense fallback={<PageFallback />}><TransfersPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/ageing" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="ageing.view"><Suspense fallback={<PageFallback />}><AgeingPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/damaged" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="damaged_goods.view"><Suspense fallback={<PageFallback />}><DamagedGoodsPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/sales" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="sales.view"><Suspense fallback={<PageFallback />}><SalesPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/vendors" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="vendors.view"><Suspense fallback={<PageFallback />}><VendorsPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/customers" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="customers.view"><Suspense fallback={<PageFallback />}><CustomersPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/offers" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="offers.view"><Suspense fallback={<PageFallback />}><OffersPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/accounts" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="accounting.view"><Suspense fallback={<PageFallback />}><AccountingPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/capital" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="capital.view"><Suspense fallback={<PageFallback />}><CapitalPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/bank-gst" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="bank_gst.view"><Suspense fallback={<PageFallback />}><BankGSTPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="admin/reports" element={<RequireRole roles={['ADMINISTRATOR', 'SUPER_ADMIN']}><RequirePermission permission="reports.view"><Suspense fallback={<PageFallback />}><ReportsPage /></Suspense></RequirePermission></RequireRole>} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </ErrorBoundary>
  )
}
