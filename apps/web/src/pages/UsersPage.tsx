import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Users, Plus, KeyRound, UserX, UserCheck, ExternalLink } from 'lucide-react'
import { api } from '../lib/api'
import { formatDateTimeIN, getApiErrorMessage } from '../lib/format'
import {
  PageHeader, FilterBar, DataTable, StatusBadge, Button, Drawer,
  ConfirmDialog, FormField, SearchableCombobox, ColumnDef, inputBaseClass,
} from '../components/ui'

const ROLE_DESCRIPTIONS: Record<string, string> = {
  SUPER_ADMIN: 'Full system access including security settings, accounting, and role management.',
  ADMINISTRATOR: 'Legacy role mapped to the Management Portal.',
  MANAGEMENT: 'Executive access to dashboards, reports, insights, approvals, and audit logs.',
  SALES_EXECUTIVE: 'Operates POS billing, barcode scan, stock lookup, customer CRM, and returns.',
  ACCOUNTS_USER: 'Manages journals, vendor payments, bank reconciliation, cheques, and GST registers.',
  INVENTORY_USER: 'Manages warehouse stock, GRN receiving, racks, barcodes, transfers, and audits.',
}

const PORTAL_LOGIN_MAP: Record<string, { label: string; path: string }> = {
  SUPER_ADMIN: { label: 'Super Admin Portal', path: '/login/super-admin' },
  INVENTORY_USER: { label: 'Inventory Portal', path: '/login/inventory' },
  ACCOUNTS_USER: { label: 'Accounts Portal', path: '/login/accounts' },
  MANAGEMENT: { label: 'Management Portal', path: '/login/management' },
  ADMINISTRATOR: { label: 'Management Portal (Legacy)', path: '/login/management' },
  SALES_EXECUTIVE: { label: 'Sales Executive Portal', path: '/login/sales' },
}

function isUserActive(u: any): boolean {
  if (u?.status) return String(u.status).toUpperCase() === 'ACTIVE'
  return u?.isActive !== false && u?.is_active !== false
}

