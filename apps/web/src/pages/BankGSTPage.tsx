import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Landmark, CheckCircle2, Plus } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import { PageHeader, StatCard, DataTable, StatusBadge, Button, Drawer, FormField, ColumnDef, inputBaseClass } from '../components/ui'

export function BankGSTPage() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'bank' | 'gst'>('bank')
  const [showAddBank, setShowAddBank] = useState(false)
  const [bankName, setBankName] = useState('')
  const [accName, setAccName] = useState('')
  const [accNumber, setAccNumber] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [selectedBank, setSelectedBank] = useState<any | null>(null)

  const { data: bankData, isLoading: loadingBank, error: bankErr, refetch: refetchBank } = useQuery({
    queryKey: ['bank-accounts'],
    queryFn: () => api.get('/bank-gst/accounts').then((r) => r.data?.data ?? []),
  })

  const { data: gstData, isLoading: loadingGst, error: gstErr, refetch: refetchGst } = useQuery({
    queryKey: ['gst-summary'],
    queryFn: () => api.get('/bank-gst/gst').then((r) => r.data?.data ?? {}),
  })

  const accounts: any[] = Array.isArray(bankData) ? bankData : []
  const gst = gstData || {}

  const totalBankBalance = accounts.reduce((s, a) => s + Number(a.balance ?? a.current_balance ?? 0), 0)

  const { data: statementLines = [] } = useQuery({
    queryKey: ['bank-statement', selectedBank?.id],
    queryFn: () => api.get(`/bank-gst/accounts/${selectedBank.id}/statement`).then((r) => r.data?.data ?? []),
    enabled: !!selectedBank?.id,
  })

  const createBankMutation = useMutation({
    mutationFn: () =>
      api.post('/bank-gst/accounts', {
        name: accName.trim(),
        bankName: bankName.trim() || accName.trim(),
        accountNumber: accNumber.trim(),
        ifsc: ifsc.trim().toUpperCase() || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bank-accounts'] })
      toast.success('Bank account added')
      setShowAddBank(false)
      setBankName('')
      setAccName('')
      setAccNumber('')
      setIfsc('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to add bank account')),
  })

  const reconcileMutation = useMutation({
    mutationFn: (statementLineId: string) => api.post('/bank-gst/reconcile', { statementLineId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bank-statement', selectedBank?.id] })
      qc.invalidateQueries({ queryKey: ['bank-accounts'] })
      toast.success('Statement line marked reconciled')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to reconcile')),
  })

  const bankCols: ColumnDef<any>[] = [
    {
      id: 'name',
      header: 'Bank & account',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.bank_name || r.bankName || r.name}</p>
          <p className="font-mono text-xs text-slate-500">{r.account_number || r.accountNumber || '—'}</p>
        </div>
      ),
    },
    {
      id: 'ifsc',
      header: 'IFSC',
      cell: (r) => <span className="font-mono text-xs text-slate-600">{r.ifsc || '—'}</span>,
    },
    {
      id: 'balance',
      header: 'Book balance',
      align: 'right',
      cell: (r) => <span className="font-semibold tabular-nums">{formatINR(r.balance ?? r.current_balance ?? 0)}</span>,
    },
    {
      id: 'action',
      header: 'Action',
      align: 'right',
      cell: (r) => (
        <Button
          size="sm"
          variant="outline"
          icon={<CheckCircle2 className="w-3.5 h-3.5" />}
          onClick={() => setSelectedBank(r)}
        >
          Statements
        </Button>
      ),
    },
  ]

  const gstRegs: any[] = Array.isArray(gst.transactions) ? gst.transactions : []
  const gstCols: ColumnDef<any>[] = [
    { id: 'doc', header: 'Document', cell: (r) => <span className="font-mono text-xs text-teal-700">{r.document_number || r.id}</span> },
    { id: 'date', header: 'Date', cell: (r) => formatDateIN(r.date || r.created_at) },
    { id: 'type', header: 'Register', cell: (r) => <StatusBadge status={r.type === 'OUTPUT' ? 'ACTIVE' : 'PENDING'} label={r.type || 'GST'} /> },
    { id: 'taxable', header: 'Taxable value', align: 'right', cell: (r) => formatINR(r.taxable_value || 0) },
    { id: 'tax', header: 'GST amount', align: 'right', cell: (r) => formatINR(r.gst_amount || 0) },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Bank & GST"
        description="Reconcile bank accounts and review GSTR-1 / GSTR-3B output vs input tax registers."
        breadcrumbs={[{ label: 'Finance' }, { label: 'Bank & GST' }]}
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setShowAddBank(true)}>
            Add Bank Account
          </Button>
        }
      />

      <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab('bank')}
          className={tab === 'bank' ? 'px-3.5 py-1.5 rounded-md text-xs font-medium bg-teal-600 text-white' : 'px-3.5 py-1.5 rounded-md text-xs font-medium text-slate-600'}
        >
          Bank Accounts
        </button>
        <button
          type="button"
          onClick={() => setTab('gst')}
          className={tab === 'gst' ? 'px-3.5 py-1.5 rounded-md text-xs font-medium bg-teal-600 text-white' : 'px-3.5 py-1.5 rounded-md text-xs font-medium text-slate-600'}
        >
          GST Registers (Class A)
        </button>
      </div>

      {tab === 'bank' ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <StatCard label="Linked bank accounts" value={accounts.length} icon={<Landmark className="w-4 h-4" />} tone="teal" />
            <StatCard label="Total bank balance" value={formatINR(totalBankBalance)} tone="success" />
          </div>
          <DataTable
            data={accounts}
            columns={bankCols}
            getRowId={(r, i) => r.id || String(i)}
            isLoading={loadingBank}
            error={bankErr}
            onRetry={refetchBank}
            exportFilename="solecontrol-bank-accounts"
          />
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard label="Output GST (Sales)" value={formatINR(gst.outputGst || 0)} tone="teal" />
            <StatCard label="Input GST (Class A Purchases)" value={formatINR(gst.inputGst || 0)} tone="success" />
            <StatCard label="Net GST payable" value={formatINR((gst.outputGst || 0) - (gst.inputGst || 0))} tone="warning" />
          </div>
          <DataTable
            data={gstRegs}
            columns={gstCols}
            getRowId={(r, i) => r.id || String(i)}
            isLoading={loadingGst}
            error={gstErr}
            onRetry={refetchGst}
            exportFilename="solecontrol-gst-register"
            emptyTitle="No GST transactions in this period"
            emptyDescription="Class A GST purchases and POS sales invoices appear here automatically."
          />
        </>
      )}

      <Drawer
        open={showAddBank}
        onClose={() => setShowAddBank(false)}
        title="Add Bank Account"
        subtitle="Link a store current or OD account for reconciliation."
        footer={
          <>
            <Button variant="outline" onClick={() => setShowAddBank(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={createBankMutation.isPending}
              onClick={() => {
                if (!accName.trim() || !accNumber.trim()) {
                  toast.error('Account name and account number are required')
                  return
                }
                createBankMutation.mutate()
              }}
            >
              Save Bank Account
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <FormField label="Account label" required>
            <input type="text" value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="e.g. Forty V Main Current" className={inputBaseClass} />
          </FormField>
          <FormField label="Bank name">
            <input type="text" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="e.g. HDFC Bank" className={inputBaseClass} />
          </FormField>
          <FormField label="Account number" required>
            <input type="text" value={accNumber} onChange={(e) => setAccNumber(e.target.value)} placeholder="e.g. 50200012345678" className={`${inputBaseClass} font-mono`} />
          </FormField>
          <FormField label="IFSC code">
            <input type="text" value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} placeholder="e.g. HDFC0001234" className={`${inputBaseClass} font-mono`} />
          </FormField>
        </div>
      </Drawer>

      <Drawer
        open={!!selectedBank}
        onClose={() => setSelectedBank(null)}
        title={selectedBank?.bank_name || selectedBank?.bankName || selectedBank?.name || 'Bank Statements'}
        subtitle={selectedBank?.account_number || selectedBank?.accountNumber}
      >
        <div className="space-y-2 text-sm">
          {Array.isArray(statementLines) && statementLines.length > 0 ? (
            statementLines.map((line: any) => (
              <div key={line.id} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-900">{line.description || 'Bank entry'}</p>
                  <p className="text-xs text-slate-500">{formatDateIN(line.transaction_date)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">{formatINR(line.amount || 0)}</span>
                  {line.is_reconciled ? (
                    <StatusBadge status="ACTIVE" label="Reconciled" />
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => reconcileMutation.mutate(line.id)}>
                      Reconcile
                    </Button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-500 py-4 text-center">No statement lines imported for this account yet.</p>
          )}
        </div>
      </Drawer>
    </div>
  )
}
