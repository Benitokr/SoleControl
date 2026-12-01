export type PortalId = 'superadmin' | 'admin' | 'management' | 'accounts' | 'inventory' | 'sales'

export interface PortalNavItem {
  to: string
  label: string
  iconKey: string
  permission?: string
}

export interface PortalNavGroup {
  label: string
  items: PortalNavItem[]
}

export interface PortalConfig {
  id: PortalId
  name: string
  shortLabel: string
  homePath: string
  subtitle: string
  groups: PortalNavGroup[]
}

export function getPortalHome(roleCode?: string): string {
  switch (String(roleCode || '').toUpperCase()) {
    case 'SALES_EXECUTIVE':
      return '/sales/home'
    case 'INVENTORY_USER':
      return '/inventory/dashboard'
    case 'ACCOUNTS_USER':
      return '/accounts/dashboard'
    case 'MANAGEMENT':
      return '/management'
    case 'ADMINISTRATOR':
      return '/admin/dashboard'
    case 'SUPER_ADMIN':
    default:
      return '/dashboard'
  }
}

export function getPortalIdFromRole(roleCode?: string): PortalId {
  switch (String(roleCode || '').toUpperCase()) {
    case 'SALES_EXECUTIVE':
      return 'sales'
    case 'INVENTORY_USER':
      return 'inventory'
    case 'ACCOUNTS_USER':
      return 'accounts'
    case 'MANAGEMENT':
      return 'management'
    case 'ADMINISTRATOR':
      return 'admin'
    default:
      return 'superadmin'
  }
}

