import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { PhoneCall, Plus } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, StatCard, DataTable, StatusBadge, Button, Drawer,
  FormField, SearchableCombobox, ColumnDef, inputBaseClass,
} from '../components/ui'

export function FollowUpsPage() {
  const qc = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [customerId, setCustomerId] = useState('')
  const [type, setType] = useState('PAYMENT_REMINDER')
  const [message, setMessage] = useState('')

  const { data: followUps = [], isLoading, error, refetch } = useQuery({
    queryKey: ['customer-followups'],
    queryFn: () => api.get('/customers/follow-ups/all').then((r) => r.data?.data ?? []),
  })

  const { data: customersData = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: () => api.get('/customers').then((r) => r.data?.data ?? []),
  })

  const customers: any[] = Array.isArray(customersData) ? customersData : []
  const overdueCustomers = customers.filter((c) => Number(c.creditOutstanding ?? c.credit_outstanding ?? 0) > 0)

  const createMutation = useMutation({
    mutationFn: () => api.post(`/customers/${customerId}/communications`, { type, message: message.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer-followups'] })
      toast.success('Follow-up logged')
      setShowAdd(false)
      setMessage('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to log follow-up')),
  })

  const columns: ColumnDef<any>[] = [
    { id: 'date', header: 'Logged On', cell: (r) => formatDateIN(r.created_at || r.createdAt) },
    { id: 'cust', header: 'Customer', cell: (r) => <div><p className="font-medium text-slate-900">{r.customer_name}</p><p className="text-xs text-slate-500">{r.customer_phone || '—'}</p></div> },
    { id: 'type', header: 'Channel / Type', cell: (r) => <StatusBadge status="ACTIVE" label={r.type || 'FOLLOW_UP'} tone="teal" /> },
    { id: 'msg', header: 'Notes', cell: (r) => <span className="text-slate-700">{r.message}</span> },
    { id: 'due', header: 'Credit Due', align: 'right', cell: (r) => <span className="font-semibold tabular-nums">{formatINR(r.credit_outstanding || 0)}</span> },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customer Follow-ups & Payment Reminders"
        description="Track customer service callbacks, size availability alerts, and overdue credit reminders."
        breadcrumbs={[{ label: 'Sales' }, { label: 'Follow-ups & Reminders' }]}
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setShowAdd(true)}>
            Log Follow-up
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total follow-ups" value={Array.isArray(followUps) ? followUps.length : 0} icon={<PhoneCall className="w-4 h-4" />} tone="teal" />
        <StatCard label="Customers with dues" value={overdueCustomers.length} tone={overdueCustomers.length > 0 ? 'warning' : 'default'} />
        <StatCard
          label="Total credit outstanding"
          value={formatINR(overdueCustomers.reduce((s, c) => s + Number(c.creditOutstanding ?? c.credit_outstanding ?? 0), 0))}
          tone="danger"
        />
      </div>

      <DataTable
        data={Array.isArray(followUps) ? followUps : []}
        columns={columns}
        getRowId={(r, i) => r.id || String(i)}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        exportFilename="solecontrol-followups"
        emptyIcon={<PhoneCall className="w-6 h-6" />}
        emptyTitle="No follow-ups logged yet"
        emptyDescription="Log customer callbacks or credit payment reminders here."
      />

      <Drawer
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Log Customer Follow-up"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={createMutation.isPending}
              onClick={() => {
                if (!customerId || !message.trim()) {
                  toast.error('Select a customer and enter follow-up notes')
                  return
                }
                createMutation.mutate()
              }}
            >
              Save Follow-up
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <FormField label="Customer" required>
            <SearchableCombobox
              options={customers.map((c) => ({ value: c.id, label: c.name, sublabel: c.phone || '' }))}
              value={customerId}
              onChange={setCustomerId}
              placeholder="Select customer…"
            />
          </FormField>
          <FormField label="Follow-up type">
            <select value={type} onChange={(e) => setType(e.target.value)} className={inputBaseClass}>
              <option value="PAYMENT_REMINDER">Payment Reminder</option>
              <option value="SIZE_ARRIVAL">Size Availability Callback</option>
              <option value="EXCHANGE_FOLLOWUP">Exchange / Return Follow-up</option>
              <option value="WHATSAPP">WhatsApp / SMS</option>
            </select>
          </FormField>
          <FormField label="Notes / Message" required>
            <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Called customer regarding due balance / new stock arrival…" className="w-full p-3 text-sm bg-white border border-slate-200 rounded-lg" />
          </FormField>
        </div>
      </Drawer>
    </div>
  )
}
