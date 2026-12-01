import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Eye, EyeOff, ShieldCheck, ArrowLeft, UserPlus } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { api } from '../lib/api'
import { getPortalHome } from '../lib/portals'
import { Button } from '../components/ui'

export function RegisterPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { setUser, setAccessToken } = useAuthStore()
  const navigate = useNavigate()

  useEffect(() => {
    document.title = 'Register Staff Account · SoleControl'
  }, [])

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
    if (!acceptedTerms) {
      setError('Please accept the store access policy to continue.')
      return
    }

    setLoading(true)
    try {
      const res = await api.post('/auth/register', {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        password,
      })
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
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col justify-between p-6 sm:p-10">
      <div className="max-w-md w-full mx-auto flex items-center justify-between">
        <div className="inline-flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <span className="text-lg font-semibold tracking-tight text-[#1D1D1F] block leading-none">SoleControl</span>
            <span className="text-[11px] text-[#6E6E73] font-medium">Footwear Retail ERP</span>
          </div>
        </div>
        <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F]">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Portals
        </Link>
      </div>

      <div className="max-w-md w-full mx-auto my-8 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-7 sm:p-8 space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
            Sales Counter Onboarding
          </p>
          <h1 className="text-xl font-semibold text-[#1D1D1F] tracking-tight">Create Staff Account</h1>
          <p className="text-xs text-[#6E6E73] mt-1">
            Self-registration provisions a standard <strong>Sales Executive</strong> account. Elevated roles (Accounts, Inventory, Management, Admin) must be assigned by an Administrator.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          {error && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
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
              className="w-full h-10 px-3.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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
                className="w-full h-10 px-3.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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
                className="w-full h-10 px-3.5 text-sm font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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
                  className="w-full h-10 pl-3.5 pr-9 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle password visibility"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="reg-confirm" className="block text-xs font-medium text-[#1D1D1F] mb-1">Confirm Password</label>
              <input
                id="reg-confirm"
                type={showPwd ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full h-10 px-3.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          <label className="flex items-start gap-2 text-xs text-[#6E6E73] pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>I acknowledge that all store transactions and POS bills are audited under my staff account.</span>
          </label>

          <Button type="submit" variant="primary" size="lg" loading={loading} icon={<UserPlus className="w-4 h-4" />} className="w-full justify-center">
            Create Sales Executive Account
          </Button>
        </form>

        <div className="pt-3 border-t border-slate-100 text-center text-xs text-[#6E6E73]">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-indigo-600 hover:text-indigo-700">
            Sign in
          </Link>
        </div>
      </div>

      <div className="text-center text-xs text-[#6E6E73]">SoleControl Footwear Retail ERP</div>
    </div>
  )
}
