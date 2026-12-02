import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart3, ArrowLeft, FileSpreadsheet, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '../lib/api'
import { formatINR, toISODate, getApiErrorMessage } from '../lib/format'
import { PageHeader, DataTable, DatePicker, FormField, Button, ColumnDef } from '../components/ui'

const REPORT_CATALOG = [
  { id: 'sales-summary', category: 'Sales', title: 'Daily Sales & Margin Report', desc: 'Invoice totals, payment split, and collection status by date.', endpoint: '/reports/sales', dateFiltered: true },
  { id: 'stock-valuation', category: 'Inventory', title: 'Stock Valuation Report', desc: 'On-hand pairs, cost price, and retail MRP by SKU/size/colour.', endpoint: '/reports/inventory', dateFiltered: false },
  { id: 'ageing-report', category: 'Inventory', title: 'Stock Ageing Report', desc: 'Slow-moving footwear variants ordered by earliest inward date.', endpoint: '/reports/ageing', dateFiltered: false },
  { id: 'purchase-register', category: 'Purchase', title: 'Purchase Bill Register', desc: 'Supplier bills with Class A GST vs Class B breakdown.', endpoint: '/reports/purchases', dateFiltered: true },
  { id: 'expenses-report', category: 'Finance', title: 'Operating Expenses Report', desc: 'Showroom rent, utilities, salaries, freight, and miscellaneous expenses.', endpoint: '/reports/expenses', dateFiltered: true },
  { id: 'trial-balance', category: 'Finance', title: 'Trial Balance', desc: 'Posted debit and credit totals across the Chart of Accounts.', endpoint: '/reports/trial-balance', dateFiltered: false },
  { id: 'gst-summary', category: 'GST', title: 'HSN & GST Summary', desc: 'Taxable turnover and CGST/SGST liability (Class A only).', endpoint: '/reports/gst', dateFiltered: false },
  { id: 'customer-spend', category: 'Customer', title: 'Customer Spend & Credit', desc: 'Top repeat customers, credit limits, and outstanding dues.', endpoint: '/reports/customer-dues', dateFiltered: false },
]

export function ReportsPage() {
  const [activeReport, setActiveReport] = useState<typeof REPORT_CATALOG[0] | null>(null)
  const [fromDate, setFromDate] = useState(toISODate(new Date(Date.now() - 30 * 86400000)))
  const [toDate, setToDate] = useState(toISODate(new Date()))
  const [exportingFormat, setExportingFormat] = useState<'xlsx' | 'pdf' | null>(null)

  const handleExport = async (format: 'xlsx' | 'pdf') => {
    if (!activeReport) return
    setExportingFormat(format)
    try {
      const qs = activeReport.dateFiltered
        ? `&startDate=${encodeURIComponent(fromDate)}&endDate=${encodeURIComponent(toDate)}`
        : ''
      const res = await api.get(`/reports/${activeReport.id}/export?format=${format}${qs}`, {
        responseType: 'blob',
      })
      const blob = new Blob([res.data], {
        type:
          format === 'xlsx'
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : 'application/pdf',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `solecontrol-${activeReport.id}.${format}`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success(`Exported ${format.toUpperCase()} report`)
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Failed to export ${format.toUpperCase()}`))
    } finally {
      setExportingFormat(null)
    }
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['report-data', activeReport?.id, activeReport?.dateFiltered ? fromDate : 'all', activeReport?.dateFiltered ? toDate : 'all'],
    enabled: !!activeReport,
    queryFn: () => {
      const qs = activeReport?.dateFiltered
        ? `?startDate=${encodeURIComponent(fromDate)}&endDate=${encodeURIComponent(toDate)}`
        : ''
      return api.get(`${activeReport!.endpoint}${qs}`).then((r) => r.data?.data ?? [])
    },
  })

  if (activeReport) {
    const rows: any[] = Array.isArray(data) ? data : []
    const currencyKeys = ['amount', 'price', 'cost', 'mrp', 'value', 'debit', 'credit', 'balance', 'due', 'total']
    const cols: ColumnDef<any>[] =
      rows.length > 0
        ? Object.keys(rows[0]).map((k) => {
            const lower = k.toLowerCase()
            const isCurrency = currencyKeys.some((ck) => lower.includes(ck)) && !lower.includes('qty') && !lower.includes('count')
            return {
              id: k,
              header: k.replace(/_/g, ' '),
              align: isCurrency || lower === 'qty' ? 'right' : 'left',
              cell: (r) => {
                const v = r[k]
                if (typeof v === 'object' && v !== null) return v.name || JSON.stringify(v)
                if (isCurrency) {
                  const num = Number(v ?? 0)
                  return <span className="tabular-nums">{formatINR(Number.isFinite(num) ? num : 0)}</span>
                }
                if (v === null || v === undefined || v === '') return '—'
                return String(v)
              },
            }
          })
        : [{ id: 'empty', header: 'Record', cell: () => '—' }]

    return (
      <div className="space-y-5">
        <PageHeader
          title={activeReport.title}
          description={activeReport.desc}
          secondaryActions={
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                icon={<FileSpreadsheet className="w-4 h-4" />}
                loading={exportingFormat === 'xlsx'}
                onClick={() => handleExport('xlsx')}
              >
                Export XLSX
              </Button>
              <Button
                variant="outline"
                icon={<FileText className="w-4 h-4" />}
                loading={exportingFormat === 'pdf'}
                onClick={() => handleExport('pdf')}
              >
                Export PDF
              </Button>
              <Button variant="outline" icon={<ArrowLeft className="w-4 h-4" />} onClick={() => setActiveReport(null)}>
                All Reports
              </Button>
            </div>
          }
        />

        <div className="bg-white rounded-lg border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 max-w-lg gap-3">
          <FormField label="From date">
            <DatePicker value={fromDate} onChange={setFromDate} />
          </FormField>
          <FormField label="To date">
            <DatePicker value={toDate} onChange={setToDate} />
          </FormField>
        </div>

        <DataTable
          data={rows}
          columns={cols}
          getRowId={(r, i) => r.id || String(i)}
          isLoading={isLoading}
          error={error}
          onRetry={refetch}
          exportFilename={`report-${activeReport.id}`}
        />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Exports"
        description="Run operational, inventory, GST, and financial reports with CSV export."
        breadcrumbs={[{ label: 'Reports' }, { label: 'Reports & Exports' }]}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {REPORT_CATALOG.map((rep) => (
          <button
            key={rep.id}
            type="button"
            onClick={() => setActiveReport(rep)}
            className="text-left bg-white rounded-lg border border-slate-200 hover:border-indigo-500 p-5 space-y-2 transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                {rep.category}
              </span>
              <BarChart3 className="w-4 h-4 text-slate-400" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">{rep.title}</h3>
            <p className="text-xs text-slate-500 leading-relaxed">{rep.desc}</p>
          </button>
        ))}
      </div>
    </div>
  )
}
