import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  Eye, EyeOff, ShieldCheck, ArrowRight, ArrowLeft, ShoppingBag, Boxes,
  BookOpen, BarChart3, Crown, UserPlus, Lock,
} from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { api } from '../lib/api'
import { getPortalHome } from '../lib/portals'
import { Button } from '../components/ui'

export type PortalKey = 'superadmin' | 'management' | 'sales' | 'inventory' | 'accounts'

interface PortalMeta {
  key: PortalKey
  slug: string
  name: string
  roleLabel: string
  description: string
  icon: React.ReactNode
}

const PORTAL_LIST: PortalMeta[] = [
  {
    key: 'superadmin',
    slug: 'super-admin',
    name: 'Super Admin Portal',
    roleLabel: 'Full System & Business Administration',
    description: 'Company setup, footwear masters, users, roles, permissions, integrations, and full ERP control.',
    icon: <Crown className="w-5 h-5" strokeWidth={1.6} />,
  },
  {
    key: 'inventory',
    slug: 'inventory',
    name: 'Inventory Portal',
    roleLabel: 'Warehouse & Stock Control',
    description: 'Size-run stock, inward receiving, rack mapping, barcodes, transfers, and ageing.',
    icon: <Boxes className="w-5 h-5" strokeWidth={1.6} />,
  },
  {
    key: 'accounts',
    slug: 'accounts',
    name: 'Accounts Portal',
    roleLabel: 'Finance & GST Compliance',
    description: 'Ledgers, expenses, cheques, vendor payables, bank reconciliation, and GSTR-1/2/3B.',
    icon: <BookOpen className="w-5 h-5" strokeWidth={1.6} />,
  },
  {
    key: 'management',
    slug: 'management',
    name: 'Management Portal',
    roleLabel: 'Executive Oversight',
    description: 'Store KPIs, margin insights, discount approval queue, reports, and audit trails.',
    icon: <BarChart3 className="w-5 h-5" strokeWidth={1.6} />,
  },
  {
    key: 'sales',
    slug: 'sales',
    name: 'Sales Executive Portal',
    roleLabel: 'Counter & Floor Sales',
    description: 'POS billing, mobile barcode lookup, returns, exchanges, and customer follow-ups.',
    icon: <ShoppingBag className="w-5 h-5" strokeWidth={1.6} />,
  },
]

function BrandMark() {
  return (
    <div className="inline-flex items-center gap-2.5">
      <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
        <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
      </div>
      <div>
        <span className="text-lg font-semibold tracking-tight text-[#1D1D1F] block leading-none">SoleControl</span>
        <span className="text-[11px] text-[#6E6E73] font-medium">Footwear Retail ERP</span>
      </div>
    </div>
  )
}

