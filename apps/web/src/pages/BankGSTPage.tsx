import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Landmark, CheckCircle2, Plus, Upload } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import { PageHeader, StatCard, DataTable, StatusBadge, Button, Drawer, FormField, ColumnDef, inputBaseClass } from '../components/ui'

function parseCsvRows(text: string): { headers: string[]; rows: string[][] } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return { headers: [], rows: [] }
  const splitLine = (line: string) => {
    const out: string[] = []
    let cur = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') {
        inQuotes = !inQuotes
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim())
        cur = ''
      } else {
        cur += ch
      }
    }
    out.push(cur.trim())
    return out
  }
  const headers = splitLine(lines[0])
  const rows = lines.slice(1).map(splitLine)
  return { headers, rows }
}

export function BankGSTPage() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'bank' | 'gst'>('bank')
  const [showAddBank, setShowAddBank] = useState(false)
  const [bankName, setBankName] = useState('')
  const [accName, setAccName] = useState('')
  const [accNumber, setAccNumber] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [selectedBank, setSelectedBank] = useState<any | null>(null)

  // CSV statement import state
  const [showImportDrawer, setShowImportDrawer] = useState(false)
  const [importBankId, setImportBankId] = useState('')
  const [csvHeaders, setCsvHeaders] = useState<string[]>([])
  const [csvRows, setCsvRows] = useState<string[][]>([])
  const [colDate, setColDate] = useState(0)
  const [colDesc, setColDesc] = useState(1)
  const [colDebit, setColDebit] = useState(2)
  const [colCredit, setColCredit] = useState(3)
  const [colRef, setColRef] = useState(-1)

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

  const importStatementMutation = useMutation({
    mutationFn: (payload: { accountId: string; lines: any[] }) =>
      api.post(`/bank-gst/accounts/${payload.accountId}/import-statement`, { lines: payload.lines }),
    onSuccess: (res) => {
      const d = res.data?.data || {}
      qc.invalidateQueries({ queryKey: ['bank-statement', importBankId] })
      toast.success(`Imported ${d.importedCount || 0} line(s)${d.skippedDuplicates ? ` (${d.skippedDuplicates} duplicates skipped)` : ''}`)
      setShowImportDrawer(false)
      setCsvHeaders([])
      setCsvRows([])
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to import bank statement')),
  })

  const handleCsvFile = async (file: File | null) => {
    if (!file) return
    const text = await file.text()
    const { headers, rows } = parseCsvRows(text)
    if (headers.length < 2 || rows.length === 0) {
      toast.error('CSV must contain a header row and at least one transaction row')
      return
    }
    setCsvHeaders(headers)
    setCsvRows(rows)
    const lower = headers.map((h) => h.toLowerCase())
    const findIdx = (keys: string[], fallback: number) => {
      const i = lower.findIndex((h) => keys.some((k) => h.includes(k)))
      return i >= 0 ? i : fallback
    }
    setColDate(findIdx(['date', 'txn'], 0))
    setColDesc(findIdx(['desc', 'narration', 'particular'], 1))
    setColDebit(findIdx(['debit', 'withdrawal', 'dr'], Math.min(2, headers.length - 1)))
    setColCredit(findIdx(['credit', 'deposit', 'cr', 'amount'], Math.min(3, headers.length - 1)))
    setColRef(findIdx(['ref', 'utr', 'chq'], -1))
  }

  const parsedPreview = csvRows.map((row, idx) => {
    const rawDate = row[colDate] || ''
    const rawDesc = row[colDesc] || ''
    const debit = Number(String(row[colDebit] || '0').replace(/[^0-9.-]/g, '')) || 0
    const credit = Number(String(row[colCredit] || '0').replace(/[^0-9.-]/g, '')) || 0
    const reference = colRef >= 0 ? row[colRef] || '' : ''
    const validDate = !Number.isNaN(Date.parse(rawDate))
    const valid = validDate && Boolean(rawDesc.trim()) && (debit > 0 || credit > 0)
    return { idx: idx + 1, transactionDate: rawDate, description: rawDesc, debit, credit, reference, valid }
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
      header: 'Actions',
      align: 'right',
      cell: (r) => (
        <div className="flex items-center justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            icon={<Upload className="w-3.5 h-3.5" />}
            onClick={() => {
              setImportBankId(r.id)
              setShowImportDrawer(true)
            }}
          >
            Import CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            icon={<CheckCircle2 className="w-3.5 h-3.5" />}
            onClick={() => setSelectedBank(r)}
          >
            Statements
          </Button>
        </div>
      ),
    },
  ]

  const gstRegs: any[] = Array.isArray(gst.transactions) ? gst.transactions : []
  const gstCols: ColumnDef<any>[] = [
    { id: 'doc', header: 'Document', cell: (r) => <span className="font-mono text-xs text-indigo-700">{r.document_number || r.id}</span> },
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
          className={tab === 'bank' ? 'px-3.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white' : 'px-3.5 py-1.5 rounded-md text-xs font-medium text-slate-600'}
        >
          Bank Accounts
        </button>
        <button
          type="button"
          onClick={() => setTab('gst')}
          className={tab === 'gst' ? 'px-3.5 py-1.5 rounded-md text-xs font-medium bg-indigo-600 text-white' : 'px-3.5 py-1.5 rounded-md text-xs font-medium text-slate-600'}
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
            <input type="text" value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="e.g. SoleControl Main Current" className={inputBaseClass} />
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
            statementLines.map((line: any) => {
              const dr = Number(line.debit || 0)
              const cr = Number(line.credit || 0)
              return (
                <div key={line.id} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-900">{line.description || 'Bank entry'}</p>
                    <p className="text-xs text-slate-500">
                      {formatDateIN(line.transaction_date)}
                      {line.reference ? ` · ${line.reference}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold tabular-nums ${cr > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {cr > 0 ? `+${formatINR(cr)}` : `-${formatINR(dr)}`}
                    </span>
                    {line.is_reconciled ? (
                      <StatusBadge status="ACTIVE" label="Reconciled" />
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => reconcileMutation.mutate(line.id)}>
                        Reconcile
                      </Button>
                    )}
                  </div>
                </div>
              )
            })
          ) : (
            <p className="text-xs text-slate-500 py-4 text-center">No statement lines imported for this account yet.</p>
          )}
        </div>
      </Drawer>

      <Drawer
        open={showImportDrawer}
        onClose={() => setShowImportDrawer(false)}
        title="Import Bank Statement (CSV)"
        subtitle="Upload CSV, map columns, preview rows, and import with duplicate detection."
        width="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowImportDrawer(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={importStatementMutation.isPending}
              disabled={parsedPreview.filter((r) => r.valid).length === 0}
              onClick={() => {
                const validLines = parsedPreview.filter((r) => r.valid)
                if (!importBankId || validLines.length === 0) {
                  toast.error('Select a bank account and at least one valid row')
                  return
                }
                importStatementMutation.mutate({ accountId: importBankId, lines: validLines })
              }}
            >
              Import {parsedPreview.filter((r) => r.valid).length} Valid Row(s)
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <FormField label="Select CSV file" required>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => handleCsvFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-[#EEF2FF] file:text-[#4F46E5] file:font-semibold"
            />
          </FormField>

          {csvHeaders.length > 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  ['Date', colDate, setColDate],
                  ['Description', colDesc, setColDesc],
                  ['Debit (Dr)', colDebit, setColDebit],
                  ['Credit (Cr)', colCredit, setColCredit],
                ].map(([label, val, setter]: any) => (
                  <FormField key={label} label={label}>
                    <select value={val} onChange={(e) => setter(Number(e.target.value))} className={inputBaseClass}>
                      {csvHeaders.map((h, i) => (
                        <option key={i} value={i}>{h}</option>
                      ))}
                    </select>
                  </FormField>
                ))}
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-700 flex justify-between">
                  <span>Preview ({parsedPreview.length} rows)</span>
                  <span className="text-emerald-700">{parsedPreview.filter((r) => r.valid).length} valid</span>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {parsedPreview.slice(0, 30).map((r) => (
                    <div key={r.idx} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{r.description || '—'}</p>
                        <p className="text-slate-500">{r.transactionDate || 'Invalid date'}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="tabular-nums font-medium">
                          {r.credit > 0 ? `+${formatINR(r.credit)}` : `-${formatINR(r.debit)}`}
                        </span>
                        <StatusBadge status={r.valid ? 'ACTIVE' : 'INACTIVE'} label={r.valid ? 'Valid' : 'Invalid'} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </Drawer>
    </div>
  )
}
