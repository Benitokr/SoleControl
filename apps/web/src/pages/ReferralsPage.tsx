import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Gift, Plus, CheckCircle2, Award, Clock } from 'lucide-react'
import { api } from '../lib/api'
import { formatINR, formatDateIN, getApiErrorMessage } from '../lib/format'
import { useAuthStore } from '../store/authStore'
import {
  PageHeader, StatCard, DataTable, StatusBadge, Button, Drawer, FilterBar,
  FormField, ColumnDef, SearchableCombobox, inputBaseClass,
} from '../components/ui'

export function ReferralsPage() {
  const qc = useQueryClient()
  const canCreate = useAuthStore((s) => s.hasPermission('customers.create'))
  const canEdit = useAuthStore((s) => s.hasPermission('customers.edit'))

  const [statusFilter, setStatusFilter] = useState('ALL')
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editItem, setEditItem] = useState<any | null>(null)

  const [referrerCustomerId, setReferrerCustomerId] = useState('')
  const [referredName, setReferredName] = useState('')
  const [referredPhone, setReferredPhone] = useState('')
  const [referralCode, setReferralCode] = useState('')
  const [rewardPoints, setRewardPoints] = useState('100')
  const [rewardAmount, setRewardAmount] = useState('250')
  const [notes, setNotes] = useState('')

  const [editStatus, setEditStatus] = useState('CONVERTED')
  const [editRewardPoints, setEditRewardPoints] = useState('100')
  const [editRewardAmount, setEditRewardAmount] = useState('250')
  const [editNotes, setEditNotes] = useState('')

  const { data: listResp, isLoading, error, refetch } = useQuery({
    queryKey: ['customer-referrals', statusFilter, search, fromDate, toDate],
    queryFn: () =>
      api.get('/customers/referrals/list', {
        params: {
          status: statusFilter,
          search: search || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
      }).then((r) => r.data),
  })

  const { data: customers = [] } = useQuery({
    queryKey: ['customers-for-referrals'],
    queryFn: () => api.get('/customers', { params: { pageSize: 200 } }).then((r) => r.data?.data ?? []),
  })

  const referrals: any[] = listResp?.data ?? []
  const meta = listResp?.meta ?? { total: 0, pending: 0, converted: 0, rewarded: 0, totalRewardAmount: 0 }

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/customers/referrals', {
        referrerCustomerId,
        referredName: referredName.trim(),
        referredPhone: referredPhone.trim(),
        referralCode: referralCode.trim() || undefined,
        rewardPoints: Number(rewardPoints || 0),
        rewardAmount: Number(rewardAmount || 0),
        notes: notes.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Customer referral created')
      setShowCreate(false)
      setReferrerCustomerId('')
      setReferredName('')
      setReferredPhone('')
      setReferralCode('')
      setNotes('')
      qc.invalidateQueries({ queryKey: ['customer-referrals'] })
    },
    onError: (e) => toast.error(getApiErrorMessage(e, 'Failed to create referral')),
  })

  const updateMutation = useMutation({
    mutationFn: () =>
      api.put(`/customers/referrals/${editItem.id}`, {
        status: editStatus,
        rewardPoints: Number(editRewardPoints || 0),
        rewardAmount: Number(editRewardAmount || 0),
        notes: editNotes.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Referral updated')
      setEditItem(null)
      qc.invalidateQueries({ queryKey: ['customer-referrals'] })
      qc.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (e) => toast.error(getApiErrorMessage(e, 'Failed to update referral')),
  })

  const columns: ColumnDef<any>[] = [
    { id: 'code', header: 'Code', cell: (r) => <span className="font-mono text-xs font-semibold text-[#4F46E5]">{r.referral_code}</span> },
    {
      id: 'referrer',
      header: 'Referrer',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.referrer_name || '—'}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.referrer_phone || ''}</p>
        </div>
      ),
    },
    {
      id: 'referred',
      header: 'Referred Customer',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.referred_name}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.referred_phone}</p>
        </div>
      ),
    },
    {
      id: 'reward',
      header: 'Reward',
      align: 'right',
      cell: (r) => (
        <div className="text-right tabular-nums">
          <p className="font-medium text-slate-900">{formatINR(Number(r.reward_amount || 0))}</p>
          <p className="text-[11px] text-slate-500">{r.reward_points || 0} pts</p>
        </div>
      ),
    },
    { id: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
    { id: 'created', header: 'Created', cell: (r) => <span className="text-xs text-slate-500">{formatDateIN(r.created_at)}</span> },
    {
      id: 'actions',
      header: '',
      align: 'right',
      cell: (r) =>
        canEdit ? (
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation()
              setEditItem(r)
              setEditStatus(r.status === 'PENDING' ? 'CONVERTED' : r.status === 'CONVERTED' ? 'REWARDED' : r.status)
              setEditRewardPoints(String(r.reward_points ?? 100))
              setEditRewardAmount(String(r.reward_amount ?? 250))
              setEditNotes(r.notes || '')
            }}
          >
            Update
          </Button>
        ) : null,
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Referrals"
        description="Track customer-to-customer referrals, conversions, and loyalty reward payouts."
        breadcrumbs={[{ label: 'Sales' }, { label: 'Referrals' }]}
        primaryAction={
          canCreate ? (
            <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setShowCreate(true)}>
              New Referral
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Referrals" value={meta.total} icon={<Gift className="w-4 h-4" />} />
        <StatCard label="Pending" value={meta.pending} icon={<Clock className="w-4 h-4" />} />
        <StatCard label="Converted" value={meta.converted} icon={<CheckCircle2 className="w-4 h-4" />} />
        <StatCard label={`Rewarded Pool (${meta.rewarded})`} value={formatINR(meta.totalRewardAmount)} icon={<Award className="w-4 h-4" />} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search referral code, referrer, or referred phone…"
        />
        <div className="flex flex-wrap items-center gap-2">
          {['ALL', 'PENDING', 'CONVERTED', 'REWARDED', 'EXPIRED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${statusFilter === st ? 'bg-[#4F46E5] text-white' : 'bg-slate-100 text-slate-600'}`}
            >
              {st}
            </button>
          ))}
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8 px-2 text-xs border border-slate-200 rounded-lg" aria-label="From date" />
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8 px-2 text-xs border border-slate-200 rounded-lg" aria-label="To date" />
        </div>
      </div>

      <DataTable
        data={referrals}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        error={error}
        onRetry={() => refetch()}
        exportFilename="solecontrol-referrals"
        emptyTitle="No customer referrals yet"
        emptyDescription="Create a referral to track word-of-mouth footwear buyers and reward points."
      />

      <Drawer
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create Customer Referral"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={createMutation.isPending}
              onClick={() => {
                if (!/^\d{10}$/.test(referredPhone.trim())) {
                  toast.error('Enter a valid 10-digit mobile number.')
                  return
                }
                createMutation.mutate()
              }}
            >
              Create Referral
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Referring Customer" required>
            <SearchableCombobox
              options={customers.map((c: any) => ({ value: c.id, label: `${c.name} (${c.phone || 'No phone'})` }))}
              value={referrerCustomerId}
              onChange={setReferrerCustomerId}
              placeholder="Select existing customer…"
            />
          </FormField>
          <FormField label="Referred Person Name" required>
            <input type="text" value={referredName} onChange={(e) => setReferredName(e.target.value)} className={inputBaseClass} placeholder="e.g. Karthik Nair" />
          </FormField>
          <FormField label="Referred Phone" required>
            <input type="tel" inputMode="numeric" maxLength={10} value={referredPhone} onChange={(e) => setReferredPhone(e.target.value)} className={`${inputBaseClass} font-mono`} placeholder="10-digit mobile number" />
          </FormField>
          <FormField label="Referral Code (Optional)">
            <input type="text" value={referralCode} onChange={(e) => setReferralCode(e.target.value.toUpperCase())} className={`${inputBaseClass} font-mono`} placeholder="Auto-generated if blank" />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Reward Points">
              <input type="number" min={0} value={rewardPoints} onChange={(e) => setRewardPoints(e.target.value)} className={inputBaseClass} />
            </FormField>
            <FormField label="Reward Value (₹)">
              <input type="number" min={0} value={rewardAmount} onChange={(e) => setRewardAmount(e.target.value)} className={inputBaseClass} />
            </FormField>
          </div>
          <FormField label="Notes">
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputBaseClass} placeholder="Optional campaign or note" />
          </FormField>
        </div>
      </Drawer>

      <Drawer
        open={!!editItem}
        onClose={() => setEditItem(null)}
        title="Update Referral Lifecycle"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditItem(null)}>Cancel</Button>
            <Button variant="primary" loading={updateMutation.isPending} onClick={() => updateMutation.mutate()}>
              Save Changes
            </Button>
          </>
        }
      >
        {editItem && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <p><span className="text-slate-500">Code:</span> <span className="font-mono font-semibold">{editItem.referral_code}</span></p>
              <p><span className="text-slate-500">Referrer:</span> {editItem.referrer_name}</p>
              <p><span className="text-slate-500">Referred:</span> {editItem.referred_name} ({editItem.referred_phone})</p>
            </div>
            <FormField label="Status">
              <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className={inputBaseClass}>
                <option value="PENDING">PENDING</option>
                <option value="CONVERTED">CONVERTED</option>
                <option value="REWARDED">REWARDED (Credits loyalty points)</option>
                <option value="EXPIRED">EXPIRED</option>
              </select>
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Reward Points">
                <input type="number" min={0} value={editRewardPoints} onChange={(e) => setEditRewardPoints(e.target.value)} className={inputBaseClass} />
              </FormField>
              <FormField label="Reward Value (₹)">
                <input type="number" min={0} value={editRewardAmount} onChange={(e) => setEditRewardAmount(e.target.value)} className={inputBaseClass} />
              </FormField>
            </div>
            <FormField label="Notes">
              <input type="text" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} className={inputBaseClass} />
            </FormField>
          </div>
        )}
      </Drawer>
    </div>
  )
}