export function LoginPage({ portal }: { portal?: PortalKey }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { setUser, setAccessToken, logout } = useAuthStore()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const activePortal = PORTAL_LIST.find((p) => p.key === portal)

  useEffect(() => {
    document.title = activePortal ? `${activePortal.name} · SoleControl` : 'Select Portal · SoleControl'
    setError('')
  }, [activePortal])

  // Portal selection landing page at /login and /retail/login
  if (!activePortal) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-[#F5F5F7] text-[#1D1D1F] flex flex-col justify-between p-6 sm:p-10">
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-indigo-200/35 blur-3xl" />
          <div className="absolute top-1/3 -right-24 w-[420px] h-[420px] rounded-full bg-sky-200/30 blur-3xl" />
          <div className="absolute -bottom-32 left-1/3 w-[460px] h-[460px] rounded-full bg-slate-200/50 blur-3xl" />
        </div>

        <header className="relative z-10 max-w-5xl w-full mx-auto flex items-center justify-between">
          <BrandMark />
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-white/75 backdrop-blur-md border border-white/70 text-[#6E6E73] shadow-sm">
            <Lock className="w-3.5 h-3.5 text-indigo-600" />
            Role-Verified Access
          </span>
        </header>

        <main className="relative z-10 max-w-5xl w-full mx-auto my-10 space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-indigo-600">
              Role-Based Workspace Access
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1D1F]">
              Choose your SoleControl portal
            </h1>
            <p className="text-sm text-[#6E6E73]">
              Select your assigned operational portal to sign in. Every session is verified server-side against your role permissions.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PORTAL_LIST.map((p) => (
              <Link
                key={p.key}
                to={`/login/${p.slug}`}
                className="group bg-white/75 backdrop-blur-xl rounded-2xl border border-white/80 ring-1 ring-slate-200/60 p-5 shadow-[0_6px_24px_rgba(15,23,42,0.05)] hover:bg-white/90 hover:shadow-[0_12px_32px_rgba(79,70,229,0.10)] hover:ring-indigo-300/80 transition-all duration-200 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-indigo-50/90 text-indigo-600 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                      {p.icon}
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[#1D1D1F]">{p.name}</h2>
                    <p className="text-[11px] font-medium text-indigo-600 mt-0.5">{p.roleLabel}</p>
                  </div>
                  <p className="text-xs text-[#6E6E73] leading-relaxed">{p.description}</p>
                </div>
                <div className="pt-2.5 border-t border-slate-200/60 text-[11px] font-medium text-slate-500 group-hover:text-indigo-600 flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Sign in to {p.slug}
                </div>
              </Link>
            ))}
          </div>
        </main>

        <footer className="max-w-5xl w-full mx-auto text-center text-xs text-[#6E6E73]">
          SoleControl Footwear Retail ERP · Protected by role-based access control
        </footer>
      </div>
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanEmail = email.trim()
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.')
      return
    }
    if (!password) {
      setError('Please enter your password.')
      return
    }
    setLoading(true)
    setError('')
    logout()
    queryClient.clear()

    try {
      const res = await api.post('/auth/login', {
        email: cleanEmail,
        password,
        portal: activePortal.key,
      })
      const { accessToken, user } = res.data.data
      setAccessToken(accessToken)
      setUser(user)
      navigate(getPortalHome(user?.roleCode), { replace: true })
    } catch (err: any) {
      logout()
      setError(err.response?.data?.error?.message || 'Sign in failed. Check your email and password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col justify-between p-6 sm:p-10">
      <div className="max-w-md w-full mx-auto flex items-center justify-between">
        <BrandMark />
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          All Portals
        </Link>
      </div>

      <div className="relative z-10 max-w-md w-full mx-auto my-8 bg-white/80 backdrop-blur-xl rounded-2xl border border-white/80 ring-1 ring-slate-200/60 shadow-[0_12px_36px_rgba(15,23,42,0.07)] p-7 sm:p-8 space-y-6">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            {activePortal.icon}
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
              {activePortal.roleLabel}
            </p>
            <h1 className="text-xl font-semibold text-[#1D1D1F] tracking-tight">{activePortal.name}</h1>
            <p className="text-xs text-[#6E6E73] mt-0.5">{activePortal.description}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-[#1D1D1F] mb-1.5">
              Work Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@solecontrol.local"
              className="w-full h-10 px-3.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-[#1D1D1F] mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPwd ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full h-10 pl-3.5 pr-10 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label={showPwd ? 'Hide password' : 'Show password'}
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={loading}
            className="w-full justify-center"
          >
            <span>Sign in to {activePortal.name}</span>
            {!loading && <ArrowRight className="w-4 h-4" />}
          </Button>
        </form>

        {activePortal.key === 'sales' ? (
          <div className="pt-4 border-t border-slate-200/70 flex items-center justify-between text-xs text-[#6E6E73]">
            <span>New Sales Executive?</span>
            <Link to="/register" className="font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
              Register as Sales Executive
            </Link>
          </div>
        ) : activePortal.key === 'superadmin' ? (
          <div className="pt-4 border-t border-slate-200/70 flex items-center justify-between text-xs text-[#6E6E73]">
            <span>Need a new Super Admin?</span>
            <Link to="/register/super-admin" className="font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
              Register Super Admin
            </Link>
          </div>
        ) : (
          <p className="pt-4 border-t border-slate-200/70 text-[11px] text-[#6E6E73] text-center">
            Access and password resets for this portal are provisioned by your Super Admin.
          </p>
        )}
      </div>

      <div className="text-center text-xs text-[#6E6E73]">
        SoleControl Footwear Retail ERP
      </div>
    </div>
  )
}
