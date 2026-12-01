import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { KeyRound, ShieldCheck, UserCheck, CheckCircle2 } from 'lucide-react'
import { api } from '../lib/api'
import { useAuthStore } from '../store/authStore'
import { resolveActivePortal } from '../lib/portals'
import { PageHeader, Card, Button, FormField, StatusBadge, inputBaseClass } from '../components/ui'

export function ProfilePage() {
  const user = useAuthStore((s) => s.user)
  const portal = resolveActivePortal(user?.roleCode)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [changed, setChanged] = useState(false)

  const { data: meData } = useQuery({
    queryKey: ['auth-me-profile'],
    queryFn: async () => (await api.get('/auth/me')).data.data,
  })

  const profile = meData || user
  const perms: string[] = Array.isArray(profile?.permissions) ? profile.permissions : []

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setChanged(false)
    if (!currentPassword || !newPassword) {
      setError('Current and new password are required.')
      return
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.')
      return
    }
    setSaving(true)
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setChanged(true)
      toast.success('Password updated successfully')
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || 'Failed to update password'
      setError(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Profile & Security"
        description="View your portal assignment, role permissions, and update your login password."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#193B2D] text-white font-semibold flex items-center justify-center text-base">
              {(profile?.name || 'U').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#252B27]">{profile?.name || 'User'}</h2>
              <p className="text-xs text-[#737A75]">{profile?.email}</p>
            </div>
            <div className="ml-auto">
              <StatusBadge status="ACTIVE" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E4E5DC] text-xs">
            <div>
              <span className="text-[#737A75] block">Role</span>
              <span className="font-semibold text-[#252B27] flex items-center gap-1 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#315C46]" />
                {profile?.roleName || profile?.roleCode}
              </span>
            </div>
            <div>
              <span className="text-[#737A75] block">Assigned Portal</span>
              <span className="font-semibold text-[#252B27] flex items-center gap-1 mt-0.5">
                <UserCheck className="w-3.5 h-3.5 text-[#315C46]" />
                {portal.name}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E4E5DC]">
            <p className="text-xs font-semibold text-[#252B27] mb-2">
              Effective Permissions ({perms.length})
            </p>
            <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
              {perms.map((p) => (
                <span
                  key={p}
                  className="px-2 py-0.5 rounded-full bg-[#EBEAE3] text-[#252B27] text-[11px] font-mono"
                >
                  {p}
                </span>
              ))}
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-2 mb-4">
            <KeyRound className="w-4 h-4 text-[#315C46]" />
            <h2 className="text-base font-semibold text-[#252B27]">Change Password</h2>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}
            {changed && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Password updated. Use your new password on next sign in.
              </div>
            )}
            <FormField label="Current Password" required>
              <input
                type="password"
                className={inputBaseClass}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Enter current password"
              />
            </FormField>
            <FormField label="New Password" required>
              <input
                type="password"
                className={inputBaseClass}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Minimum 6 characters"
              />
            </FormField>
            <FormField label="Confirm New Password" required>
              <input
                type="password"
                className={inputBaseClass}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Re-enter new password"
              />
            </FormField>
            <Button type="submit" disabled={saving}>
              {saving ? 'Updating…' : 'Update Password'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  )
}
