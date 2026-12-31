import React, { useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  ClipboardCheck,
  Database,
  Droplets,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  MessageCircle,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { DEMO_ACCOUNTS, useApp } from '../../context/AppContext';
import { isSupabaseConfigured } from '../../lib/supabase';
import { cn } from '../../lib/utils';

export const LoginView: React.FC = () => {
  const { db, login } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    const res = await login(email, password);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'No se pudo iniciar sesión.');
    }
  };

  const handleQuickFill = (accEmail: string, accPassword: string) => {
    setEmail(accEmail);
    setPassword(accPassword);
    setErrorMsg(null);
  };

  const handleQuickDemoLogin = async (accEmail: string, accPassword: string) => {
    setEmail(accEmail);
    setPassword(accPassword);
    setErrorMsg(null);
    setSubmitting(true);
    const res = await login(accEmail, accPassword);
    setSubmitting(false);
    if (!res.ok) setErrorMsg(res.error ?? 'Error al ingresar.');
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl border border-slate-200/90 shadow-elevated overflow-hidden animate-fade-in">
        {/* Left Brand Panel (Desktop) */}
        <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-8 bg-gradient-to-br from-sky-600 via-sky-700 to-cyan-700 text-white relative overflow-hidden">
          <div className="absolute -top-20 -right-20 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-cyan-300/20 blur-3xl pointer-events-none" />

          <div className="relative z-10 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-sm border border-white/25 flex items-center justify-center shadow-sm">
                <Droplets className="w-6 h-6 text-white" />
              </div>
              <div>
                <p className="font-extrabold text-lg leading-tight">{db.settings.businessName}</p>
                <p className="text-xs text-sky-100">{db.settings.tagline}</p>
              </div>
            </div>

            <div className="pt-4">
              <h1 className="text-2xl font-extrabold leading-snug tracking-tight">
                Control total de tu autolavado en un solo lugar.
              </h1>
              <p className="text-sm text-sky-100 mt-3 leading-relaxed">
                Inicia sesión según tu rol para registrar vehículos, asignar operadores, avisar por WhatsApp o revisar métricas.
              </p>
            </div>
          </div>

          <div className="relative z-10 space-y-3 pt-6">
            {[
              { icon: ClipboardCheck, text: 'POS rápido y tablero en tiempo real' },
              { icon: MessageCircle, text: 'Aviso automático por WhatsApp' },
              { icon: BarChart3, text: 'Métricas, fidelización y CSV contable' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.text} className="flex items-center gap-3 text-xs font-medium text-sky-50">
                  <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-white" />
                  </div>
                  <span>{item.text}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-3 mb-6 lg:hidden">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-cyan-600 flex items-center justify-center text-white shadow-sm shrink-0">
              <Droplets className="w-5 h-5" />
            </div>
            <div>
              <p className="font-extrabold text-slate-900 text-base leading-tight">
                {db.settings.businessName}
              </p>
              <p className="text-xs text-slate-500">{db.settings.tagline}</p>
            </div>
          </div>

          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border mb-3 bg-slate-50 text-slate-600 border-slate-200">
              <Database
                className={cn('w-3.5 h-3.5', isSupabaseConfigured ? 'text-emerald-600' : 'text-amber-500')}
              />
              {isSupabaseConfigured ? 'Supabase Auth activo' : 'Modo Demo Local (Sin Supabase)'}
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Iniciar sesión
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Ingresa con tu cuenta de <strong className="text-slate-700">Administrador</strong> u{' '}
              <strong className="text-slate-700">Operador</strong>.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5"
              >
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="ejemplo@aquabrillo.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 text-sm outline-none transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5"
              >
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 text-sm outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-700 hover:to-cyan-700 disabled:opacity-60 text-white font-bold text-sm shadow-sm active:scale-[0.99] transition flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              {submitting ? 'Verificando...' : 'Ingresar al sistema'}
            </button>
          </form>

          {/* Demo Accounts Helper (Only when Supabase is not configured) */}
          {!isSupabaseConfigured && (
            <div className="mt-6 pt-5 border-t border-slate-100 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Acceso rápido de prueba
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DEMO_ACCOUNTS.map((acc) => {
                  const isAdm = acc.role === 'administrador';
                  return (
                    <div
                      key={acc.email}
                      className={cn(
                        'p-3 rounded-xl border flex flex-col gap-2 transition',
                        isAdm
                          ? 'bg-sky-50/60 border-sky-200'
                          : 'bg-slate-50 border-slate-200'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 text-xs font-bold',
                            isAdm ? 'text-sky-800' : 'text-slate-800'
                          )}
                        >
                          {isAdm ? (
                            <ShieldCheck className="w-4 h-4 text-sky-600" />
                          ) : (
                            <UserCheck className="w-4 h-4 text-slate-600" />
                          )}
                          {isAdm ? 'Administrador' : 'Operador'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQuickFill(acc.email, acc.password)}
                          className="text-[10px] font-semibold text-slate-500 hover:text-slate-900 underline"
                        >
                          Rellenar
                        </button>
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 leading-tight space-y-0.5">
                        <p className="truncate">{acc.email}</p>
                        <p className="text-slate-400">Clave: {acc.password}</p>
                      </div>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleQuickDemoLogin(acc.email, acc.password)}
                        className={cn(
                          'w-full py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition',
                          isAdm
                            ? 'bg-sky-600 hover:bg-sky-700 text-white'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        )}
                      >
                        Entrar como {isAdm ? 'Admin' : 'Operador'}
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 text-center">
                Al configurar <code className="font-mono">VITE_SUPABASE_URL</code> y{' '}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>, esta pantalla usa Supabase Auth automáticamente.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
