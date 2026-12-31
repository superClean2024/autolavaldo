import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Database,
  Lock,
  LogOut,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { isSupabaseConfigured, supabaseEnvStatus, testSupabaseConnection } from '../../lib/supabase';
import { cn, CURRENCY_PRESETS, formatCurrency } from '../../lib/utils';
import type { CurrencyCode, ServiceItem } from '../../types';

const PERMISSIONS_MATRIX = [
  { label: 'Registrar órdenes y vehículos en POS', operador: true, admin: true },
  { label: 'Asignar operadores a los servicios en POS', operador: true, admin: true },
  { label: 'Cambiar estados (Lavando → Listos → Entregados) y registrar pago', operador: true, admin: true },
  { label: 'Enviar aviso de WhatsApp (wa.me)', operador: true, admin: true },
  { label: 'Consultar fidelización y aplicar cupones/premios', operador: true, admin: true },
  { label: 'Ver y registrar préstamos / adelantos de operadores', operador: true, admin: true },
  { label: 'Generar cierre del día en JPG y compartir por WhatsApp', operador: true, admin: true },
  { label: 'Realizar liquidación de operadores y ajustar % por servicio', operador: false, admin: true },
  { label: 'Ver Dashboard de Métricas y exportar CSV', operador: false, admin: true },
  { label: 'Editar precios en POS y catálogo de servicios', operador: false, admin: true },
  { label: 'Agregar, activar o eliminar operadores del equipo', operador: false, admin: true },
  { label: 'Crear/pausar cupones y reglas de fidelidad', operador: false, admin: true },
  { label: 'Configurar negocio, plantilla WhatsApp y Supabase', operador: false, admin: true },
];

