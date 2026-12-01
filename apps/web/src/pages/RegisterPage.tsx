import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Eye, EyeOff, ShieldCheck, ArrowLeft, UserPlus } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { api } from '../lib/api'
import { getPortalHome } from '../lib/portals'
import { Button } from '../components/ui'

export function RegisterPage({ mode = 'sales' }: { mode?: 'sales' | 'admin' }) {
  const isAdminMode = mode === 'admin'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [authorizerEmail, setAuthorizerEmail] = useState('')
  const [authorizerPassword, setAuthorizerPassword] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { setUser, setAccessToken } = useAuthStore()
  const navigate = useNavigate()

  useEffect(() => {
    document.title = isAdminMode
      ? 'Register Super Admin · SoleControl'
      : 'Register Sales Executive · SoleControl'
  }, [isAdminMode])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    const cleanName = name.trim()
    const cleanEmail = email.trim().toLowerCase()
    const cleanPhone = phone.trim()

    if (cleanName.length < 2) {
      setError('Full name must be at least 2 characters.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter a valid email address.')
      return
    }
    const digits = cleanPhone.replace(/\D/g, '')
    if (/[a-zA-Z]/.test(cleanPhone) || digits.length < 10 || digits.length > 15) {
      setError('Phone number must contain 10–15 digits and no letters.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    if (isAdminMode && (!authorizerEmail.trim() || !authorizerPassword)) {
      setError('Existing Super Admin credentials are required to authorize a new Super Admin.')
      return
    }
    if (!acceptedTerms) {
      setError('Please accept the store access policy to continue.')
      return
    }

    setLoading(true)
    try {
      const endpoint = isAdminMode ? '/auth/register-admin' : '/auth/register'
      const payload = isAdminMode
        ? {
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            password,
            authorizerEmail: authorizerEmail.trim().toLowerCase(),
            authorizerPassword,
          }
        : {
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            password,
          }
      const res = await api.post(endpoint, payload)
      const { accessToken, user } = res.data.data
      setAccessToken(accessToken)
      setUser(user)
      navigate(getPortalHome(user?.roleCode))
    } catch (err: any) {
      setError(err.response?.data?.error?.message || 'Registration failed. Please check your details.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#F5F5F7] text-[#1D1D1F] flex flex-col justify-between p-6 sm:p-10">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-indigo-200/35 blur-3xl" />
        <div className="absolute bottom-0 -right-24 w-[420px] h-[420px] rounded-full bg-sky-200/30 blur-3xl" />
      </div>

      <header className="relative z-10 max-w-4xl w-full mx-auto flex items-center justify-between">
        <div className="inline-flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <span className="text-lg font-semibold tracking-tight text-[#1D1D1F] block leading-none">SoleControl</span>
            <span className="text-[11px] text-[#6E6E73] font-medium">Footwear Retail ERP</span>
          </div>
        </div>
        <Link
          to={isAdminMode ? '/login/super-admin' : '/login/sales'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white/75 backdrop-blur-md border border-white/70 text-[#6E6E73] hover:text-[#1D1D1F] shadow-sm transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {isAdminMode ? 'Super Admin Sign In' : 'Sales Portal Sign In'}
        </Link>
      </header>

      <main className="relative z-10 max-w-4xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden bg-white/80 backdrop-blur-xl border border-white/80 ring-1 ring-slate-200/60 shadow-[0_16px_48px_rgba(15,23,42,0.08)]">
        <aside className="lg:col-span-5 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white p-7 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-white/10 text-indigo-200 border border-white/15">
              <UserPlus className="w-3 h-3" />
              {isAdminMode ? 'Super Admin Onboarding' : 'Sales Executive Onboarding'}
            </span>
            <h1 className="text-2xl font-semibold tracking-tight leading-snug">
              {isAdminMode ? 'Provision a Super Admin Account' : 'Join the Store Floor & POS Workspace'}
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              {isAdminMode ? (
                <>
                  Creates an authorized <strong className="text-white">Super Admin</strong> account with full system, user, and ERP control. Existing Super Admin credentials are required to approve registration.
                </>
              ) : (
                <>
                  Self-registration creates a verified <strong className="text-white">Sales Executive</strong> account scoped strictly to store floor operations.
                </>
              )}
            </p>
          </div>

          <div className="space-y-2.5 text-xs text-slate-200">
            <div className="p-3 rounded-xl bg-white/5 border border-white/10">
              <p className="font-semibold text-white">{isAdminMode ? 'Authorization Required' : 'What you get'}</p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {isAdminMode
                  ? 'Every Super Admin registration is verified server-side against an active Super Admin and recorded in the audit log.'
                  : 'Barcode scanner, size/colour stock lookup, rack finder, cart & POS billing, and personal sales history.'}
              </p>
            </div>
            <p className="text-[11px] text-slate-400">
              {isAdminMode
                ? 'Need Inventory, Accounts, Management, or Sales staff accounts? Provision them inside Administration → Users.'
                : 'Need Inventory, Accounts, Management, or Super Admin access? Ask your Super Admin to provision your role.'}
            </p>
          </div>
        </aside>

        <section className="lg:col-span-7 p-7 sm:p-8 space-y-5">
          <div>
            <h2 className="text-xl font-semibold text-[#1D1D1F] tracking-tight">
              {isAdminMode ? 'Create Super Admin Account' : 'Create Sales Executive Account'}
            </h2>
            <p className="text-xs text-[#6E6E73] mt-1">
              Enter your store details to activate your POS &amp; floor lookup credentials.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {error && (
              <div role="alert" className="p-3 rounded-xl bg-red-50/90 border border-red-200 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="reg-name" className="block text-xs font-medium text-[#1D1D1F] mb-1">Full Name</label>
              <input
                id="reg-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Arun Kumar"
                className="w-full h-10 px-3.5 text-sm bg-white/90 border border-slate-200/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-email" className="block text-xs font-medium text-[#1D1D1F] mb-1">Email</label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="arun@solecontrol.local"
                  className="w-full h-10 px-3.5 text-sm bg-white/90 border border-slate-200/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="reg-phone" className="block text-xs font-medium text-[#1D1D1F] mb-1">Phone Number</label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full h-10 px-3.5 text-sm font-mono bg-white/90 border border-slate-200/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-pass" className="block text-xs font-medium text-[#1D1D1F] mb-1">Password</label>
                <div className="relative">
                  <input
                    id="reg-pass"
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full h-10 pl-3.5 pr-9 text-sm bg-white/90 border border-slate-200/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="reg-confirm" className="block text-xs font-medium text-[#1D1D1F] mb-1">Confirm Password</label>
                <div className="relative">
                  <input
                    id="reg-confirm"
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full h-10 pl-3.5 pr-9 text-sm bg-white/90 border border-slate-200/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

          {isAdminMode && (
            <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                Authorizing Super Admin
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-auth-email" className="block text-xs font-medium text-[#1D1D1F] mb-1">Admin Email</label>
                  <input
                    id="reg-auth-email"
                    type="email"
                    required
                    value={authorizerEmail}
                    onChange={(e) => setAuthorizerEmail(e.target.value)}
                    placeholder="superadmin@fortyv.local"
                    className="w-full h-10 px-3.5 text-sm bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label htmlFor="reg-auth-pass" className="block text-xs font-medium text-[#1D1D1F] mb-1">Admin Password</label>
                  <input
                    id="reg-auth-pass"
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={authorizerPassword}
                    onChange={(e) => setAuthorizerPassword(e.target.value)}
                    placeholder="Authorizer password"
                    className="w-full h-10 px-3.5 text-sm bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>
          )}

          <label className="flex items-start gap-2 text-xs text-[#6E6E73] pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>I acknowledge that all store transactions and administrative actions are audited under my account.</span>
          </label>

          <Button type="submit" variant="primary" size="lg" loading={loading} icon={<UserPlus className="w-4 h-4" />} className="w-full justify-center">
            {isAdminMode ? 'Create Super Admin Account' : 'Create Sales Executive Account'}
          </Button>
          </form>

          <div className="pt-3 border-t border-slate-200/70 text-center text-xs text-[#6E6E73]">
            {isAdminMode ? 'Already have a Super Admin account?' : 'Already have a Sales Executive account?'}{' '}
            <Link to={isAdminMode ? '/login/super-admin' : '/login/sales'} className="font-medium text-indigo-600 hover:text-indigo-700">
              {isAdminMode ? 'Sign in to Super Admin Portal' : 'Sign in to Sales Portal'}
            </Link>
          </div>
        </section>
      </main>

      <footer className="relative z-10 text-center text-xs text-[#6E6E73]">SoleControl Footwear Retail ERP</footer>
    </div>
  )
}
