import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Building2, Users, ShieldCheck, Database } from 'lucide-react'
import { api } from '../../lib/api'
import { PageHeader, StatCard, Button } from '../../components/ui'

export function AdminPortalDashboardPage() {
  const navigate = useNavigate()

  const { data: usersData = [] } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get('/users').then((r) => r.data?.data ?? []),
  })

  const { data: rolesData = [] } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api.get('/roles').then((r) => r.data?.data ?? []),
  })

  const { data: storesData = [] } = useQuery({
    queryKey: ['company-stores'],
    queryFn: () => api.get('/company/stores').then((r) => r.data?.data ?? []),
  })

  const users: any[] = Array.isArray(usersData) ? usersData : []
  const roles: any[] = Array.isArray(rolesData) ? rolesData : []
  const stores: any[] = Array.isArray(storesData) ? storesData : []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administrator Portal"
        description="Company configuration, stores, staff access, roles, and operational oversight."
        breadcrumbs={[{ label: 'Administrator Portal' }, { label: 'Dashboard' }]}
        primaryAction={
          <Button variant="primary" icon={<Users className="w-4 h-4" />} onClick={() => navigate('/users')}>
            Manage Users
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Active stores" value={stores.length} icon={<Building2 className="w-4 h-4" />} tone="teal" />
        <StatCard label="Staff accounts" value={users.length} icon={<Users className="w-4 h-4" />} tone="success" />
        <StatCard label="Configured roles" value={roles.length} icon={<ShieldCheck className="w-4 h-4" />} />
        <StatCard label="Master setup" value="Ready" icon={<Database className="w-4 h-4" />} />
      </div>

      <div className="bg-white rounded-xl border border-[#E4E5DC] p-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Company & Stores', to: '/company' },
          { label: 'Users', to: '/users' },
          { label: 'Roles & Permissions', to: '/roles' },
          { label: 'Footwear Masters', to: '/masters' },
        ].map((item) => (
          <Button key={item.to} variant="outline" onClick={() => navigate(item.to)}>
            {item.label}
          </Button>
        ))}
      </div>
    </div>
  )
}
