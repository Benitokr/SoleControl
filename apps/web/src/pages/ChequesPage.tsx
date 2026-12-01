import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FileCheck2, Plus } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, toISODate, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, StatCard, FilterBar, DataTable, StatusBadge, Button, Drawer,
  FormField, DatePicker, MoneyInput, ColumnDef, inputBaseClass,
} from '../components/ui'

export function ChequesPage() {
  const qc = useQueryClient()
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [search, setSearch] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [chequeNumber, setChequeNumber] = useState('')
  const [chequeDate, setChequeDate] = useState(toISODate(new Date()))
  const [direction, setDirection] = useState<'RECEIVED' | 'ISSUED'>('RECEIVED')
  const [partyName, setPartyName] = useState('')
  const [bankName, setBankName] = useState('')
  const [amount, setAmount] = useState(0)
  const [notes, setNotes] = useState('')

  const [bounceTarget, setBounceTarget] = useState<any | null>(null)
  const [bounceReason, setBounceReason] = useState('')

  const { data = [], isLoading, error, refetch } = useQuery({
    queryKey: ['accounting-cheques'],
    queryFn: () => api.get('/accounting/cheques').then((r) => r.data?.data ?? []),
  })

  const cheques: any[] = Array.isArray(data) ? data : []
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return cheques.filter((c) => {
      if (statusFilter !== 'ALL' && String(c.status || '').toUpperCase() !== statusFilter) return false
      if (!q) return true
      return (
        String(c.cheque_number || '').toLowerCase().includes(q) ||
        String(c.party_name || '').toLowerCase().includes(q) ||
        String(c.bank_name || '').toLowerCase().includes(q)
      )
    })
  }, [cheques, statusFilter, search])

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/accounting/cheques', {
        chequeNumber: chequeNumber.trim(),
        chequeDate,
        direction,
        partyName: partyName.trim(),
        bankName: bankName.trim() || undefined,
        amount,
        notes: notes.trim() || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounting-cheques'] })
      toast.success('Cheque recorded')
      setShowAdd(false)
      setChequeNumber('')
      setPartyName('')
      setBankName('')
      setAmount(0)
      setNotes('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to record cheque')),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: string; reason?: string }) =>
      api.post(`/accounting/cheques/${id}/status`, { status, bounceReason: reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounting-cheques'] })
      toast.success('Cheque status updated')
      setBounceTarget(null)
      setBounceReason('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to update cheque status')),
  })

  const pendingAmt = cheques
    .filter((c) => ['PENDING', 'DEPOSITED'].includes(String(c.status || '').toUpperCase()))
    .reduce((s, c) => s + Number(c.amount || 0), 0)
  const bouncedCount = cheques.filter((c) => String(c.status || '').toUpperCase() === 'BOUNCED').length

  const columns: ColumnDef<any>[] = [
    { id: 'num', header: 'Cheque No.', cell: (r) => <span className="font-mono text-xs text-indigo-700">{r.cheque_number}</span> },
    { id: 'date', header: 'Cheque Date', cell: (r) => formatDateIN(r.cheque_date) },
    { id: 'dir', header: 'Type', cell: (r) => <StatusBadge status="ACTIVE" label={r.direction} tone={r.direction === 'RECEIVED' ? 'success' : 'teal'} /> },
    { id: 'party', header: 'Party / Bank', cell: (r) => <div><p className="font-medium text-slate-900">{r.party_name}</p><p className="text-xs text-slate-500">{r.bank_name || '—'}</p></div> },
    { id: 'amount', header: 'Amount', align: 'right', cell: (r) => <span className="font-semibold tabular-nums">{formatINR(r.amount || 0)}</span> },
    { id: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status || 'PENDING'} /> },
    {
      id: 'actions',
      header: 'Clearing Actions',
      align: 'right',
      cell: (r) =>
        ['PENDING', 'DEPOSITED'].includes(String(r.status || '').toUpperCase()) ? (
          <div className="flex justify-end gap-1.5">
            {String(r.status).toUpperCase() === 'PENDING' && (
              <Button size="sm" variant="outline" onClick={() => statusMutation.mutate({ id: r.id, status: 'DEPOSITED' })}>
                Deposit
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => statusMutation.mutate({ id: r.id, status: 'CLEARED' })}>
              Clear
            </Button>
            <Button size="sm" variant="danger" onClick={() => setBounceTarget(r)}>
              Bounce
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">{r.bounce_reason || 'Final'}</span>
        ),
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Cheques Register & Clearing"
        description="Track received and issued cheques, deposit clearing status, and bounce follow-ups."
        breadcrumbs={[{ label: 'Accounts Portal' }, { label: 'Cheques' }]}
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setShowAdd(true)}>
            Record Cheque
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total cheques" value={cheques.length} icon={<FileCheck2 className="w-4 h-4" />} tone="teal" />
        <StatCard label="Pending / Deposited" value={formatINR(pendingAmt)} tone="warning" />
        <StatCard label="Bounced cheques" value={bouncedCount} tone={bouncedCount > 0 ? 'danger' : 'default'} />
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search cheque no., party, or bank…"
        chips={[
          { key: 'ALL', label: 'All', count: cheques.length },
          { key: 'PENDING', label: 'Pending', count: cheques.filter((c) => c.status === 'PENDING').length },
          { key: 'DEPOSITED', label: 'Deposited', count: cheques.filter((c) => c.status === 'DEPOSITED').length },
          { key: 'CLEARED', label: 'Cleared', count: cheques.filter((c) => c.status === 'CLEARED').length },
          { key: 'BOUNCED', label: 'Bounced', count: bouncedCount },
        ]}
        activeChip={statusFilter}
        onChipChange={setStatusFilter}
        onReset={() => { setSearch(''); setStatusFilter('ALL') }}
      />

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        exportFilename="solecontrol-cheques"
        emptyIcon={<FileCheck2 className="w-6 h-6" />}
        emptyTitle="No cheques recorded yet"
        emptyDescription="Record customer or supplier PDCs to track deposit and clearing status."
      />

      <Drawer
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Record Cheque"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={createMutation.isPending}
              onClick={() => {
                if (!chequeNumber.trim() || !partyName.trim() || amount <= 0) {
                  toast.error('Cheque number, party name, and positive amount are required')
                  return
                }
                createMutation.mutate()
              }}
            >
              Save Cheque
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <FormField label="Direction">
            <select value={direction} onChange={(e) => setDirection(e.target.value as any)} className={inputBaseClass}>
              <option value="RECEIVED">Received from Customer</option>
              <option value="ISSUED">Issued to Vendor</option>
            </select>
          </FormField>
          <FormField label="Cheque number" required>
            <input type="text" value={chequeNumber} onChange={(e) => setChequeNumber(e.target.value)} placeholder="e.g. 482910" className={`${inputBaseClass} font-mono`} />
          </FormField>
          <FormField label="Party name" required>
            <input type="text" value={partyName} onChange={(e) => setPartyName(e.target.value)} placeholder="Customer or vendor name" className={inputBaseClass} />
          </FormField>
          <FormField label="Bank name">
            <input type="text" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="e.g. ICICI Bank" className={inputBaseClass} />
          </FormField>
          <FormField label="Amount" required>
            <MoneyInput value={amount} onChange={setAmount} />
          </FormField>
          <FormField label="Cheque date">
            <DatePicker value={chequeDate} onChange={setChequeDate} />
          </FormField>
          <FormField label="Notes">
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputBaseClass} />
          </FormField>
        </div>
      </Drawer>

      <Drawer
        open={!!bounceTarget}
        onClose={() => setBounceTarget(null)}
        title="Mark Cheque Bounced"
        subtitle={bounceTarget ? `Cheque #${bounceTarget.cheque_number}` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setBounceTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              loading={statusMutation.isPending}
              onClick={() => {
                if (!bounceReason.trim()) {
                  toast.error('Enter bounce reason')
                  return
                }
                statusMutation.mutate({ id: bounceTarget.id, status: 'BOUNCED', reason: bounceReason })
              }}
            >
              Confirm Bounce
            </Button>
          </>
        }
      >
        <FormField label="Bounce reason" required>
          <input type="text" value={bounceReason} onChange={(e) => setBounceReason(e.target.value)} placeholder="e.g. Insufficient funds / Signature mismatch" className={inputBaseClass} />
        </FormField>
      </Drawer>
    </div>
  )
}
