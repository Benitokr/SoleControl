import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Building2, Store, Receipt, Boxes, Printer, Shield, Save, Plus, Pencil, Power } from 'lucide-react'
import { api } from '../lib/api'
import { getApiErrorMessage } from '../lib/format'
import {
  PageHeader, Button, FormField, SearchableCombobox, ErrorState,
  Skeleton, StatusBadge, Drawer, inputBaseClass,
} from '../components/ui'

type Tab = 'profile' | 'stores' | 'tax' | 'inventory' | 'print' | 'security'

export function CompanyConfigPage() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('profile')
  const [dirty, setDirty] = useState(false)

  // Profile
  const [name, setName] = useState('')
  const [legalName, setLegalName] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [gstin, setGstin] = useState('')
  const [stateName, setStateName] = useState('Tamil Nadu (33)')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')

  // Tax & invoice
  const [invoicePrefix, setInvoicePrefix] = useState('INV-26-27-')
  const [financialYear, setFinancialYear] = useState('2026-2027')
  const [roundingMode, setRoundingMode] = useState('NEAREST_RUPEE')

  // Inventory rules
  const [allowNegativeStock, setAllowNegativeStock] = useState(false)
  const [sizeScheme, setSizeScheme] = useState('UK')

  // Print settings
  const [receiptWidth, setReceiptWidth] = useState('80mm')

  // Security
  const [sessionTimeout, setSessionTimeout] = useState('15')
  const [adminSalesEnabled, setAdminSalesEnabled] = useState(true)

  // Stores drawer
  const [showStoreDrawer, setShowStoreDrawer] = useState(false)
  const [editingStore, setEditingStore] = useState<any | null>(null)
  const [storeName, setStoreName] = useState('')
  const [storeCode, setStoreCode] = useState('')
  const [storeGstin, setStoreGstin] = useState('')
  const [storePhone, setStorePhone] = useState('')
  const [storeAddress, setStoreAddress] = useState('')

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['company-profile'],
    queryFn: () => api.get('/company/profile').then((r) => r.data?.data ?? {}),
  })

  const { data: settingsData } = useQuery({
    queryKey: ['company-settings'],
    queryFn: () => api.get('/company/settings').then((r) => r.data?.data ?? []),
  })

  const { data: storesData, isLoading: storesLoading } = useQuery({
    queryKey: ['company-stores'],
    queryFn: () => api.get('/company/stores').then((r) => r.data?.data ?? []),
  })

  const stores: any[] = Array.isArray(storesData) ? storesData : []

  useEffect(() => {
    if (data) {
      setName(data.name || data.tradeName || data.trade_name || '')
      setLegalName(data.legalName || data.legal_name || '')
      setLogoUrl(data.logoUrl || data.logo_url || '')
      setGstin(data.gstin || '')
      setAddress(data.address || '')
      setPhone(data.phone || '')
      setEmail(data.email || '')
      setDirty(false)
    }
  }, [data])

  useEffect(() => {
    if (Array.isArray(settingsData)) {
      const map = new Map<string, any>()
      for (const s of settingsData) map.set(s.key, s.value)
      if (map.has('invoice.prefix')) setInvoicePrefix(String(map.get('invoice.prefix')))
      if (map.has('company.financial_year')) setFinancialYear(String(map.get('company.financial_year')))
      if (map.has('invoice.rounding_mode')) setRoundingMode(String(map.get('invoice.rounding_mode')))
      if (map.has('inventory.allow_negative')) setAllowNegativeStock(Boolean(map.get('inventory.allow_negative')))
      if (map.has('inventory.size_scheme')) setSizeScheme(String(map.get('inventory.size_scheme')))
      if (map.has('print.receipt_width')) setReceiptWidth(String(map.get('print.receipt_width')))
      if (map.has('security.session_timeout')) setSessionTimeout(String(map.get('security.session_timeout')))
      if (map.has('sales.admin_entry_enabled')) setAdminSalesEnabled(Boolean(map.get('sales.admin_entry_enabled')))
    }
  }, [settingsData])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (tab === 'profile') {
        await api.put('/company/profile', {
          name: name.trim(),
          legalName: legalName.trim() || undefined,
          logoUrl: logoUrl || undefined,
          gstin: gstin.trim(),
          address: address.trim() || undefined,
          phone: phone.trim() || undefined,
          email: email.trim(),
        })
      } else {
        const pairs: [string, unknown][] =
          tab === 'tax'
            ? [
                ['invoice.prefix', invoicePrefix.trim()],
                ['company.financial_year', financialYear],
                ['invoice.rounding_mode', roundingMode],
              ]
            : tab === 'inventory'
              ? [
                  ['inventory.size_scheme', sizeScheme],
                  ['inventory.allow_negative', allowNegativeStock],
                ]
              : tab === 'print'
                ? [['print.receipt_width', receiptWidth]]
                : [
                    ['security.session_timeout', sessionTimeout],
                    ['sales.admin_entry_enabled', adminSalesEnabled],
                  ]
        await Promise.all(pairs.map(([k, v]) => api.put(`/company/settings/${encodeURIComponent(k)}`, { value: v })))
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['company-profile'] })
      qc.invalidateQueries({ queryKey: ['company-settings'] })
      setDirty(false)
      toast.success('Company configuration saved')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to save configuration')),
  })

  const storeSaveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: storeName.trim(),
        code: storeCode.trim().toUpperCase(),
        gstin: storeGstin.trim() || undefined,
        phone: storePhone.trim() || undefined,
        address: storeAddress.trim() || undefined,
      }
      return editingStore
        ? api.put(`/company/stores/${editingStore.id}`, payload)
        : api.post('/company/stores', payload)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['company-stores'] })
      toast.success(editingStore ? 'Store updated' : 'Store created')
      setShowStoreDrawer(false)
      setEditingStore(null)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to save store')),
  })

  const toggleStoreMutation = useMutation({
    mutationFn: (s: any) => api.put(`/company/stores/${s.id}`, { isActive: !s.isActive }),
    onSuccess: (_, s) => {
      qc.invalidateQueries({ queryKey: ['company-stores'] })
      toast.success(s.isActive ? 'Store deactivated' : 'Store activated')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to update store status')),
  })

  const openStoreDrawer = (store?: any) => {
    setEditingStore(store ?? null)
    setStoreName(store?.name || '')
    setStoreCode(store?.code || '')
    setStoreGstin(store?.gstin || '')
    setStorePhone(store?.phone || '')
    setStoreAddress(store?.address || '')
    setShowStoreDrawer(true)
  }

  const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: 'profile', label: 'Business profile', icon: <Building2 className="w-3.5 h-3.5" /> },
    { key: 'stores', label: 'Stores', icon: <Store className="w-3.5 h-3.5" /> },
    { key: 'tax', label: 'Tax & invoice', icon: <Receipt className="w-3.5 h-3.5" /> },
    { key: 'inventory', label: 'Inventory rules', icon: <Boxes className="w-3.5 h-3.5" /> },
    { key: 'print', label: 'Print settings', icon: <Printer className="w-3.5 h-3.5" /> },
    { key: 'security', label: 'Security', icon: <Shield className="w-3.5 h-3.5" /> },
  ]

  if (error) {
    return (
      <div className="space-y-5">
        <PageHeader title="Company Configuration" breadcrumbs={[{ label: 'Administration' }, { label: 'Company Settings' }]} />
        <ErrorState message={getApiErrorMessage(error)} onRetry={refetch} />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Company Configuration"
        description="Configure business identity, GST & invoice series, footwear size schemes, and security rules."
        breadcrumbs={[{ label: 'Administration' }, { label: 'Company Settings' }]}
        secondaryActions={dirty ? <StatusBadge status="PENDING" label="Unsaved changes" tone="warning" /> : undefined}
      />

      <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-1 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={
              tab === t.key
                ? 'px-3.5 py-2 rounded-md text-xs font-medium bg-indigo-600 text-white inline-flex items-center gap-1.5 whitespace-nowrap'
                : 'px-3.5 py-2 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap'
            }
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="bg-white rounded-lg border border-slate-200 p-6 space-y-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
          <div className="p-6 space-y-5">
            {tab === 'profile' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Business display name" required>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => { setName(e.target.value); setDirty(true) }}
                    className={inputBaseClass}
                  />
                </FormField>
                <FormField label="Registered legal name">
                  <input
                    type="text"
                    value={legalName}
                    onChange={(e) => { setLegalName(e.target.value); setDirty(true) }}
                    className={inputBaseClass}
                  />
                </FormField>
                <FormField label="GSTIN" helperText="15-character Goods & Services Tax ID">
                  <input
                    type="text"
                    value={gstin}
                    onChange={(e) => { setGstin(e.target.value.toUpperCase()); setDirty(true) }}
                    className={`${inputBaseClass} font-mono`}
                  />
                </FormField>
                <FormField label="Registered state">
                  <SearchableCombobox
                    options={[
                      { value: 'Tamil Nadu (33)', label: 'Tamil Nadu (33)' },
                      { value: 'Karnataka (29)', label: 'Karnataka (29)' },
                      { value: 'Maharashtra (27)', label: 'Maharashtra (27)' },
                      { value: 'Kerala (32)', label: 'Kerala (32)' },
                      { value: 'Delhi (07)', label: 'Delhi (07)' },
                    ]}
                    value={stateName}
                    onChange={(v) => { setStateName(v); setDirty(true) }}
                  />
                </FormField>
                <FormField label="Support phone">
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => { setPhone(e.target.value); setDirty(true) }}
                    className={inputBaseClass}
                  />
                </FormField>
                <FormField label="Business email">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setDirty(true) }}
                    className={inputBaseClass}
                  />
                </FormField>
                <FormField label="Registered address" className="sm:col-span-2">
                  <textarea
                    rows={2}
                    value={address}
                    onChange={(e) => { setAddress(e.target.value); setDirty(true) }}
                    className="w-full p-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-teal-600"
                  />
                </FormField>
                <FormField label="Store logo (optional)" helperText="Shown on invoices, labels, and header only when uploaded." className="sm:col-span-2">
                  <div className="flex items-center gap-3 flex-wrap">
                    {logoUrl && (
                      <img src={logoUrl} alt="Store logo" className="h-10 w-auto rounded border border-slate-200 p-1 bg-white object-contain" />
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (!file) return
                        const reader = new FileReader()
                        reader.onload = () => {
                          setLogoUrl(String(reader.result || ''))
                          setDirty(true)
                        }
                        reader.readAsDataURL(file)
                      }}
                      className="text-xs text-slate-600"
                    />
                    {logoUrl && (
                      <Button size="sm" variant="outline" onClick={() => { setLogoUrl(''); setDirty(true) }}>
                        Remove logo
                      </Button>
                    )}
                  </div>
                </FormField>
              </div>
            )}

            {tab === 'stores' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Retail Stores & Branches</h3>
                    <p className="text-xs text-slate-500">Manage store locations, GSTIN overrides, and active store status.</p>
                  </div>
                  <Button variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => openStoreDrawer()}>
                    Add Store
                  </Button>
                </div>

                {storesLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : stores.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-lg">
                    No stores configured yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {stores.map((s) => (
                      <div key={s.id} className="p-4 flex items-center justify-between gap-4 flex-wrap">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm text-slate-900">{s.name}</span>
                            <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{s.code}</span>
                            <StatusBadge status={s.isActive === false ? 'INACTIVE' : 'ACTIVE'} />
                          </div>
                          <p className="text-xs text-slate-500">
                            {s.gstin ? `GSTIN: ${s.gstin}` : 'Uses company GSTIN'}
                            {s.phone ? ` · ${s.phone}` : ''}
                            {s.address ? ` · ${s.address}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button size="sm" variant="outline" icon={<Pencil className="w-3 h-3" />} onClick={() => openStoreDrawer(s)}>
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            icon={<Power className="w-3 h-3" />}
                            loading={toggleStoreMutation.isPending}
                            onClick={() => toggleStoreMutation.mutate(s)}
                          >
                            {s.isActive === false ? 'Activate' : 'Deactivate'}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'tax' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormField label="Invoice prefix">
                  <input
                    type="text"
                    value={invoicePrefix}
                    onChange={(e) => { setInvoicePrefix(e.target.value); setDirty(true) }}
                    className={`${inputBaseClass} font-mono`}
                  />
                </FormField>
                <FormField label="Active financial year">
                  <SearchableCombobox
                    options={[
                      { value: '2025-2026', label: 'FY 2025–2026' },
                      { value: '2026-2027', label: 'FY 2026–2027' },
                    ]}
                    value={financialYear}
                    onChange={(v) => { setFinancialYear(v); setDirty(true) }}
                  />
                </FormField>
                <FormField label="Invoice rounding">
                  <SearchableCombobox
                    options={[
                      { value: 'NEAREST_RUPEE', label: 'Round to nearest ₹1' },
                      { value: 'NONE', label: 'Exact paise (no rounding)' },
                    ]}
                    value={roundingMode}
                    onChange={(v) => { setRoundingMode(v); setDirty(true) }}
                  />
                </FormField>
              </div>
            )}

            {tab === 'inventory' && (
              <div className="space-y-4 max-w-lg">
                <FormField label="Default footwear size scheme">
                  <SearchableCombobox
                    options={[
                      { value: 'UK', label: 'UK / India Sizes (UK 6 – UK 11)' },
                      { value: 'EU', label: 'EU Sizes (EU 39 – EU 46)' },
                    ]}
                    value={sizeScheme}
                    onChange={(v) => { setSizeScheme(v); setDirty(true) }}
                  />
                </FormField>
                <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowNegativeStock}
                    onChange={(e) => { setAllowNegativeStock(e.target.checked); setDirty(true) }}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <span className="text-sm font-medium text-slate-900">Allow negative stock at POS</span>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Permits billing even if warehouse balance is 0 (reconciled later during GRN).
                    </p>
                  </div>
                </label>
              </div>
            )}

            {tab === 'print' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-start">
                <FormField label="Thermal receipt width">
                  <SearchableCombobox
                    options={[
                      { value: '80mm', label: '80mm Standard Thermal' },
                      { value: '58mm', label: '58mm Compact Thermal' },
                      { value: 'A4', label: 'A4 Laser Tax Invoice' },
                    ]}
                    value={receiptWidth}
                    onChange={(v) => { setReceiptWidth(v); setDirty(true) }}
                  />
                </FormField>
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-1.5">
                  <p className="font-semibold text-slate-900">Print preview ({receiptWidth})</p>
                  <p className="text-slate-600">{name || 'SoleControl Retail'}</p>
                  <p className="font-mono text-slate-500">GSTIN: {gstin || '—'}</p>
                  <p className="text-slate-400 pt-2 border-t border-slate-200">SoleControl Retail ERP</p>
                </div>
              </div>
            )}

            {tab === 'security' && (
              <div className="space-y-4 max-w-lg">
                <FormField label="Access token timeout (minutes)">
                  <SearchableCombobox
                    options={[
                      { value: '15', label: '15 minutes (recommended)' },
                      { value: '30', label: '30 minutes' },
                      { value: '60', label: '60 minutes' },
                    ]}
                    value={sessionTimeout}
                    onChange={(v) => { setSessionTimeout(v); setDirty(true) }}
                  />
                </FormField>
                <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adminSalesEnabled}
                    onChange={(e) => { setAdminSalesEnabled(e.target.checked); setDirty(true) }}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <span className="text-sm font-medium text-slate-900">Allow Super Admin to create POS bills</span>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Disable if Super Admin should only monitor sales and approve returns.
                    </p>
                  </div>
                </label>
              </div>
            )}
          </div>

          {tab !== 'stores' && (
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                {dirty ? 'You have unsaved changes in this tab.' : 'All changes saved.'}
              </span>
              <Button
                variant="primary"
                icon={<Save className="w-4 h-4" />}
                loading={saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                Save Changes
              </Button>
            </div>
          )}
        </div>
      )}

      <Drawer
        open={showStoreDrawer}
        onClose={() => {
          setShowStoreDrawer(false)
          setEditingStore(null)
        }}
        title={editingStore ? `Edit Store — ${editingStore.name}` : 'Add Store'}
        subtitle="Store code must be unique (2–10 characters)."
        footer={
          <>
            <Button variant="outline" onClick={() => setShowStoreDrawer(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={storeSaveMutation.isPending}
              onClick={() => {
                if (!storeName.trim() || storeCode.trim().length < 2) {
                  toast.error('Store name and code (min 2 chars) are required')
                  return
                }
                storeSaveMutation.mutate()
              }}
            >
              {editingStore ? 'Save Store' : 'Create Store'}
            </Button>
          </>
        }
      >
        <FormField label="Store name" required>
          <input type="text" value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="e.g. SoleControl Flagship - Anna Nagar" className={inputBaseClass} />
        </FormField>
        <FormField label="Store code" required>
          <input
            type="text"
            value={storeCode}
            onChange={(e) => setStoreCode(e.target.value.toUpperCase())}
            placeholder="e.g. FV-ANR"
            className={`${inputBaseClass} font-mono`}
            disabled={Boolean(editingStore)}
          />
        </FormField>
        <FormField label="Store GSTIN (optional)">
          <input type="text" value={storeGstin} onChange={(e) => setStoreGstin(e.target.value.toUpperCase())} placeholder="15-digit GSTIN" className={`${inputBaseClass} font-mono`} />
        </FormField>
        <FormField label="Phone">
          <input type="tel" value={storePhone} onChange={(e) => setStorePhone(e.target.value)} placeholder="+91…" className={inputBaseClass} />
        </FormField>
        <FormField label="Address">
          <textarea rows={2} value={storeAddress} onChange={(e) => setStoreAddress(e.target.value)} className="w-full p-3 text-sm bg-white border border-slate-200 rounded-lg" />
        </FormField>
      </Drawer>
    </div>
  )
}
