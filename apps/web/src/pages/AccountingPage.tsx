import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BookOpen, Plus, Trash2, CheckCircle2, AlertCircle } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, toISODate, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, DataTable, StatusBadge, Button, FullPageForm, FormField,
  SearchableCombobox, DatePicker, MoneyInput, HubTabs, ColumnDef, Drawer, inputBaseClass,
} from '../components/ui'

type AccTab = 'daybook' | 'expenses' | 'ledgers' | 'journals' | 'trial' | 'pnl' | 'bs'

interface JournalLine {
  id: string
  accountId: string
  debit: number
  credit: number
}

export function AccountingPage() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<AccTab>('daybook')
  const [newJournalMode, setNewJournalMode] = useState(false)
  const [showExpenseDrawer, setShowExpenseDrawer] = useState(false)
  const [expCategory, setExpCategory] = useState('Rent & Utilities')
  const [expDescription, setExpDescription] = useState('')
  const [expAmount, setExpAmount] = useState(0)
  const [expMode, setExpMode] = useState('CASH')
  const [expDate, setExpDate] = useState(toISODate(new Date()))

  // Manual journal state
  const [entryDate, setEntryDate] = useState(toISODate(new Date()))
  const [narration, setNarration] = useState('')
  const [jLines, setJLines] = useState<JournalLine[]>([
    { id: 'jl-1', accountId: '', debit: 0, credit: 0 },
    { id: 'jl-2', accountId: '', debit: 0, credit: 0 },
  ])

  const { data: accountsData, isLoading: loadingAcc, error: accErr, refetch: refetchAcc } = useQuery({
    queryKey: ['accounting-accounts'],
    queryFn: () => api.get('/accounting/accounts').then((r) => r.data?.data ?? []),
  })

  const { data: journalsData, isLoading: loadingJour, error: jourErr, refetch: refetchJour } = useQuery({
    queryKey: ['accounting-journals'],
    queryFn: () => api.get('/accounting/journals').then((r) => r.data?.data ?? []),
  })

  const { data: expensesData, isLoading: loadingExp, error: expErr, refetch: refetchExp } = useQuery({
    queryKey: ['accounting-expenses'],
    queryFn: () => api.get('/accounting/expenses').then((r) => r.data?.data ?? []),
  })

  const { data: trialData, isLoading: loadingTrial, error: trialErr, refetch: refetchTrial } = useQuery({
    queryKey: ['accounting-trial'],
    queryFn: () => api.get('/accounting/trial-balance').then((r) => r.data?.data ?? []),
    enabled: tab === 'trial',
  })

  const { data: pnlData, isLoading: loadingPnl } = useQuery({
    queryKey: ['accounting-pnl'],
    queryFn: () => api.get('/accounting/pl').then((r) => r.data?.data ?? {}),
    enabled: tab === 'pnl',
  })

  const { data: bsData, isLoading: loadingBs } = useQuery({
    queryKey: ['accounting-bs'],
    queryFn: () => api.get('/accounting/balance-sheet').then((r) => r.data?.data ?? {}),
    enabled: tab === 'bs',
  })

  const accounts: any[] = Array.isArray(accountsData) ? accountsData : []
  const journals: any[] = Array.isArray(journalsData) ? journalsData : []
  const expenses: any[] = Array.isArray(expensesData) ? expensesData : []
  const trialRows: any[] = Array.isArray(trialData) ? trialData : []

  const totalDebit = jLines.reduce((s, l) => s + (Number(l.debit) || 0), 0)
  const totalCredit = jLines.reduce((s, l) => s + (Number(l.credit) || 0), 0)
  const isBalanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.01

  const createJournalMutation = useMutation({
    mutationFn: () =>
      api.post('/accounting/journals', {
        reference: `JRN-${entryDate.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
        type: 'MANUAL',
        notes: narration.trim(),
        lines: jLines.map((l) => ({
          accountId: l.accountId,
          type: l.debit > 0 ? 'DEBIT' : 'CREDIT',
          amount: l.debit > 0 ? Number(l.debit) : Number(l.credit),
          description: narration.trim(),
        })),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounting-journals'] })
      qc.invalidateQueries({ queryKey: ['accounting-accounts'] })
      toast.success('Journal entry created')
      setNewJournalMode(false)
      setNarration('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to post journal entry')),
  })

  const createExpenseMutation = useMutation({
    mutationFn: () =>
      api.post('/accounting/expenses', {
        category: expCategory,
        description: expDescription.trim(),
        amount: expAmount,
        paymentMode: expMode,
        expenseDate: expDate,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounting-expenses'] })
      qc.invalidateQueries({ queryKey: ['accounting-journals'] })
      qc.invalidateQueries({ queryKey: ['accounting-accounts'] })
      toast.success('Expense recorded and posted to ledger')
      setShowExpenseDrawer(false)
      setExpDescription('')
      setExpAmount(0)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to record expense')),
  })

  if (newJournalMode) {
    return (
      <FullPageForm
        title="New Manual Journal Entry"
        subtitle="Double-entry voucher. Total debits must equal total credits before posting."
        backLabel="Accounting"
        onCancel={() => setNewJournalMode(false)}
        isDirty={Boolean(narration || totalDebit > 0)}
        primaryActionLabel="Post Journal"
        primaryDisabled={!isBalanced}
        onPrimaryAction={() => {
          if (!narration.trim()) {
            toast.error('Narration is required')
            return
          }
          if (jLines.some((l) => !l.accountId)) {
            toast.error('Select an account for every line')
            return
          }
          createJournalMutation.mutate()
        }}
        primaryLoading={createJournalMutation.isPending}
        headerFields={
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Voucher date" required>
              <DatePicker value={entryDate} onChange={setEntryDate} />
            </FormField>
            <FormField label="Narration" required className="sm:col-span-2">
              <input
                type="text"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder="e.g. Monthly showroom rent adjustment"
                className={inputBaseClass}
              />
            </FormField>
          </div>
        }
        summaryPanel={
          <div className="space-y-4 text-sm">
            <h2 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-2">
              Balance Check
            </h2>
            <div className="flex justify-between">
              <span className="text-slate-600">Total debit</span>
              <span className="font-semibold tabular-nums">{formatINR(totalDebit)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Total credit</span>
              <span className="font-semibold tabular-nums">{formatINR(totalCredit)}</span>
            </div>
            <div
              className={
                isBalanced
                  ? 'p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2 text-xs font-medium'
                  : 'p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-2 text-xs font-medium'
              }
            >
              {isBalanced ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Entry is balanced and ready to post.
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  Difference: {formatINR(Math.abs(totalDebit - totalCredit))}
                </>
              )}
            </div>
          </div>
        }
      >
        <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
          {jLines.map((line, idx) => (
            <div key={line.id} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end border-b border-slate-100 pb-3 last:border-b-0">
              <FormField label={`Account #${idx + 1}`} className="sm:col-span-5">
                <SearchableCombobox
                  options={accounts.map((a) => ({
                    value: a.id,
                    label: a.name,
                    sublabel: `${a.code || ''} · ${a.type || ''}`,
                  }))}
                  value={line.accountId}
                  onChange={(v) =>
                    setJLines((p) => p.map((x) => (x.id === line.id ? { ...x, accountId: v } : x)))
                  }
                  placeholder="Select ledger account…"
                />
              </FormField>
              <FormField label="Debit (Dr)" className="sm:col-span-3">
                <MoneyInput
                  value={line.debit}
                  onChange={(val) =>
                    setJLines((p) =>
                      p.map((x) => (x.id === line.id ? { ...x, debit: val, credit: val > 0 ? 0 : x.credit } : x))
                    )
                  }
                />
              </FormField>
              <FormField label="Credit (Cr)" className="sm:col-span-3">
                <MoneyInput
                  value={line.credit}
                  onChange={(val) =>
                    setJLines((p) =>
                      p.map((x) => (x.id === line.id ? { ...x, credit: val, debit: val > 0 ? 0 : x.debit } : x))
                    )
                  }
                />
              </FormField>
              <div className="sm:col-span-1 flex justify-end">
                {jLines.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setJLines((p) => p.filter((x) => x.id !== line.id))}
                    className="p-2 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}

          <Button
            variant="outline"
            size="sm"
            icon={<Plus className="w-3.5 h-3.5" />}
            onClick={() =>
              setJLines((p) => [...p, { id: `jl-${Date.now()}`, accountId: '', debit: 0, credit: 0 }])
            }
          >
            Add line
          </Button>
        </div>
      </FullPageForm>
    )
  }

  const journalCols: ColumnDef<any>[] = [
    {
      id: 'voucher',
      header: 'Voucher no.',
      cell: (r) => (
        <span className="font-mono text-xs text-indigo-700">
          {r.reference || r.entry_number || r.entryNumber || String(r.id).slice(0, 10)}
        </span>
      ),
    },
    {
      id: 'date',
      header: 'Date',
      cell: (r) => formatDateIN(r.posted_at || r.entry_date || r.entryDate || r.created_at),
    },
    {
      id: 'narration',
      header: 'Narration / Source',
      cell: (r) => <span className="font-medium text-slate-900">{r.notes || r.narration || r.description || '—'}</span>,
    },
    {
      id: 'amount',
      header: 'Amount',
      align: 'right',
      cell: (r) => formatINR(r.total_debit ?? r.total_amount ?? r.totalAmount ?? 0),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => <StatusBadge status={r.status || 'POSTED'} />,
    },
  ]

  const expenseCols: ColumnDef<any>[] = [
    {
      id: 'date',
      header: 'Date',
      cell: (r) => formatDateIN(r.expense_date || r.created_at),
    },
    {
      id: 'category',
      header: 'Category',
      cell: (r) => <StatusBadge status="ACTIVE" label={r.category} tone="teal" />,
    },
    {
      id: 'description',
      header: 'Description',
      cell: (r) => <span className="font-medium text-slate-900">{r.description}</span>,
    },
    {
      id: 'mode',
      header: 'Paid via',
      cell: (r) => <span className="text-slate-600">{r.payment_mode || 'CASH'}</span>,
    },
    {
      id: 'amount',
      header: 'Amount',
      align: 'right',
      cell: (r) => <span className="font-semibold tabular-nums">{formatINR(r.amount)}</span>,
    },
  ]

  const accountCols: ColumnDef<any>[] = [
    {
      id: 'code',
      header: 'Code',
      cell: (r) => <span className="font-mono text-xs text-slate-600">{r.code || '—'}</span>,
    },
    {
      id: 'name',
      header: 'Account name',
      cell: (r) => <span className="font-medium text-slate-900">{r.name}</span>,
    },
    {
      id: 'type',
      header: 'Group',
      cell: (r) => <StatusBadge status="ACTIVE" label={r.type || 'Ledger'} tone="teal" />,
    },
    {
      id: 'balance',
      header: 'Balance',
      align: 'right',
      cell: (r) => formatINR(r.balance ?? 0),
    },
  ]

  const TABS: { key: AccTab; label: string }[] = [
    { key: 'daybook', label: 'Day Book' },
    { key: 'expenses', label: 'Expenses' },
    { key: 'ledgers', label: 'Ledgers (COA)' },
    { key: 'journals', label: 'Journal Entries' },
    { key: 'trial', label: 'Trial Balance' },
    { key: 'pnl', label: 'P&L' },
    { key: 'bs', label: 'Balance Sheet' },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Accounting & Ledgers"
        description="Double-entry day book, store expenses, chart of accounts, manual journals, and financial statements."
        breadcrumbs={[{ label: 'Finance' }, { label: 'Accounting & Ledgers' }]}
        primaryAction={
          <div className="flex items-center gap-2">
            <Button variant="outline" icon={<Plus className="w-4 h-4" />} onClick={() => setShowExpenseDrawer(true)}>
              Record Expense
            </Button>
            <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setNewJournalMode(true)}>
              New Journal Entry
            </Button>
          </div>
        }
      />

      <HubTabs
        tabs={[
          ...TABS.map((t) => ({
            key: t.key,
            label: t.label,
            active: tab === t.key,
            onClick: () => setTab(t.key),
          })),
          { key: 'capital', label: 'Capital & Withdrawals', to: '/capital' },
          { key: 'bank-gst', label: 'Bank & GST', to: '/bank-gst' },
        ]}
      />

      {tab === 'expenses' ? (
        <DataTable
          data={expenses}
          columns={expenseCols}
          getRowId={(r, i) => r.id || String(i)}
          isLoading={loadingExp}
          error={expErr}
          onRetry={refetchExp}
          exportFilename="solecontrol-expenses"
          emptyIcon={<BookOpen className="w-6 h-6" />}
          emptyTitle="No store expenses recorded yet"
          emptyDescription="Track rent, electricity, packaging, staff welfare, and transport expenses with automatic ledger posting."
          emptyAction={
            <Button variant="primary" onClick={() => setShowExpenseDrawer(true)}>
              Record First Expense
            </Button>
          }
        />
      ) : tab === 'trial' ? (
        <DataTable
          data={trialRows}
          columns={[
            { id: 'code', header: 'Code', cell: (r) => <span className="font-mono text-xs text-slate-600">{r.code}</span> },
            { id: 'name', header: 'Account', cell: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
            { id: 'type', header: 'Group', cell: (r) => <StatusBadge status="ACTIVE" label={r.type} tone="teal" /> },
            { id: 'debit', header: 'Debit', align: 'right', cell: (r) => <span className="tabular-nums">{formatINR(r.debit || 0)}</span> },
            { id: 'credit', header: 'Credit', align: 'right', cell: (r) => <span className="tabular-nums">{formatINR(r.credit || 0)}</span> },
          ]}
          getRowId={(r, i) => r.code || String(i)}
          isLoading={loadingTrial}
          error={trialErr}
          onRetry={refetchTrial}
          exportFilename="solecontrol-trial-balance"
          emptyIcon={<BookOpen className="w-6 h-6" />}
          emptyTitle="No posted balances yet"
          emptyDescription="Trial balance updates automatically from posted journals."
        />
      ) : tab === 'pnl' ? (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          {loadingPnl ? (
            <p className="text-sm text-slate-500">Loading Profit & Loss statement…</p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200">
                  <p className="text-xs text-emerald-800 font-medium">Total Revenue</p>
                  <p className="text-xl font-bold tabular-nums text-emerald-900 mt-1">{formatINR(pnlData?.totalRevenue || 0)}</p>
                </div>
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200">
                  <p className="text-xs text-amber-800 font-medium">Total Expenses & COGS</p>
                  <p className="text-xl font-bold tabular-nums text-amber-900 mt-1">{formatINR(pnlData?.totalExpenses || 0)}</p>
                </div>
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-xs text-slate-600 font-medium">Net Profit</p>
                  <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{formatINR(pnlData?.netProfit || 0)}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="border border-slate-200 rounded-lg p-3.5 space-y-2">
                  <p className="font-semibold text-slate-900">Income Accounts</p>
                  {(pnlData?.revenue || []).map((r: any) => (
                    <div key={r.code} className="flex justify-between text-xs py-1 border-b border-slate-100 last:border-b-0">
                      <span>{r.code} · {r.name}</span>
                      <span className="font-medium tabular-nums">{formatINR(r.net_amount || 0)}</span>
                    </div>
                  ))}
                </div>
                <div className="border border-slate-200 rounded-lg p-3.5 space-y-2">
                  <p className="font-semibold text-slate-900">Expense Accounts</p>
                  {(pnlData?.expenses || []).map((r: any) => (
                    <div key={r.code} className="flex justify-between text-xs py-1 border-b border-slate-100 last:border-b-0">
                      <span>{r.code} · {r.name}</span>
                      <span className="font-medium tabular-nums">{formatINR(Math.abs(Number(r.net_amount || 0)))}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      ) : tab === 'bs' ? (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          {loadingBs ? (
            <p className="text-sm text-slate-500">Loading Balance Sheet…</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-600 font-medium">Total Assets</p>
                <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{formatINR(bsData?.totalAssets || 0)}</p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-600 font-medium">Total Liabilities</p>
                <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{formatINR(bsData?.totalLiabilities || 0)}</p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-600 font-medium">Total Equity</p>
                <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{formatINR(bsData?.totalEquity || 0)}</p>
              </div>
            </div>
          )}
        </div>
      ) : tab === 'ledgers' ? (
        <DataTable
          data={accounts}
          columns={accountCols}
          getRowId={(r, i) => r.id || r.code || String(i)}
          isLoading={loadingAcc}
          error={accErr}
          onRetry={refetchAcc}
          exportFilename={`solecontrol-${tab}`}
          emptyIcon={<BookOpen className="w-6 h-6" />}
          emptyTitle="No ledger accounts found"
          emptyDescription="Accounts are initialized from your Chart of Accounts."
        />
      ) : (
        <DataTable
          data={journals}
          columns={journalCols}
          getRowId={(r, i) => r.id || String(i)}
          isLoading={loadingJour}
          error={jourErr}
          onRetry={refetchJour}
          exportFilename={`solecontrol-${tab}`}
          emptyIcon={<BookOpen className="w-6 h-6" />}
          emptyTitle="No journal entries yet"
          emptyDescription="Automated entries are posted on every purchase and sale, or you can create a manual journal."
        />
      )}

      <Drawer
        open={showExpenseDrawer}
        onClose={() => setShowExpenseDrawer(false)}
        title="Record Operating Expense"
        subtitle="Automatically posts a balanced debit/credit journal entry"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowExpenseDrawer(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={createExpenseMutation.isPending}
              onClick={() => {
                if (!expDescription.trim() || expAmount <= 0) {
                  toast.error('Description and a positive amount are required')
                  return
                }
                createExpenseMutation.mutate()
              }}
            >
              Save Expense
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <FormField label="Expense category" required>
            <select value={expCategory} onChange={(e) => setExpCategory(e.target.value)} className={inputBaseClass}>
              <option value="Rent & Utilities">Rent & Utilities</option>
              <option value="Staff Salary & Welfare">Staff Salary & Welfare</option>
              <option value="Transport & Freight">Transport & Freight</option>
              <option value="Packaging & Carry Bags">Packaging & Carry Bags</option>
              <option value="Store Maintenance">Store Maintenance</option>
              <option value="Marketing & Offers">Marketing & Offers</option>
              <option value="Miscellaneous">Miscellaneous</option>
            </select>
          </FormField>
          <FormField label="Description" required>
            <input
              type="text"
              value={expDescription}
              onChange={(e) => setExpDescription(e.target.value)}
              placeholder="e.g. Monthly showroom electricity bill"
              className={inputBaseClass}
            />
          </FormField>
          <FormField label="Amount (INR)" required>
            <MoneyInput value={expAmount} onChange={setExpAmount} />
          </FormField>
          <FormField label="Payment mode">
            <select value={expMode} onChange={(e) => setExpMode(e.target.value)} className={inputBaseClass}>
              <option value="CASH">Cash (1000)</option>
              <option value="BANK">Bank Transfer (1010)</option>
              <option value="UPI">UPI / QR (1010)</option>
            </select>
          </FormField>
          <FormField label="Expense date">
            <DatePicker value={expDate} onChange={setExpDate} />
          </FormField>
        </div>
      </Drawer>
    </div>
  )
}