export const PORTAL_CONFIGS: Record<PortalId, PortalConfig> = {
  sales: {
    id: 'sales',
    name: 'Sales Executive Portal',
    shortLabel: 'Retail Portal',
    homePath: '/sales/home',
    subtitle: 'POS billing, customer lookup, size exchanges, and daily counter close.',
    groups: [
      {
        label: 'Counter',
        items: [
          { to: '/sales/home', label: 'Retail Home', iconKey: 'dashboard', permission: 'sales.view' },
          { to: '/sales/pos', label: 'POS Billing', iconKey: 'pos', permission: 'sales.create' },
          { to: '/sales/scan', label: 'Mobile Barcode Scan', iconKey: 'barcodes', permission: 'sales.view' },
          { to: '/sales', label: 'Sales & Exchanges', iconKey: 'sales', permission: 'sales.view' },
          { to: '/sales/approvals', label: 'Override Approvals', iconKey: 'roles', permission: 'sales.view' },
        ],
      },
      {
        label: 'Store & Customers',
        items: [
          { to: '/inventory', label: 'Stock Lookup', iconKey: 'inventory', permission: 'inventory.view' },
          { to: '/customers', label: 'Customers & Credit', iconKey: 'customers', permission: 'customers.view' },
          { to: '/sales/follow-ups', label: 'Follow-ups & Reminders', iconKey: 'followups', permission: 'customers.view' },
          { to: '/referrals', label: 'Customer Referrals', iconKey: 'offers', permission: 'customers.view' },
          { to: '/offers', label: 'Offers & Discounts', iconKey: 'offers', permission: 'offers.view' },
        ],
      },
    ],
  },
  inventory: {
    id: 'inventory',
    name: 'Inventory Portal',
    shortLabel: 'Inventory Portal',
    homePath: '/inventory/dashboard',
    subtitle: 'Warehouse stock, inward receiving, racks, barcodes, transfers, and damage control.',
    groups: [
      {
        label: 'Overview',
        items: [
          { to: '/inventory/dashboard', label: 'Inventory Dashboard', iconKey: 'dashboard', permission: 'inventory.view' },
          { to: '/inventory', label: 'Stock & Audits', iconKey: 'inventory', permission: 'inventory.view' },
        ],
      },
      {
        label: 'Purchasing & Masters',
        items: [
          { to: '/purchases', label: 'Purchases & Inward', iconKey: 'purchases', permission: 'purchases.view' },
          { to: '/masters', label: 'Footwear Masters', iconKey: 'masters', permission: 'masters.view' },
        ],
      },
      {
        label: 'Warehouse Operations',
        items: [
          { to: '/locations', label: 'Racks & Store Map', iconKey: 'locations', permission: 'locations.view' },
          { to: '/barcodes', label: 'Barcode Labels', iconKey: 'barcodes', permission: 'barcodes.view' },
          { to: '/display', label: 'Display Stock', iconKey: 'display', permission: 'display_stock.view' },
          { to: '/transfers', label: 'Stock Transfers', iconKey: 'transfers', permission: 'stock_transfers.view' },
          { to: '/ageing', label: 'Ageing & Clearance', iconKey: 'ageing', permission: 'ageing.view' },
          { to: '/damage', label: 'Damaged Goods', iconKey: 'damage', permission: 'damaged_goods.view' },
          { to: '/inventory/reports', label: 'Inventory Reports', iconKey: 'reports', permission: 'reports.view' },
        ],
      },
    ],
  },
  accounts: {
    id: 'accounts',
    name: 'Accounts Portal',
    shortLabel: 'Accounts Portal',
    homePath: '/accounts/dashboard',
    subtitle: 'General ledger, expenses, vendor payables, bank reconciliation, GST, and capital.',
    groups: [
      {
        label: 'Overview',
        items: [
          { to: '/accounts/dashboard', label: 'Accounts Dashboard', iconKey: 'dashboard', permission: 'accounting.view' },
        ],
      },
      {
        label: 'Accounting Operations',
        items: [
          { to: '/accounting', label: 'Ledgers, Expenses & P&L', iconKey: 'accounting', permission: 'accounting.view' },
          { to: '/accounts/cheques', label: 'Cheques & Clearing', iconKey: 'cheques', permission: 'accounting.view' },
          { to: '/accounts/payments/allocate', label: 'Payment Allocation', iconKey: 'accounting', permission: 'accounting.view' },
          { to: '/accounts/classification', label: 'Purchase Class A/B', iconKey: 'purchases', permission: 'purchases.view' },
          { to: '/vendors', label: 'Vendor Payables', iconKey: 'vendors', permission: 'vendors.view' },
          { to: '/bank-gst', label: 'Bank & GST', iconKey: 'bank', permission: 'bank_gst.view' },
          { to: '/accounts/gst/gstr-1', label: 'GSTR-1 (Outward)', iconKey: 'reports', permission: 'bank_gst.view' },
          { to: '/accounts/gst/gstr-2', label: 'GSTR-2 (ITC)', iconKey: 'reports', permission: 'bank_gst.view' },
          { to: '/accounts/gst/gstr-3b', label: 'GSTR-3B Summary', iconKey: 'reports', permission: 'bank_gst.view' },
          { to: '/accounts/gst/e-invoice', label: 'e-Invoice Prep', iconKey: 'bank', permission: 'bank_gst.view' },
          { to: '/capital', label: 'Capital & Withdrawals', iconKey: 'capital', permission: 'capital.view' },
        ],
      },
      {
        label: 'Receivables & Reports',
        items: [
          { to: '/customers', label: 'Customer Receivables', iconKey: 'customers', permission: 'customers.view' },
          { to: '/reports', label: 'Financial Reports', iconKey: 'reports', permission: 'reports.view' },
        ],
      },
    ],
  },
  management: {
    id: 'management',
    name: 'Management Portal',
    shortLabel: 'Management Portal',
    homePath: '/management',
    subtitle: 'Executive KPIs, store margin analytics, ageing intelligence, and audit oversight.',
    groups: [
      {
        label: 'Executive',
        items: [
          { to: '/management', label: 'Executive Overview', iconKey: 'dashboard', permission: 'dashboard.view' },
          { to: '/insights', label: 'Smart Insights', iconKey: 'insights', permission: 'dashboard.view' },
        ],
      },
      {
        label: 'Operations Review',
        items: [
          { to: '/sales', label: 'Sales Performance', iconKey: 'sales', permission: 'sales.view' },
          { to: '/approvals', label: 'Override Approvals', iconKey: 'roles', permission: 'sales.view' },
          { to: '/ageing', label: 'Ageing & Clearance', iconKey: 'ageing', permission: 'ageing.view' },
          { to: '/accounting', label: 'Financial Statements', iconKey: 'accounting', permission: 'accounting.view' },
          { to: '/reports', label: 'Reports & Exports', iconKey: 'reports', permission: 'reports.view' },
        ],
      },
      {
        label: 'Governance',
        items: [
          { to: '/notifications', label: 'Alerts & Notices', iconKey: 'notifications', permission: 'audit.view' },
          { to: '/audit', label: 'Audit Logs', iconKey: 'audit', permission: 'audit.view' },
        ],
      },
    ],
  },
  admin: {
    id: 'admin',
    name: 'Administrator Portal',
    shortLabel: 'Admin Portal',
    homePath: '/admin/dashboard',
    subtitle: 'Store configuration, staff accounts, roles, master catalogue, and daily operations.',
    groups: [
      {
        label: 'Overview',
        items: [
          { to: '/admin/dashboard', label: 'Admin Dashboard', iconKey: 'dashboard', permission: 'dashboard.view' },
        ],
      },
      {
        label: 'Setup & Access',
        items: [
          { to: '/company', label: 'Company & Stores', iconKey: 'company', permission: 'company.view' },
          { to: '/users', label: 'Users', iconKey: 'users', permission: 'users.view' },
          { to: '/roles', label: 'Roles & Permissions', iconKey: 'roles', permission: 'roles.view' },
          { to: '/masters', label: 'Master Data', iconKey: 'masters', permission: 'masters.view' },
        ],
      },
      {
        label: 'Operations',
        items: [
          { to: '/purchases', label: 'Purchases', iconKey: 'purchases', permission: 'purchases.view' },
          { to: '/inventory', label: 'Inventory', iconKey: 'inventory', permission: 'inventory.view' },
          { to: '/sales', label: 'Sales & POS', iconKey: 'sales', permission: 'sales.view' },
          { to: '/accounting', label: 'Accounting', iconKey: 'accounting', permission: 'accounting.view' },
          { to: '/reports', label: 'Reports', iconKey: 'reports', permission: 'reports.view' },
          { to: '/audit', label: 'Audit Logs', iconKey: 'audit', permission: 'audit.view' },
        ],
      },
    ],
  },
  superadmin: {
    id: 'superadmin',
    name: 'Super Admin Portal',
    shortLabel: 'Super Admin',
    homePath: '/dashboard',
    subtitle: 'Complete footwear ERP control plane across all stores, portals, and finance.',
    groups: [],
  },
}

export function resolveActivePortal(roleCode?: string, pathname?: string): PortalConfig {
  const rolePortal = getPortalIdFromRole(roleCode)
  if (rolePortal !== 'superadmin') {
    return PORTAL_CONFIGS[rolePortal]
  }
  if (pathname?.startsWith('/sales/home')) return PORTAL_CONFIGS.sales
  if (pathname?.startsWith('/inventory/dashboard')) return PORTAL_CONFIGS.inventory
  if (pathname?.startsWith('/accounts/dashboard')) return PORTAL_CONFIGS.accounts
  if (pathname?.startsWith('/management')) return PORTAL_CONFIGS.management
  if (pathname?.startsWith('/admin/dashboard')) return PORTAL_CONFIGS.admin
  return PORTAL_CONFIGS.superadmin
}
