import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Hotel, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login, loginError, isLoggingIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [hotelCode, setHotelCode] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      await login({
        email: email.trim(),
        password,
        hotelCode: hotelCode.trim() ? hotelCode.trim().toUpperCase() : undefined
      });
      navigate('/');
    } catch {
      // error surfaced via loginError
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-slate-950">
      <div className="hidden lg:flex flex-col justify-between p-12 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 text-white">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center">
            <Hotel className="h-5 w-5 text-teal-300" />
          </div>
          <div>
            <div className="font-semibold tracking-tight">Rio Suites & Hotel</div>
            <div className="text-xs text-slate-400">Hotel Management System</div>
          </div>
        </div>
        <div className="space-y-4 max-w-md">
          <h1 className="text-3xl font-semibold tracking-tight leading-tight">
            One operational system for front desk, restaurant, stores, cash and accounting.
          </h1>
          <p className="text-slate-400 text-sm leading-relaxed">
            Multi-tenant architecture with role-based access, audit logging and strict tenant isolation.
          </p>
        </div>
        <div className="text-xs text-slate-500">© {new Date().getFullYear()} Rio Suites & Hotel</div>
      </div>

      <div className="flex items-center justify-center p-6 bg-slate-50">
        <form onSubmit={onSubmit} className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8 space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-slate-900">Sign in</h2>
            <p className="text-sm text-slate-500">Use your authorized staff credentials.</p>
          </div>

          {loginError && (
            <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">
              {loginError}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700" htmlFor="email">Email</label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@rio.local"
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700" htmlFor="password">Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-slate-700" htmlFor="hotelCode">
              Hotel code <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <div className="relative">
              <ShieldCheck className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="hotelCode"
                type="text"
                value={hotelCode}
                onChange={(e) => setHotelCode(e.target.value)}
                placeholder="RIO"
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoggingIn}
            className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-medium text-sm py-2.5 transition"
          >
            {isLoggingIn ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}