export const SettingsView: React.FC = () => {
  const {
    db,
    currentUser,
    syncStatus,
    realtimeConnected,
    lastSyncedAt,
    syncError,
    syncNow,
    seedSupabase,
    role,
    isAdmin,
    setRole,
    logout,
    upsertOperator,
    toggleOperatorActive,
    deleteOperator,
    upsertService,
    deleteService,
    updateSettings,
    resetDemoData,
    notify,
  } = useApp();

  // Business form state
  const [businessName, setBusinessName] = useState(db.settings.businessName);
  const [tagline, setTagline] = useState(db.settings.tagline);
  const [countryCode, setCountryCode] = useState(db.settings.countryCode);
  const [currencyCode, setCurrencyCode] = useState<CurrencyCode>(db.settings.currencyCode);
  const [whatsappTemplate, setWhatsappTemplate] = useState(db.settings.whatsappTemplate);

  // Sync local form state when settings finish loading/updating from Supabase
  useEffect(() => {
    setBusinessName(db.settings.businessName);
    setTagline(db.settings.tagline);
    setCountryCode(db.settings.countryCode);
    setCurrencyCode(db.settings.currencyCode);
    setWhatsappTemplate(db.settings.whatsappTemplate);
  }, [db.settings]);

  const [seedingCloud, setSeedingCloud] = useState(false);

  // New operator form state
  const [showNewOp, setShowNewOp] = useState(false);
  const [opName, setOpName] = useState('');
  const [opPhone, setOpPhone] = useState('');
  const [opSpecialty, setOpSpecialty] = useState('');

  // New service form state
  const [showNewSvc, setShowNewSvc] = useState(false);
  const [svcName, setSvcName] = useState('');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcDuration, setSvcDuration] = useState('30');
  const [svcAuto, setSvcAuto] = useState('30000');
  const [svcSuv, setSvcSuv] = useState('42000');
  const [svcMoto, setSvcMoto] = useState('18000');
  const [svcAvailableFor, setSvcAvailableFor] = useState({ auto: true, suv: true, moto: true });

  // Supabase connection test state
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSaveBusiness = (e: React.FormEvent) => {
    e.preventDefault();
    const preset = CURRENCY_PRESETS[currencyCode];
    updateSettings({
      ...db.settings,
      businessName: businessName.trim() || 'Super Clean Autolavado',
      tagline: tagline.trim() || 'Car Wash & Detailing',
      countryCode: countryCode.replace(/\D/g, '') || '57',
      currencyCode,
      currencyLocale: preset.locale,
      whatsappTemplate: whatsappTemplate.trim() || db.settings.whatsappTemplate,
    });
  };

  const handleUpdateServicePrice = (svc: ServiceItem, field: 'auto' | 'suv' | 'moto', value: string) => {
    const num = Math.max(0, Number(value) || 0);
    upsertService({
      ...svc,
      prices: { ...svc.prices, [field]: num },
    });
  };

  const handleToggleServiceVehicle = (svc: ServiceItem, vt: 'auto' | 'suv' | 'moto') => {
    const current = svc.availableFor ?? { auto: true, suv: true, moto: true };
    const nextMap = { ...current, [vt]: !current[vt] };
    if (!nextMap.auto && !nextMap.suv && !nextMap.moto) {
      notify(
        'Al menos un tipo requerido',
        'Cada servicio debe estar habilitado para al menos un tipo de vehículo.',
        'warning'
      );
      return;
    }
    upsertService({
      ...svc,
      availableFor: nextMap,
    });
  };

  const handleAddOperator = (e: React.FormEvent) => {
    e.preventDefault();
    if (!opName.trim()) {
      notify('Nombre requerido', 'Ingresa el nombre del operador.', 'warning');
      return;
    }
    upsertOperator({
      id: `op-${Date.now()}`,
      name: opName.trim(),
      phone: opPhone.trim(),
      specialty: opSpecialty.trim() || 'Lavado general',
      active: true,
      createdAt: new Date().toISOString(),
    });
    setOpName('');
    setOpPhone('');
    setOpSpecialty('');
    setShowNewOp(false);
  };

  const handleAddService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!svcName.trim()) return;
    if (!svcAvailableFor.auto && !svcAvailableFor.suv && !svcAvailableFor.moto) {
      notify('Selecciona al menos un vehículo', 'Habilita Auto, SUV o Moto para este servicio.', 'warning');
      return;
    }
    upsertService({
      id: `svc-${Date.now()}`,
      name: svcName.trim(),
      description: svcDesc.trim() || 'Servicio especializado de autolavado.',
      durationMin: Math.max(5, Number(svcDuration) || 30),
      prices: {
        auto: Math.max(0, Number(svcAuto) || 0),
        suv: Math.max(0, Number(svcSuv) || 0),
        moto: Math.max(0, Number(svcMoto) || 0),
      },
      availableFor: { ...svcAvailableFor },
      commissionPercent: 40,
      active: true,
    });
    setSvcName('');
    setSvcDesc('');
    setSvcDuration('30');
    setSvcAvailableFor({ auto: true, suv: true, moto: true });
    setShowNewSvc(false);
  };

  const handleTestSupabase = async () => {
    setTestingConn(true);
    const res = await testSupabaseConnection();
    setConnResult(res);
    setTestingConn(false);
    notify(res.ok ? 'Supabase conectado' : 'Modo local / Sin conexión', res.message, res.ok ? 'success' : 'warning');
  };

  const canPreviewRoles = currentUser?.role === 'administrador';

  const previewMessage = whatsappTemplate
    .replaceAll('{cliente}', 'Carlos Mendoza')
    .replaceAll('{placa}', 'ABC123')
    .replaceAll('{vehiculo}', 'Automóvil')
    .replaceAll('{servicios}', 'Lavado General')
    .replaceAll('{total}', formatCurrency(40000, currencyCode))
    .replaceAll('{negocio}', businessName || 'Super Clean Autolavado');

  return (
    <div className="space-y-5 max-w-5xl">
      {/* 1. Sesión actual y Selector de Rol */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {canPreviewRoles ? 'Sesión Actual y Vista de Rol' : 'Sesión Actual'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {canPreviewRoles ? (
                <>
                  Autenticado como <strong className="text-slate-700">{currentUser?.email}</strong>. Puedes previsualizar la interfaz de Operador sin cerrar sesión.
                </>
              ) : (
                <>
                  Autenticado como <strong className="text-slate-700">{currentUser?.email}</strong> ({currentUser?.role}). Para cambiar de cuenta, cierra sesión.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-bold text-slate-700 transition shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={!canPreviewRoles}
            onClick={() => setRole('operador')}
            className={cn(
              'p-4 rounded-2xl border-2 text-left transition flex items-start gap-3',
              !canPreviewRoles && 'cursor-default',
              role === 'operador'
                ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 disabled:opacity-50 disabled:hover:border-slate-200'
            )}
          >
            <div
              className={cn(
                'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                role === 'operador' ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'
              )}
            >
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-bold text-sm">Operador</p>
                {role === 'operador' && (
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-400 text-slate-950">
                    Activo
                  </span>
                )}
              </div>
              <p className={cn('text-xs mt-1', role === 'operador' ? 'text-slate-300' : 'text-slate-500')}>
                Solo registra servicios, asigna lavadores, cambia estados y aplica promociones existentes.
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={!canPreviewRoles}
            onClick={() => setRole('administrador')}
            className={cn(
              'p-4 rounded-2xl border-2 text-left transition flex items-start gap-3',
              !canPreviewRoles && 'cursor-not-allowed',
              role === 'administrador'
                ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-800 hover:border-sky-300 disabled:opacity-50 disabled:hover:border-slate-200'
            )}
          >
            <div
              className={cn(
                'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                role === 'administrador' ? 'bg-white/20 text-white' : 'bg-sky-50 text-sky-600'
              )}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-bold text-sm">Administrador</p>
                {role === 'administrador' && (
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white text-sky-700">
                    Activo
                  </span>
                )}
              </div>
              <p className={cn('text-xs mt-1', role === 'administrador' ? 'text-sky-100' : 'text-slate-500')}>
                Acceso total a métricas financieras, exportación CSV, precios, cupones y configuración.
              </p>
            </div>
          </button>
        </div>

        {/* Permissions Matrix */}
        <div className="rounded-xl border border-slate-200/80 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase">
              <tr>
                <th className="py-2.5 px-3 text-left">Permiso</th>
                <th className="py-2.5 px-3 text-center w-24">Operador</th>
                <th className="py-2.5 px-3 text-center w-24">Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PERMISSIONS_MATRIX.map((row) => (
                <tr key={row.label}>
                  <td className="py-2 px-3 text-slate-700 font-medium">{row.label}</td>
                  <td className="py-2 px-3 text-center">
                    {row.operador ? (
                      <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                    ) : (
                      <X className="w-4 h-4 text-slate-300 mx-auto" />
                    )}
                  </td>
                  <td className="py-2 px-3 text-center">
                    <Check className="w-4 h-4 text-sky-600 mx-auto" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Operadores / Equipo de Lavado */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Operadores / Equipo de Lavado</h2>
              <p className="text-xs text-slate-500">
                Registra los lavadores disponibles para asignarlos a cada servicio en el POS.
              </p>
            </div>
          </div>
          {isAdmin ? (
            <button
              type="button"
              onClick={() => setShowNewOp((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm transition shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              {showNewOp ? 'Cancelar' : 'Nuevo operador'}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
              <Lock className="w-3 h-3" /> Solo Admin edita
            </span>
          )}
        </div>

        {showNewOp && isAdmin && (
          <form
            onSubmit={handleAddOperator}
            className="p-4 rounded-xl bg-sky-50/50 border border-sky-200 space-y-3 animate-fade-in"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Andrés Gómez"
                  value={opName}
                  onChange={(e) => setOpName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Teléfono / WhatsApp
                </label>
                <input
                  type="tel"
                  placeholder="Ej: 3105556677"
                  value={opPhone}
                  onChange={(e) => setOpPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Especialidad / Rol
                </label>
                <input
                  type="text"
                  placeholder="Ej: Polichado, Motos..."
                  value={opSpecialty}
                  onChange={(e) => setOpSpecialty(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:border-sky-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewOp(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
              >
                Guardar operador
              </button>
            </div>
          </form>
        )}

        {db.operators.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-200 rounded-xl">
            No hay operadores registrados aún. Agrega tu primer lavador para asignarlo desde el POS.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {db.operators.map((op) => {
              const activeAssigned = db.orders.filter(
                (o) => o.assignedOperatorId === op.id && o.status !== 'entregado'
              ).length;
              const totalAssigned = db.orders.filter((o) => o.assignedOperatorId === op.id).length;
              const initials = op.name
                .split(' ')
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() ?? '')
                .join('');

              return (
                <div
                  key={op.id}
                  className={cn(
                    'p-3.5 rounded-xl border flex items-center justify-between gap-3 transition',
                    op.active
                      ? 'border-slate-200 bg-slate-50/40'
                      : 'border-slate-200 bg-slate-50/70 opacity-65'
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        'w-10 h-10 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0',
                        op.active ? 'bg-sky-600 text-white' : 'bg-slate-300 text-slate-600'
                      )}
                    >
                      {initials || 'OP'}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 truncate">{op.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {op.specialty || 'Lavado general'}
                        {op.phone ? ` · ${op.phone}` : ''}
                      </p>
                      <div className="flex items-center gap-2 mt-1 text-[11px]">
                        <span className="font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.2 rounded">
                          {activeAssigned} activo{activeAssigned === 1 ? '' : 's'}
                        </span>
                        <span className="text-slate-400">
                          {totalAssigned} histórico{totalAssigned === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleOperatorActive(op.id)}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition',
                          op.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                        )}
                      >
                        {op.active ? 'Activo' : 'Inactivo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`¿Eliminar al operador ${op.name}?`)) {
                            deleteOperator(op.id);
                          }
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        title="Eliminar operador"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Catálogo de Servicios y Precios */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Precios y Catálogo de Servicios</h2>
            <p className="text-xs text-slate-500">
              Configura tarifas diferenciadas por tipo de vehículo.
            </p>
          </div>
          {isAdmin ? (
            <button
              type="button"
              onClick={() => setShowNewSvc((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm transition shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nuevo servicio
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
              <Lock className="w-3 h-3" /> Solo Admin edita
            </span>
          )}
        </div>

        {showNewSvc && isAdmin && (
          <form onSubmit={handleAddService} className="p-4 rounded-xl bg-sky-50/50 border border-sky-200 space-y-3 animate-fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Nombre del servicio *"
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:border-sky-500"
              />
              <input
                type="text"
                placeholder="Descripción corta"
                value={svcDesc}
                onChange={(e) => setSvcDesc(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:border-sky-500"
              />
              <input
                type="number"
                min={5}
                step={5}
                placeholder="Duración (min)"
                value={svcDuration}
                onChange={(e) => setSvcDuration(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm outline-none focus:border-sky-500"
              />
              <div>
                <label className="flex items-center justify-between text-[10px] font-bold text-slate-500 mb-1">
                  <span>Auto</span>
                  <input
                    type="checkbox"
                    checked={svcAvailableFor.auto}
                    onChange={(e) => setSvcAvailableFor((prev) => ({ ...prev, auto: e.target.checked }))}
                    className="w-3.5 h-3.5 accent-sky-600 rounded"
                  />
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  disabled={!svcAvailableFor.auto}
                  value={svcAuto}
                  onChange={(e) => setSvcAuto(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400 text-sm outline-none"
                />
              </div>
              <div>
                <label className="flex items-center justify-between text-[10px] font-bold text-slate-500 mb-1">
                  <span>Camioneta/SUV</span>
                  <input
                    type="checkbox"
                    checked={svcAvailableFor.suv}
                    onChange={(e) => setSvcAvailableFor((prev) => ({ ...prev, suv: e.target.checked }))}
                    className="w-3.5 h-3.5 accent-sky-600 rounded"
                  />
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  disabled={!svcAvailableFor.suv}
                  value={svcSuv}
                  onChange={(e) => setSvcSuv(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400 text-sm outline-none"
                />
              </div>
              <div>
                <label className="flex items-center justify-between text-[10px] font-bold text-slate-500 mb-1">
                  <span>Moto</span>
                  <input
                    type="checkbox"
                    checked={svcAvailableFor.moto}
                    onChange={(e) => setSvcAvailableFor((prev) => ({ ...prev, moto: e.target.checked }))}
                    className="w-3.5 h-3.5 accent-sky-600 rounded"
                  />
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  disabled={!svcAvailableFor.moto}
                  value={svcMoto}
                  onChange={(e) => setSvcMoto(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400 text-sm outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewSvc(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold"
              >
                Añadir
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          {db.services.map((svc) => (
            <div
              key={svc.id}
              className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-bold text-sm text-slate-900">{svc.name}</p>
                  <span className="text-[11px] text-slate-400">{svc.durationMin} min</span>
                  {svc.isBasicRewardEligible && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Premio 6.º
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{svc.description}</p>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:w-auto shrink-0">
                {(['auto', 'suv', 'moto'] as const).map((vt) => {
                  const enabled = svc.availableFor?.[vt] ?? true;
                  const vtLabel = vt === 'auto' ? 'Auto' : vt === 'suv' ? 'SUV' : 'Moto';
                  return (
                    <div key={vt} className="w-full sm:w-28 space-y-1">
                      <button
                        type="button"
                        disabled={!isAdmin}
                        onClick={() => handleToggleServiceVehicle(svc, vt)}
                        title={
                          enabled
                            ? `Quitar ${svc.name} para ${vtLabel}`
                            : `Habilitar ${svc.name} para ${vtLabel}`
                        }
                        className={cn(
                          'w-full flex items-center justify-between gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase transition',
                          enabled
                            ? 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                            : 'bg-slate-100 border-slate-200 text-slate-400 hover:bg-slate-200',
                          !isAdmin && 'cursor-default'
                        )}
                      >
                        <span>{vtLabel}</span>
                        {enabled ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                      </button>
                      {enabled ? (
                        <input
                          type="number"
                          min={0}
                          step={500}
                          disabled={!isAdmin}
                          value={svc.prices[vt]}
                          onChange={(e) => handleUpdateServicePrice(svc, vt, e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-500 text-xs font-bold tabular-nums outline-none focus:border-sky-500"
                        />
                      ) : (
                        <div className="w-full px-2 py-1.5 rounded-lg border border-dashed border-slate-200 bg-slate-50 text-center text-[10px] font-semibold text-slate-400">
                          No aplica
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {isAdmin && db.services.length > 1 && (
                <button
                  type="button"
                  onClick={() => deleteService(svc.id)}
                  className="self-end lg:self-center p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                  title="Eliminar servicio"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 3. Datos del Negocio y Plantilla WhatsApp */}
      <form
        onSubmit={handleSaveBusiness}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Negocio y Plantilla de WhatsApp</h2>
            <p className="text-xs text-slate-500">
              Variables disponibles: <code className="font-mono bg-slate-100 px-1 rounded">{'{cliente}'}</code>{' '}
              <code className="font-mono bg-slate-100 px-1 rounded">{'{placa}'}</code>{' '}
              <code className="font-mono bg-slate-100 px-1 rounded">{'{servicios}'}</code>{' '}
              <code className="font-mono bg-slate-100 px-1 rounded">{'{total}'}</code>
            </p>
          </div>
          {!isAdmin && <Lock className="w-4 h-4 text-amber-600 shrink-0" />}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Nombre del autolavado</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50 outline-none focus:border-sky-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Eslogan / Subtítulo</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50 outline-none focus:border-sky-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Moneda</label>
            <select
              disabled={!isAdmin}
              value={currencyCode}
              onChange={(e) => setCurrencyCode(e.target.value as CurrencyCode)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-50 outline-none focus:border-sky-500"
            >
              {Object.entries(CURRENCY_PRESETS).map(([codeKey, info]) => (
                <option key={codeKey} value={codeKey}>
                  {info.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Indicativo país WhatsApp</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              placeholder="Ej: 57 (Colombia), 52 (México)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono disabled:bg-slate-50 outline-none focus:border-sky-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-600 mb-1">Mensaje automático WhatsApp</label>
            <textarea
              rows={3}
              disabled={!isAdmin}
              value={whatsappTemplate}
              onChange={(e) => setWhatsappTemplate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50 outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {/* Live WhatsApp preview */}
        <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
          <p className="text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
            <MessageCircle className="w-3.5 h-3.5" /> Vista previa del mensaje
          </p>
          <p className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">{previewMessage}</p>
        </div>

        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Save className="w-4 h-4" /> Guardar cambios
            </button>
          </div>
        )}
      </form>

      {/* 4. Supabase & Cloudflare Pages Readiness */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                isSupabaseConfigured ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
              )}
            >
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Conexión Supabase & Cloudflare Pages</h2>
              <p className="text-xs text-slate-500">
                Estado actual:{' '}
                <strong className={isSupabaseConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                  {isSupabaseConfigured ? 'Cliente activo con variables de entorno' : 'Modo Demo Local (localStorage)'}
                </strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTestSupabase}
            disabled={testingConn}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition shrink-0"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', testingConn && 'animate-spin')} />
            Probar conexión
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
            <p className="font-bold text-slate-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-sky-600" /> Variables de entorno (Vite)
            </p>
            <div className="space-y-1 font-mono text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">VITE_SUPABASE_URL</span>
                <span className={supabaseEnvStatus.hasUrl ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                  {supabaseEnvStatus.hasUrl ? 'Definida' : 'Pendiente'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">VITE_SUPABASE_ANON_KEY</span>
                <span className={supabaseEnvStatus.hasAnonKey ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                  {supabaseEnvStatus.hasAnonKey ? 'Definida' : 'Pendiente'}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              Archivo SQL listo en <code className="font-mono bg-white px-1 rounded border border-slate-200">supabase/schema.sql</code> y cliente en <code className="font-mono bg-white px-1 rounded border border-slate-200">src/lib/supabase.ts</code>.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
            <p className="font-bold text-slate-800 flex items-center gap-1.5">
              <Cloud className="w-4 h-4 text-orange-500" /> Cloudflare Pages (Sitio Estático)
            </p>
            <ul className="text-[11px] text-slate-600 space-y-1">
              <li>• Build command: <code className="font-mono bg-white px-1 rounded border border-slate-200">npm run build</code></li>
              <li>• Output directory: <code className="font-mono bg-white px-1 rounded border border-slate-200">dist</code></li>
              <li>• SPA Fallback: <code className="font-mono bg-white px-1 rounded border border-slate-200">public/_redirects</code> incluido</li>
            </ul>
          </div>
        </div>

        {connResult && (
          <div
            className={cn(
              'p-3 rounded-xl border text-xs font-medium',
              connResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            )}
          >
            {connResult.message}
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 space-y-3">
          {isSupabaseConfigured && (
            <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-sky-900">
                  Sincronización directa: {syncStatus === 'error' ? 'Con error' : syncStatus === 'syncing' ? 'Sincronizando...' : 'Activa'}
                  {realtimeConnected ? ' · Realtime en vivo' : ''}
                </span>
                {lastSyncedAt && (
                  <span className="text-[11px] text-sky-700">
                    Última sync: {new Date(lastSyncedAt).toLocaleTimeString('es-CO')}
                  </span>
                )}
              </div>
              {syncError && (
                <p className="text-[11px] text-rose-700 font-semibold">{syncError}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-sky-300 text-sky-800 hover:bg-sky-100 text-xs font-bold transition"
                >
                  <RefreshCw className={cn('w-3.5 h-3.5', syncStatus === 'syncing' && 'animate-spin')} />
                  Sincronizar ahora
                </button>
                <button
                  type="button"
                  disabled={seedingCloud}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        '¿Cargar el catálogo base (6 servicios, 4 operadores y configuración) en Supabase? No borrará registros existentes.'
                      )
                    )
                      return;
                    setSeedingCloud(true);
                    await seedSupabase(false);
                    setSeedingCloud(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold transition"
                >
                  <Database className="w-3.5 h-3.5" />
                  Cargar catálogo inicial
                </button>
                <button
                  type="button"
                  disabled={seedingCloud}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        '¿Cargar también clientes, órdenes, cupones y préstamos de ejemplo en Supabase?'
                      )
                    )
                      return;
                    setSeedingCloud(true);
                    await seedSupabase(true);
                    setSeedingCloud(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Cargar datos de prueba en la nube
                </button>
              </div>
              <p className="text-[11px] text-sky-800/80">
                Si ya habías ejecutado <code className="font-mono bg-white px-1 rounded">schema.sql</code> antes, ejecuta{' '}
                <code className="font-mono bg-white px-1 rounded">supabase/enable_sync.sql</code> en el SQL Editor para habilitar Realtime y la RPC de cupones.
              </p>
            </div>
          )}

          {!isSupabaseConfigured && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                ¿Quieres volver al estado inicial con las órdenes, clientes y cupones de demostración?
              </p>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('¿Restaurar todos los datos de prueba? Se reemplazarán las órdenes locales actuales.')) {
                    resetDemoData();
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar datos de prueba
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
