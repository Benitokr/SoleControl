import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { HeartHandshake, Plus, Pencil, Power, IndianRupee } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, StatCard, FilterBar, DataTable, StatusBadge, Button,
  Drawer, FormField, MoneyInput, ColumnDef, inputBaseClass,
} from '../components/ui'

export function CustomersPage() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL')
  const [showAddDrawer, setShowAddDrawer] = useState(false)
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null)
  const [isEditing, setIsEditing] = useState(false)

  // Add fields
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [gstin, setGstin] = useState('')
  const [creditLimit, setCreditLimit] = useState(0)

  // Edit fields
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editAddress, setEditAddress] = useState('')
  const [editGstin, setEditGstin] = useState('')
  const [editCreditLimit, setEditCreditLimit] = useState(0)
  const [collectAmount, setCollectAmount] = useState(0)
  const [collectMode, setCollectMode] = useState('CASH')

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['customers'],
    queryFn: () => api.get('/customers').then((r) => r.data?.data ?? []),
  })

  const { data: historyData = [] } = useQuery({
    queryKey: ['customer-history', selectedCustomer?.id],
    queryFn: () => api.get(`/customers/${selectedCustomer.id}/history`).then((r) => r.data?.data ?? []),
    enabled: !!selectedCustomer?.id,
  })

  const customers: any[] = Array.isArray(data) ? data : []

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return customers.filter((c) => {
      const isActive = c.isActive !== false && c.is_active !== false
      if (statusFilter === 'ACTIVE' && !isActive) return false
      if (statusFilter === 'INACTIVE' && isActive) return false
      if (!q) return true
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q) ||
        String(c.email || '').toLowerCase().includes(q)
      )
    })
  }, [customers, search, statusFilter])

  const totalLtv = customers.reduce((s, c) => s + Number(c.lifetimeValue ?? c.lifetime_value ?? 0), 0)
  const totalCredit = customers.reduce((s, c) => s + Number(c.creditOutstanding ?? c.credit_outstanding ?? 0), 0)

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/customers', {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        gstin: gstin.trim() || undefined,
        creditLimit: creditLimit > 0 ? creditLimit : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customers'] })
      toast.success('Customer saved')
      setShowAddDrawer(false)
      setName('')
      setPhone('')
      setEmail('')
      setAddress('')
      setGstin('')
      setCreditLimit(0)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to save customer')),
  })

  const updateMutation = useMutation({
    mutationFn: () =>
      api.put(`/customers/${selectedCustomer.id}`, {
        name: editName.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim(),
        address: editAddress.trim(),
        gstin: editGstin.trim(),
        creditLimit: Number(editCreditLimit) || 0,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['customers'] })
      toast.success('Customer updated')
      setSelectedCustomer(res.data?.data ?? selectedCustomer)
      setIsEditing(false)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to update customer')),
  })

  const toggleStatusMutation = useMutation({
    mutationFn: (c: any) => {
      const isActive = c.isActive !== false && c.is_active !== false
      return api.post(`/customers/${c.id}/${isActive ? 'deactivate' : 'activate'}`)
    },
    onSuccess: (res, c) => {
      qc.invalidateQueries({ queryKey: ['customers'] })
      const wasActive = c.isActive !== false && c.is_active !== false
      toast.success(wasActive ? 'Customer deactivated' : 'Customer activated')
      setSelectedCustomer(res.data?.data ?? null)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to update customer status')),
  })

  const openCustomerDrawer = (c: any) => {
    setSelectedCustomer(c)
    setIsEditing(false)
    setEditName(c.name || '')
    setEditPhone(c.phone || '')
    setEditEmail(c.email || '')
    setEditAddress(c.address || '')
    setEditGstin(c.gstin || '')
    setEditCreditLimit(Number(c.creditLimit ?? c.credit_limit ?? 0))
  }

  const columns: ColumnDef<any>[] = [
    {
      id: 'name',
      header: 'Customer',
      sortable: true,
      accessor: (r) => r.name || '',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.name}</p>
          <p className="text-xs text-slate-500 tabular-nums">{r.phone || 'No phone'}</p>
        </div>
      ),
    },
    {
      id: 'email',
      header: 'Email',
      cell: (r) => <span className="text-slate-600">{r.email || '—'}</span>,
    },
    {
      id: 'ltv',
      header: 'Total spend',
      align: 'right',
      sortable: true,
      accessor: (r) => Number(r.lifetimeValue ?? r.lifetime_value ?? 0),
      cell: (r) => (
        <span className="font-medium text-slate-900">
          {formatINR(r.lifetimeValue ?? r.lifetime_value ?? 0)}
        </span>
      ),
    },
    {
      id: 'credit',
      header: 'Credit due',
      align: 'right',
      sortable: true,
      accessor: (r) => Number(r.creditOutstanding ?? r.credit_outstanding ?? 0),
      cell: (r) => formatINR(r.creditOutstanding ?? r.credit_outstanding ?? 0),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => <StatusBadge status={r.isActive === false ? 'INACTIVE' : 'ACTIVE'} />,
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customers & CRM"
        description="Search customers by phone or name, review spend history, and manage store credit."
        breadcrumbs={[{ label: 'Sales' }, { label: 'Customers' }]}
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setShowAddDrawer(true)}>
            Add Customer
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total customers" value={customers.length} icon={<HeartHandshake className="w-4 h-4" />} tone="teal" />
        <StatCard label="Lifetime spend" value={formatINR(totalLtv)} tone="success" />
        <StatCard label="Credit receivables" value={formatINR(totalCredit)} tone={totalCredit > 0 ? 'warning' : 'default'} />
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by phone number or customer name…"
        chips={[
          { key: 'ALL', label: 'All', count: customers.length },
          { key: 'ACTIVE', label: 'Active' },
          { key: 'INACTIVE', label: 'Inactive' },
        ]}
        activeChip={statusFilter}
        onChipChange={(k) => setStatusFilter(k as 'ALL' | 'ACTIVE' | 'INACTIVE')}
        onReset={() => {
          setSearch('')
          setStatusFilter('ALL')
        }}
      />

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r, i) => r.id || r.phone || String(i)}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        onRowClick={openCustomerDrawer}
        exportFilename="solecontrol-customers"
        emptyIcon={<HeartHandshake className="w-6 h-6" />}
        emptyTitle="No customers yet"
        emptyDescription="Add customers here or directly from the POS billing screen."
      />

      <Drawer
        open={showAddDrawer}
        onClose={() => setShowAddDrawer(false)}
        title="Add Customer"
        subtitle="Create a retail or B2B customer profile with optional GSTIN and credit limit."
        isDirty={Boolean(name || phone || email || address || gstin || creditLimit > 0)}
        footer={
          <>
            <Button variant="outline" onClick={() => setShowAddDrawer(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={createMutation.isPending}
              onClick={() => {
                const cleanName = name.trim()
                const cleanPhone = phone.trim()
                const cleanEmail = email.trim()
                const cleanGstin = gstin.trim().toUpperCase()
                if (cleanName.length < 2) {
                  toast.error('Customer full name must be at least 2 characters')
                  return
                }
                const digits = cleanPhone.replace(/\D/g, '')
                if (/[a-zA-Z]/.test(cleanPhone) || digits.length < 10 || digits.length > 15) {
                  toast.error('Mobile number must contain 10–15 digits and no letters')
                  return
                }
                if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                  toast.error('Please enter a valid email address')
                  return
                }
                if (cleanGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cleanGstin)) {
                  toast.error('GSTIN must be a valid 15-character format')
                  return
                }
                createMutation.mutate()
              }}
            >
              Save Customer
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Full name" required>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Arun Kumar" className={inputBaseClass} />
          </FormField>
          <FormField label="Mobile number" required helperText="10–15 digits, numbers only">
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile number" className={`${inputBaseClass} font-mono`} />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Email">
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Optional" className={inputBaseClass} />
            </FormField>
            <FormField label="GSTIN">
              <input type="text" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="Optional 15-char GSTIN" className={`${inputBaseClass} font-mono`} />
            </FormField>
          </div>
          <FormField label="Credit limit">
            <MoneyInput value={creditLimit} onChange={setCreditLimit} />
          </FormField>
          <FormField label="Address">
            <textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Optional billing/delivery address" className="w-full p-3 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500" />
          </FormField>
        </div>
      </Drawer>

      <Drawer
        open={!!selectedCustomer}
        onClose={() => {
          setSelectedCustomer(null)
          setIsEditing(false)
        }}
        title={selectedCustomer?.name || 'Customer Profile'}
        subtitle={selectedCustomer?.phone}
        footer={
          selectedCustomer && isEditing ? (
            <>
              <Button variant="outline" onClick={() => setIsEditing(false)}>Cancel</Button>
              <Button
                variant="primary"
                loading={updateMutation.isPending}
                onClick={() => {
                  if (!editName.trim() || !editPhone.trim()) {
                    toast.error('Name and phone are required')
                    return
                  }
                  updateMutation.mutate()
                }}
              >
                Save Changes
              </Button>
            </>
          ) : undefined
        }
      >
        {selectedCustomer && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Total spend</p>
                <p className="text-base font-semibold tabular-nums text-indigo-700 mt-0.5">
                  {formatINR(selectedCustomer.lifetimeValue ?? selectedCustomer.lifetime_value ?? 0)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Credit balance</p>
                <p className="text-base font-semibold tabular-nums text-slate-900 mt-0.5">
                  {formatINR(selectedCustomer.creditOutstanding ?? selectedCustomer.credit_outstanding ?? 0)}
                </p>
              </div>
            </div>

            {isEditing ? (
              <div className="space-y-3">
                <FormField label="Full name" required>
                  <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} className={inputBaseClass} />
                </FormField>
                <FormField label="Mobile number" required>
                  <input type="tel" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className={inputBaseClass} />
                </FormField>
                <FormField label="Email">
                  <input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} className={inputBaseClass} />
                </FormField>
                <FormField label="GSTIN">
                  <input type="text" value={editGstin} onChange={(e) => setEditGstin(e.target.value.toUpperCase())} className={`${inputBaseClass} font-mono`} />
                </FormField>
                <FormField label="Credit limit">
                  <MoneyInput value={editCreditLimit} onChange={setEditCreditLimit} />
                </FormField>
                <FormField label="Address">
                  <textarea rows={2} value={editAddress} onChange={(e) => setEditAddress(e.target.value)} className="w-full p-3 text-sm bg-white border border-slate-200 rounded-lg" />
                </FormField>
              </div>
            ) : (
              <>
                <div className="p-3.5 rounded-lg border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                    <span className="text-slate-500">Status</span>
                    <StatusBadge status={selectedCustomer.isActive === false ? 'INACTIVE' : 'ACTIVE'} />
                  </div>
                  <p><span className="text-slate-500">Phone:</span> {selectedCustomer.phone || '—'}</p>
                  <p><span className="text-slate-500">Email:</span> {selectedCustomer.email || '—'}</p>
                  <p><span className="text-slate-500">GSTIN:</span> <span className="font-mono">{selectedCustomer.gstin || '—'}</span></p>
                  <p><span className="text-slate-500">Credit limit:</span> {formatINR(selectedCustomer.creditLimit ?? selectedCustomer.credit_limit ?? 0)}</p>
                  <p><span className="text-slate-500">Address:</span> {selectedCustomer.address || '—'}</p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Button variant="outline" icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => setIsEditing(true)}>
                    Edit Customer
                  </Button>
                  <Button
                    variant={selectedCustomer.isActive === false ? 'primary' : 'outline'}
                    icon={<Power className="w-3.5 h-3.5" />}
                    loading={toggleStatusMutation.isPending}
                    onClick={() => toggleStatusMutation.mutate(selectedCustomer)}
                  >
                    {selectedCustomer.isActive === false ? 'Activate' : 'Deactivate'}
                  </Button>
                </div>

                {Number(selectedCustomer.creditOutstanding ?? selectedCustomer.credit_outstanding ?? 0) > 0 && (
                  <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/60 space-y-2.5">
                    <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                      <IndianRupee className="w-3.5 h-3.5" />
                      Collect Credit Payment
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <MoneyInput value={collectAmount} onChange={setCollectAmount} />
                      <select value={collectMode} onChange={(e) => setCollectMode(e.target.value)} className={inputBaseClass}>
                        <option value="CASH">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="CARD">Card</option>
                      </select>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        if (collectAmount <= 0) {
                          toast.error('Enter a positive payment amount')
                          return
                        }
                        try {
                          const res = await api.post(`/customers/${selectedCustomer.id}/collect-payment`, {
                            amount: collectAmount,
                            paymentMode: collectMode,
                          })
                          toast.success('Credit payment recorded')
                          setCollectAmount(0)
                          setSelectedCustomer((prev: any) =>
                            prev ? { ...prev, creditOutstanding: res.data?.data?.newCreditOutstanding ?? 0 } : prev
                          )
                          qc.invalidateQueries({ queryKey: ['customers'] })
                        } catch (err) {
                          toast.error(getApiErrorMessage(err, 'Failed to collect payment'))
                        }
                      }}
                    >
                      Record Collection
                    </Button>
                  </div>
                )}

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    Purchase History ({Array.isArray(historyData) ? historyData.length : 0})
                  </div>
                  {Array.isArray(historyData) && historyData.length > 0 ? (
                    <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                      {historyData.slice(0, 15).map((sale: any) => (
                        <div key={sale.id} className="px-3.5 py-2 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-mono text-indigo-700 font-medium">{sale.documentNumber || sale.document_number || String(sale.id).slice(0, 10)}</p>
                            <p className="text-slate-500">{formatDateIN(sale.createdAt || sale.created_at)}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-semibold tabular-nums">{formatINR(sale.totalAmount ?? sale.total_amount ?? 0)}</p>
                            <StatusBadge status={sale.status || 'COMPLETED'} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="px-3.5 py-3 text-xs text-slate-500">No invoices recorded for this customer yet.</p>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </Drawer>
    </div>
  )
}
