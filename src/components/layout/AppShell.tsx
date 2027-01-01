import React from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  Calculator,
  ClipboardPlus,
  Database,
  FileImage,
  Gift,
  HandCoins,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { isSupabaseConfigured } from '../../lib/supabase';
import { SPRING_TAB_INDICATOR } from '../../lib/motion';
import { cn } from '../../lib/utils';
import type { AppSection } from '../../types';

const NAV_ITEMS: { id: AppSection; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }[] = [
  { id: 'pos', label: 'Registro Rápido (POS)', shortLabel: 'POS', icon: ClipboardPlus },
  { id: 'fidelidad', label: 'Fidelización y Promos', shortLabel: 'Fidel.', icon: Gift },
  { id: 'prestamos', label: 'Préstamos Operadores', shortLabel: 'Prést.', icon: HandCoins },
  { id: 'cierre', label: 'Cierre del Día', shortLabel: 'Cierre', icon: FileImage },
  { id: 'liquidacion', label: 'Liquidación Operadores', shortLabel: 'Liquid.', icon: Calculator, adminOnly: true },
  { id: 'metricas', label: 'Dashboard Métricas', shortLabel: 'Métr.', icon: BarChart3, adminOnly: true },
  { id: 'config', label: 'Roles y Configuración', shortLabel: 'Config', icon: Settings, adminOnly: true },
];