export function UsersPage() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  const [showDrawer, setShowDrawer] = useState(false)
  const [editingUser, setEditingUser] = useState<any | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [roleId, setRoleId] = useState('')
  const [password, setPassword] = useState('')
  const [resetPwdValue, setResetPwdValue] = useState('')

  const [confirmDeactivate, setConfirmDeactivate] = useState<any | null>(null)

  const { data: usersData, isLoading, error, refetch } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get('/users').then((r) => r.data?.data ?? []),
  })

  const { data: rolesData } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api.get('/roles').then((r) => r.data?.data ?? []),
  })

  const users: any[] = Array.isArray(usersData) ? usersData : []
  const roles: any[] = Array.isArray(rolesData) ? rolesData : []
  const assignableRoles = useMemo(
    () => roles.filter((r) => String(r.code || '').toUpperCase() !== 'ADMINISTRATOR'),
    [roles]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter((u) => {
      const active = isUserActive(u)
      if (statusFilter === 'ACTIVE' && !active) return false
      if (statusFilter === 'INACTIVE' && active) return false
      if (!q) return true
      return (
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q)
      )
    })
  }, [users, search, statusFilter])

  const selectedRoleObj = roles.find((r) => r.id === roleId)
  const roleCode = String(selectedRoleObj?.code || '').toUpperCase()
  const portalTarget = PORTAL_LOGIN_MAP[roleCode]

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editingUser) {
        return api.put(`/users/${editingUser.id}`, {
          name: name.trim(),
          phone: phone.trim() || undefined,
          roleId: roleId || undefined,
        })
      }
      return api.post('/users', {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        roleId: roleId || assignableRoles[0]?.id || roles[0]?.id,
        password: password.trim() || 'Welcome@123',
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] })
      toast.success(editingUser ? 'User updated' : 'User created for portal access')
      setShowDrawer(false)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to save user')),
  })

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => api.post(`/users/${id}/deactivate`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] })
      toast.success('User deactivated')
      setConfirmDeactivate(null)
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to deactivate user')),
  })

  const reactivateMutation = useMutation({
    mutationFn: (id: string) => api.post(`/users/${id}/reactivate`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] })
      toast.success('User reactivated')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to reactivate user')),
  })

  const resetPasswordMutation = useMutation({
    mutationFn: ({ id, newPassword }: { id: string; newPassword: string }) =>
      api.post(`/users/${id}/reset-password`, { newPassword }),
    onSuccess: () => {
      toast.success('Password reset successfully; user must change it at next login')
      setResetPwdValue('')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Failed to reset password')),
  })

  const openAdd = () => {
    setEditingUser(null)
    setName('')
    setEmail('')
    setPhone('')
    setRoleId(assignableRoles[0]?.id || roles[0]?.id || '')
    setPassword('')
    setResetPwdValue('')
    setShowDrawer(true)
  }

  const openEdit = (u: any) => {
    setEditingUser(u)
    setName(u.name || '')
    setEmail(u.email || '')
    setPhone(u.phone || '')
    setRoleId(u.roleId || u.role_id || u.role?.id || '')
    setPassword('')
    setResetPwdValue('')
    setShowDrawer(true)
  }

  const columns: ColumnDef<any>[] = [
    {
      id: 'name',
      header: 'User',
      sortable: true,
      accessor: (r) => r.name || '',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.name}</p>
          <p className="text-xs text-slate-500">{r.email}</p>
        </div>
      ),
    },
    {
      id: 'role',
      header: 'Role & Portal Login',
      sortable: true,
      accessor: (r) => r.role?.name || r.roleName || r.role_name || '',
      cell: (r) => {
        const code = String(r.role?.code || '').toUpperCase()
        const portal = PORTAL_LOGIN_MAP[code]
        return (
          <div className="space-y-0.5">
            <span className="text-xs font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded inline-block">
              {r.role?.name || r.roleName || r.role_name || 'Staff'}
            </span>
            {portal && (
              <p className="text-[11px] font-mono text-indigo-600">{portal.path}</p>
            )}
          </div>
        )
      },
    },
    {
      id: 'lastLogin',
      header: 'Last login',
      cell: (r) => (
        <span className="text-xs text-slate-500 tabular-nums">
          {formatDateTimeIN(r.lastLoginAt || r.last_login_at)}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (r) => (
        <StatusBadge status={isUserActive(r) ? 'ACTIVE' : 'INACTIVE'} />
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (r) => {
        const active = isUserActive(r)
        return (
          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button size="sm" variant="outline" onClick={() => openEdit(r)}>
              Edit
            </Button>
            {active ? (
              r.role?.code !== 'SUPER_ADMIN' && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmDeactivate(r)}
                  title="Deactivate user"
                  icon={<UserX className="w-3.5 h-3.5 text-red-600" />}
                />
              )
            ) : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => reactivateMutation.mutate(r.id)}
                title="Reactivate user"
                icon={<UserCheck className="w-3.5 h-3.5 text-emerald-600" />}
              />
            )}
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users & Personnel"
        description="Manage staff accounts, assigned roles, and account status."
        breadcrumbs={[{ label: 'Administration' }, { label: 'Users' }]}
        primaryAction={
          <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={openAdd}>
            Add User
          </Button>
        }
      />

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by name or email…"
        chips={[
          { key: 'ALL', label: 'All', count: users.length },
          {
            key: 'ACTIVE',
            label: 'Active',
            count: users.filter((u) => isUserActive(u)).length,
          },
          {
            key: 'INACTIVE',
            label: 'Inactive',
            count: users.filter((u) => !isUserActive(u)).length,
          },
        ]}
        activeChip={statusFilter}
        onChipChange={setStatusFilter}
        onReset={() => {
          setSearch('')
          setStatusFilter('ALL')
        }}
      />

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r, i) => r.id || r.email || String(i)}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        onRowClick={openEdit}
        exportFilename="solecontrol-users"
        emptyIcon={<Users className="w-6 h-6" />}
        emptyTitle="No users found"
        emptyDescription="Add staff members and assign their store role."
      />

      <Drawer
        open={showDrawer}
        onClose={() => setShowDrawer(false)}
        title={editingUser ? `Edit ${editingUser.name}` : 'Add Staff User'}
        subtitle="Assign role and login credentials."
        isDirty={Boolean(name || email)}
        footer={
          <>
            <Button variant="outline" onClick={() => setShowDrawer(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={saveMutation.isPending}
              onClick={() => {
                if (!name.trim() || (!editingUser && !email.trim())) {
                  toast.error('Name and email are required')
                  return
                }
                if (!editingUser && password.trim() && password.trim().length < 8) {
                  toast.error('Initial password must be at least 8 characters')
                  return
                }
                if (phone.trim() && !/^\d{10}$/.test(phone.trim())) {
                  toast.error('Enter a valid 10-digit mobile number.')
                  return
                }
                saveMutation.mutate()
              }}
            >
              {editingUser ? 'Save Changes' : 'Create User'}
            </Button>
          </>
        }
      >
        <FormField label="Full name" required>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Priya Sharma"
            className={inputBaseClass}
          />
        </FormField>

        <FormField label="Email address" required>
          <input
            type="email"
            disabled={!!editingUser}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="priya@solecontrol.local"
            className={inputBaseClass}
          />
        </FormField>

        <FormField label="Mobile number">
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="9876543210"
            className={`${inputBaseClass} font-mono`}
          />
        </FormField>

        <FormField
          label="Role & Portal Access"
          required
          helperText={ROLE_DESCRIPTIONS[roleCode] || 'Select the portal role for this user.'}
        >
          <SearchableCombobox
            options={(editingUser ? roles : assignableRoles).map((r) => {
              const p = PORTAL_LOGIN_MAP[String(r.code || '').toUpperCase()]
              return {
                value: r.id,
                label: r.name,
                sublabel: p ? `${r.code} · ${p.path}` : r.code,
              }
            })}
            value={roleId}
            onChange={setRoleId}
            placeholder="Select role…"
          />
        </FormField>

        {portalTarget && (
          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/70 flex items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-semibold text-indigo-950">{portalTarget.label}</p>
              <p className="text-indigo-700 font-mono text-[11px]">{portalTarget.path}</p>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          </div>
        )}

        {!editingUser && (
          <FormField
            label="Initial password"
            helperText="Minimum 8 characters (defaults to Welcome@123 if left blank). User must change it on first login."
          >
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className={inputBaseClass}
            />
          </FormField>
        )}

        {editingUser && (
          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <FormField label="Reset Password" helperText="Set a temporary password (min 6 characters).">
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={resetPwdValue}
                  onChange={(e) => setResetPwdValue(e.target.value)}
                  placeholder="Enter new temporary password"
                  className={inputBaseClass}
                />
                <Button
                  variant="outline"
                  size="sm"
                  loading={resetPasswordMutation.isPending}
                  icon={<KeyRound className="w-3.5 h-3.5" />}
                  onClick={() => {
                    if (resetPwdValue.trim().length < 6) {
                      toast.error('New password must be at least 6 characters')
                      return
                    }
                    resetPasswordMutation.mutate({ id: editingUser.id, newPassword: resetPwdValue.trim() })
                  }}
                >
                  Reset
                </Button>
              </div>
            </FormField>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!confirmDeactivate}
        onClose={() => setConfirmDeactivate(null)}
        onConfirm={() => confirmDeactivate && deactivateMutation.mutate(confirmDeactivate.id)}
        title={`Deactivate ${confirmDeactivate?.name}?`}
        description="Deactivated users cannot sign in, but their historical invoices and audit records remain intact."
        confirmLabel="Deactivate User"
        variant="danger"
        loading={deactivateMutation.isPending}
      />
    </div>
  )
}