const SECTION_TITLES: Record<AppSection, { title: string; subtitle: string }> = {
  pos: {
    title: 'Registro Rápido (POS)',
    subtitle: 'Ingresa vehículos, aplica promos y gestiona el tablero en tiempo real',
  },
  fidelidad: {
    title: 'Fidelización y Promociones',
    subtitle: 'Control de visitas por placa, premios automáticos y cupones',
  },
  prestamos: {
    title: 'Préstamos y Adelantos',
    subtitle: 'Registra préstamos por operador para descontarlos en la liquidación',
  },
  cierre: {
    title: 'Cierre del Día',
    subtitle: 'Genera el resumen diario en JPG y compártelo por WhatsApp',
  },
  liquidacion: {
    title: 'Liquidación de Operadores',
    subtitle: 'Ajusta porcentajes por servicio, filtra por fecha/hora y descuenta préstamos',
  },
  metricas: {
    title: 'Dashboard de Métricas',
    subtitle: 'Resumen financiero, servicios top, horas pico y exportación contable',
  },
  config: {
    title: 'Roles y Configuración',
    subtitle: 'Permisos, catálogo de precios, plantilla WhatsApp y Supabase',
  },
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    db,
    currentUser,
    syncStatus,
    realtimeConnected,
    syncNow,
    role,
    isAdmin,
    activeSection,
    setActiveSection,
    setRole,
    logout,
  } = useApp();
  const canPreviewRoles = currentUser?.role === 'administrador';

  const activeCount = db.orders.filter((o) => o.status !== 'entregado').length;
  const readyCount = db.orders.filter((o) => o.status === 'listo').length;
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const todayFormatted = new Intl.DateTimeFormat('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  const headerInfo = SECTION_TITLES[activeSection];

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-72 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200/90 z-30">
        {/* Brand */}
        <div className="px-5 py-5 border-b border-slate-100 flex items-center gap-3">
          <img
            src="/logo-super-clean.jpg"
            alt={db.settings.businessName}
            className="w-11 h-11 rounded-xl object-cover bg-[#0c1033] shadow-sm shrink-0"
          />
          <div className="min-w-0">
            <p className="font-extrabold text-slate-900 text-sm leading-tight truncate">
              {db.settings.businessName}
            </p>
            <p className="text-xs text-slate-500 truncate">{db.settings.tagline}</p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={cn(
                  'relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors',
                  active
                    ? 'text-sky-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={SPRING_TAB_INDICATOR}
                    className="absolute inset-0 rounded-xl bg-sky-50 ring-1 ring-sky-200/80 -z-0"
                  />
                )}
                <Icon className={cn('relative z-10 w-5 h-5 shrink-0', active ? 'text-sky-600' : 'text-slate-400')} />
                <span className="relative z-10 truncate flex-1 text-left">{item.label}</span>
                {item.id === 'pos' && activeCount > 0 && (
                  <span className="relative z-10 px-2 py-0.5 text-[11px] font-bold rounded-full bg-sky-600 text-white">
                    {activeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Status, User Session & Role Switcher */}
        <div className="p-3.5 border-t border-slate-100 space-y-3">
          {/* Active User Card */}
          {currentUser && (
            <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <div
                className={cn(
                  'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white',
                  currentUser.role === 'administrador' ? 'bg-sky-600' : 'bg-slate-800'
                )}
              >
                {currentUser.role === 'administrador' ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : (
                  <UserCheck className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 truncate leading-tight">
                  {currentUser.name}
                </p>
                <p className="text-[10px] text-slate-500 truncate">{currentUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                title="Cerrar sesión"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Supabase status */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70">
            <Database
              className={cn(
                'w-4 h-4 shrink-0',
                !isSupabaseConfigured
                  ? 'text-amber-500'
                  : syncStatus === 'error'
                  ? 'text-rose-500'
                  : 'text-emerald-600'
              )}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-slate-700 leading-tight">
                {!isSupabaseConfigured
                  ? 'Modo Demo Local'
                  : syncStatus === 'syncing' || syncStatus === 'loading'
                  ? 'Sincronizando...'
                  : syncStatus === 'error'
                  ? 'Error de sincronización'
                  : 'Supabase Sincronizado'}
              </p>
              <p className="text-[10px] text-slate-500 truncate flex items-center gap-1">
                {isSupabaseConfigured ? (
                  <>
                    <span
                      className={cn(
                        'w-1.5 h-1.5 rounded-full inline-block',
                        realtimeConnected ? 'bg-emerald-500 animate-pulse' : 'bg-sky-500'
                      )}
                    />
                    {realtimeConnected ? 'Realtime en vivo' : 'Conectado a la nube'}
                  </>
                ) : (
                  'Persistido en localStorage'
                )}
              </p>
            </div>
            {isSupabaseConfigured && (
              <button
                type="button"
                onClick={() => void syncNow()}
                title="Sincronizar ahora con Supabase"
                className="p-1 rounded-md text-slate-400 hover:text-sky-600 hover:bg-sky-50 transition shrink-0"
              >
                <RefreshCw
                  className={cn(
                    'w-3.5 h-3.5',
                    (syncStatus === 'syncing' || syncStatus === 'loading') && 'animate-spin'
                  )}
                />
              </button>
            )}
          </div>

          {/* Role Toggle (only Admin can preview Operador mode) */}
          {canPreviewRoles && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-2">
                Vista de rol
              </p>
              <div className="grid grid-cols-2 gap-1 bg-white p-1 rounded-lg border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setRole('operador')}
                  className={cn(
                    'flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-semibold transition',
                    role === 'operador'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-50'
                  )}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Operador
                </button>
                <button
                  type="button"
                  onClick={() => setRole('administrador')}
                  className={cn(
                    'flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-xs font-semibold transition',
                    role === 'administrador'
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-50'
                  )}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Admin
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 xl:pl-72 flex flex-col min-h-screen">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
          <div className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
            {/* Mobile brand + title */}
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/logo-super-clean.jpg"
                alt={db.settings.businessName}
                className="lg:hidden w-10 h-10 rounded-xl object-cover bg-[#0c1033] shadow-sm shrink-0"
              />
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 truncate leading-tight">
                  {headerInfo.title}
                </h1>
                <p className="hidden sm:block text-xs text-slate-500 truncate capitalize">
                  {headerInfo.subtitle}
                </p>
                <p className="sm:hidden text-[11px] text-slate-500 truncate">
                  {db.settings.businessName}
                </p>
              </div>
            </div>

            {/* Right quick status + mobile role toggle */}
            <div className="flex items-center gap-2 shrink-0">
              {readyCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveSection('pos')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  {readyCount} listo{readyCount > 1 ? 's' : ''}
                </button>
              )}

              <span className="hidden xl:inline-block text-xs text-slate-500 font-medium capitalize px-2">
                {todayFormatted}
              </span>

              {/* Role badge pill */}
              {canPreviewRoles ? (
                <button
                  type="button"
                  onClick={() => setRole(isAdmin ? 'operador' : 'administrador')}
                  title="Alternar vista de rol"
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-bold border transition',
                    isAdmin
                      ? 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
                      : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                  )}
                >
                  {isAdmin ? <ShieldCheck className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                  <span>{isAdmin ? 'Admin' : 'Operador'}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-bold border bg-slate-900 text-white border-slate-900">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Operador</span>
                </span>
              )}

              {/* Logout button (mobile + desktop quick access) */}
              <button
                type="button"
                onClick={() => void logout()}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="inline-flex items-center justify-center p-2 rounded-full border border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-10 max-w-[1560px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/90 safe-bottom"
        aria-label="Navegación principal"
      >
        <div
          className={cn(
            'h-16 max-w-2xl mx-auto',
            visibleNavItems.length <= 4
              ? 'grid grid-cols-4'
              : 'flex items-stretch overflow-x-auto no-scrollbar'
          )}
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition px-1',
                  visibleNavItems.length > 4 && 'min-w-[60px] flex-1 shrink-0',
                  active ? 'text-sky-600' : 'text-slate-500 hover:text-slate-800'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    transition={SPRING_TAB_INDICATOR}
                    className="absolute top-0 w-10 h-0.5 rounded-b-full bg-sky-600"
                  />
                )}
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.id === 'pos' && activeCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-sky-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {activeCount}
                    </span>
                  )}
                </div>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
