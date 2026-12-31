import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Gift,
  Lock,
  Plus,
  Search,
  Sparkles,
  Tag,
  TicketPercent,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  cn,
  formatCurrency,
  formatShortDate,
  generateRandomCouponCode,
  getLoyaltyProgress,
  VEHICLE_LABELS,
} from '../../lib/utils';
import type { Coupon, DiscountType, LoyaltyRewardType } from '../../types';
import { PlateBadge } from '../ui/PlateBadge';

type LoyaltyTab = 'clientes' | 'cupones' | 'reglas';
type CustomerFilter = 'todos' | 'premio' | 'proximos';

export const LoyaltyView: React.FC = () => {
  const {
    db,
    isAdmin,
    openPosWithPlate,
    upsertCoupon,
    toggleCouponActive,
    deleteCoupon,
    updateSettings,
    notify,
  } = useApp();

  const [tab, setTab] = useState<LoyaltyTab>('clientes');
  const [customerFilter, setCustomerFilter] = useState<CustomerFilter>('todos');
  const [search, setSearch] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Coupon form state
  const [showCouponForm, setShowCouponForm] = useState(false);
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percent');
  const [discountValue, setDiscountValue] = useState('15');
  const [minAmount, setMinAmount] = useState('0');
  const [maxUses, setMaxUses] = useState('30');
  const [expiresAt, setExpiresAt] = useState('');

  // Loyalty rule editor state
  const [visitsRequired, setVisitsRequired] = useState(String(db.settings.loyalty.visitsRequired));
  const [rewardType, setRewardType] = useState<LoyaltyRewardType>(db.settings.loyalty.rewardType);
  const [rewardValue, setRewardValue] = useState(String(db.settings.loyalty.rewardValue));

  useEffect(() => {
    setVisitsRequired(String(db.settings.loyalty.visitsRequired));
    setRewardType(db.settings.loyalty.rewardType);
    setRewardValue(String(db.settings.loyalty.rewardValue));
  }, [db.settings.loyalty]);

  const enrichedCustomers = useMemo(() => {
    return db.customers
      .map((c) => ({
        customer: c,
        progress: getLoyaltyProgress(c, db.settings.loyalty),
      }))
      .sort((a, b) => {
        if (a.progress.rewardAvailable !== b.progress.rewardAvailable) {
          return a.progress.rewardAvailable ? -1 : 1;
        }
        return b.progress.currentCycleVisits - a.progress.currentCycleVisits;
      });
  }, [db.customers, db.settings.loyalty]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toUpperCase();
    return enrichedCustomers.filter(({ customer, progress }) => {
      if (customerFilter === 'premio' && !progress.rewardAvailable) return false;
      if (customerFilter === 'proximos' && (progress.rewardAvailable || progress.remaining > 2)) return false;
      if (q) {
        return (
          customer.plate.toUpperCase().includes(q) ||
          customer.name.toUpperCase().includes(q) ||
          customer.phone.includes(q)
        );
      }
      return true;
    });
  }, [enrichedCustomers, customerFilter, search]);

  const summary = useMemo(() => {
    const readyCount = enrichedCustomers.filter((x) => x.progress.rewardAvailable).length;
    const totalRedeemed = db.customers.reduce((acc, c) => acc + c.redeemedRewards, 0);
    const activeCoupons = db.coupons.filter((c) => c.active).length;
    return { readyCount, totalRedeemed, activeCoupons, totalClients: db.customers.length };
  }, [enrichedCustomers, db.customers, db.coupons]);

  const handleCopyCode = async (couponCode: string) => {
    try {
      await navigator.clipboard.writeText(couponCode);
      setCopiedCode(couponCode);
      notify('Código copiado', `${couponCode} listo para pegar en POS`, 'info');
      window.setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      notify('Código listo', couponCode, 'info');
    }
  };

  const handleCreateCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const numericValue = Number(discountValue) || 0;
    if (cleanCode.length < 3) {
      notify('Código inválido', 'Usa al menos 3 caracteres alfanuméricos.', 'warning');
      return;
    }
    if (numericValue <= 0) {
      notify('Descuento inválido', 'El valor debe ser mayor que 0.', 'warning');
      return;
    }
    if (db.coupons.some((c) => c.code.toUpperCase() === cleanCode)) {
      notify('Código duplicado', 'Ya existe un cupón con ese código.', 'warning');
      return;
    }

    const newCoupon: Coupon = {
      id: `cup-${Date.now()}`,
      code: cleanCode,
      description: description.trim() || (discountType === 'percent' ? `${numericValue}% de descuento` : `Descuento fijo de ${formatCurrency(numericValue, db.settings.currencyCode)}`),
      discountType,
      discountValue: discountType === 'percent' ? Math.min(100, numericValue) : numericValue,
      minAmount: Math.max(0, Number(minAmount) || 0),
      maxUses: Number(maxUses) > 0 ? Number(maxUses) : undefined,
      usedCount: 0,
      expiresAt: expiresAt || undefined,
      active: true,
      createdAt: new Date().toISOString(),
    };

    upsertCoupon(newCoupon);
    setCode('');
    setDescription('');
    setDiscountValue('15');
    setMinAmount('0');
    setMaxUses('30');
    setExpiresAt('');
    setShowCouponForm(false);
  };

  const handleSaveRules = (e: React.FormEvent) => {
    e.preventDefault();
    const visits = Math.max(2, Math.min(20, Math.round(Number(visitsRequired) || 5)));
    const val = Math.max(1, Number(rewardValue) || 0);
    updateSettings({
      ...db.settings,
      loyalty: {
        visitsRequired: visits,
        rewardType,
        rewardValue: rewardType === 'percent' ? Math.min(100, val) : val,
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Top KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <p className="text-xs font-semibold text-slate-500">Clientes registrados</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{summary.totalClients}</p>
        </div>
        <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 shadow-card">
          <p className="text-xs font-semibold text-amber-800 flex items-center gap-1">
            <Gift className="w-3.5 h-3.5" /> Con premio listo
          </p>
          <p className="text-2xl font-extrabold text-amber-900 mt-1 tabular-nums">{summary.readyCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <p className="text-xs font-semibold text-slate-500">Premios canjeados</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{summary.totalRedeemed}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <p className="text-xs font-semibold text-slate-500">Cupones activos</p>
          <p className="text-2xl font-extrabold text-sky-700 mt-1 tabular-nums">{summary.activeCoupons}</p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-card w-full sm:w-fit overflow-x-auto no-scrollbar">
        {[
          { id: 'clientes' as LoyaltyTab, label: 'Visitas por Placa', icon: Gift },
          { id: 'cupones' as LoyaltyTab, label: 'Cupones y Promos', icon: TicketPercent },
          { id: 'reglas' as LoyaltyTab, label: 'Regla de Fidelidad', icon: Sparkles },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition shrink-0',
                active
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              )}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CLIENTES Y VISITAS */}
      {tab === 'clientes' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'todos' as CustomerFilter, label: 'Todos' },
                { id: 'premio' as CustomerFilter, label: `Premio listo (${summary.readyCount})` },
                { id: 'proximos' as CustomerFilter, label: 'Próximos a ganar' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCustomerFilter(f.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition',
                    customerFilter === f.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar placa, nombre o tel..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-sky-500 outline-none text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredCustomers.map(({ customer, progress }) => (
              <div
                key={customer.plate}
                className={cn(
                  'bg-white rounded-2xl border p-4 shadow-card flex flex-col gap-3.5 animate-fade-in',
                  progress.rewardAvailable ? 'border-amber-300 ring-1 ring-amber-100' : 'border-slate-200/90'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlateBadge plate={customer.plate} vehicleType={customer.vehicleType} />
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 truncate">{customer.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {VEHICLE_LABELS[customer.vehicleType]} · {customer.phone}
                      </p>
                    </div>
                  </div>
                  {progress.rewardAvailable && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-extrabold uppercase tracking-wide shrink-0">
                      <Sparkles className="w-3 h-3" /> Gratis
                    </span>
                  )}
                </div>

                {/* Loyalty Stamp Card */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center justify-between text-[11px] mb-2">
                    <span className="font-semibold text-slate-600">
                      {progress.rewardAvailable
                        ? `¡Meta alcanzada! (${progress.required + 1}.º lavado premia)`
                        : `Progreso: ${progress.currentCycleVisits} de ${progress.required} lavados`}
                    </span>
                    <span className="font-mono font-bold text-slate-700">
                      {progress.currentCycleVisits}/{progress.required}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {Array.from({ length: progress.required }).map((_, idx) => {
                      const filled = idx < progress.currentCycleVisits;
                      return (
                        <div
                          key={idx}
                          className={cn(
                            'w-8 h-8 rounded-lg border flex items-center justify-center text-xs font-bold transition',
                            filled
                              ? 'bg-sky-600 border-sky-600 text-white shadow-sm'
                              : 'bg-white border-dashed border-slate-300 text-slate-300'
                          )}
                        >
                          {filled ? <Check className="w-4 h-4 stroke-[3]" /> : idx + 1}
                        </div>
                      );
                    })}
                    <div
                      className={cn(
                        'h-8 px-2.5 rounded-lg border flex items-center justify-center gap-1 text-[11px] font-extrabold',
                        progress.rewardAvailable
                          ? 'bg-gradient-to-r from-amber-400 to-orange-400 border-amber-500 text-slate-950 shadow-sm'
                          : 'bg-amber-50/50 border-dashed border-amber-300 text-amber-600'
                      )}
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span>#{progress.required + 1}</span>
                    </div>
                  </div>
                </div>

                {/* Footer Stats + Jump to POS */}
                <div className="flex items-center justify-between pt-1 text-xs">
                  <div className="text-slate-500">
                    <span className="font-bold text-slate-800">
                      {formatCurrency(customer.totalSpent, db.settings.currencyCode)}
                    </span>{' '}
                    · {customer.paidVisits} pagos · Últ. {formatShortDate(customer.lastVisitAt)}
                  </div>
                  <button
                    type="button"
                    onClick={() => openPosWithPlate(customer.plate)}
                    className={cn(
                      'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition shrink-0',
                      progress.rewardAvailable
                        ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                        : 'bg-sky-50 hover:bg-sky-100 text-sky-700'
                    )}
                  >
                    {progress.rewardAvailable ? 'Canjear' : 'Registrar'}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: CUPONES Y PROMOS */}
      {tab === 'cupones' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/90 shadow-card p-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Cupones y Promociones</h2>
              <p className="text-xs text-slate-500">
                Crea descuentos por porcentaje o monto fijo para aplicarlos desde el POS.
              </p>
            </div>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => setShowCouponForm((v) => !v)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm transition shrink-0"
              >
                <Plus className="w-4 h-4" />
                {showCouponForm ? 'Cerrar formulario' : 'Nuevo Cupón'}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold">
                <Lock className="w-3.5 h-3.5" /> Solo Admin crea/edita
              </span>
            )}
          </div>

          {showCouponForm && isAdmin && (
            <form
              onSubmit={handleCreateCoupon}
              className="bg-white rounded-2xl border border-sky-200 shadow-card p-5 space-y-4 animate-fade-in"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Generar nuevo cupón</h3>
                <button
                  type="button"
                  onClick={() => setCode(generateRandomCouponCode())}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-800"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Generar código
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Código *</label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="Ej: VERANO20"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono uppercase text-sm focus:border-sky-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tipo de descuento</label>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:border-sky-500 outline-none"
                  >
                    <option value="percent">Porcentaje (%)</option>
                    <option value="fixed">Monto fijo ({db.settings.currencyCode})</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Valor ({discountType === 'percent' ? '%' : db.settings.currencyCode}) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={discountType === 'percent' ? 100 : undefined}
                    required
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-sky-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Compra mínima</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={minAmount}
                    onChange={(e) => setMinAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-sky-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Límite de usos</label>
                  <input
                    type="number"
                    min={1}
                    value={maxUses}
                    onChange={(e) => setMaxUses(e.target.value)}
                    placeholder="Ilimitado"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-sky-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Vence el (opcional)</label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-sky-500 outline-none"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-bold text-slate-600 mb-1">Descripción</label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ej: Promoción especial de entre semana..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-sky-500 outline-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCouponForm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm"
                >
                  Guardar cupón
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {db.coupons.map((coupon) => (
              <div
                key={coupon.id}
                className={cn(
                  'bg-white rounded-2xl border p-4 shadow-card flex flex-col justify-between gap-3 transition',
                  coupon.active ? 'border-slate-200/90' : 'border-slate-200 opacity-65'
                )}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 border border-dashed border-sky-300 text-sky-800 font-mono font-bold text-sm">
                      <Tag className="w-3.5 h-3.5" />
                      {coupon.code}
                    </div>
                    <span className="text-lg font-extrabold text-emerald-700 tabular-nums">
                      {coupon.discountType === 'percent'
                        ? `-${coupon.discountValue}%`
                        : `-${formatCurrency(coupon.discountValue, db.settings.currencyCode)}`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-snug">{coupon.description}</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span>
                      Usos: <strong className="text-slate-700">{coupon.usedCount}</strong>
                      {coupon.maxUses ? `/${coupon.maxUses}` : ''}
                    </span>
                    {coupon.minAmount > 0 && (
                      <span>Mín: {formatCurrency(coupon.minAmount, db.settings.currencyCode)}</span>
                    )}
                    {coupon.expiresAt && <span>Vence: {coupon.expiresAt}</span>}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyCode(coupon.code)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
                  >
                    {copiedCode === coupon.code ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" /> Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copiar
                      </>
                    )}
                  </button>
                  {isAdmin && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleCouponActive(coupon.id)}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg text-xs font-bold transition border',
                          coupon.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                        )}
                      >
                        {coupon.active ? 'Activo' : 'Pausado'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCoupon(coupon.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        title="Eliminar cupón"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: REGLAS DEL PROGRAMA */}
      {tab === 'reglas' && (
        <form
          onSubmit={handleSaveRules}
          className="max-w-xl bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Configuración de Fidelización</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Define cuántos lavados pagados necesita una placa para desbloquear su premio automático.
              </p>
            </div>
            {!isAdmin && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold shrink-0">
                <Lock className="w-3 h-3" /> Solo Admin
              </span>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                Lavados pagados requeridos (actual: {db.settings.loyalty.visitsRequired} → el #{db.settings.loyalty.visitsRequired + 1} recibe premio)
              </label>
              <input
                type="number"
                min={2}
                max={20}
                disabled={!isAdmin}
                value={visitsRequired}
                onChange={(e) => setVisitsRequired(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50 disabled:text-slate-500 outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">Tipo de beneficio</label>
              <select
                disabled={!isAdmin}
                value={rewardType}
                onChange={(e) => setRewardType(e.target.value as LoyaltyRewardType)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-500 outline-none focus:border-sky-500"
              >
                <option value="free_basic">Lavado Básico GRATIS (recomendado)</option>
                <option value="percent">Descuento porcentual (%)</option>
                <option value="fixed">Descuento monto fijo ({db.settings.currencyCode})</option>
              </select>
            </div>

            {rewardType !== 'free_basic' && (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  Valor del descuento ({rewardType === 'percent' ? '%' : db.settings.currencyCode})
                </label>
                <input
                  type="number"
                  min={1}
                  disabled={!isAdmin}
                  value={rewardValue}
                  onChange={(e) => setRewardValue(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm disabled:bg-slate-50 disabled:text-slate-500 outline-none focus:border-sky-500"
                />
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
            <strong>Resumen de la regla:</strong> Al acumular{' '}
            <strong>{Number(visitsRequired) || 5} lavados pagados</strong> con la misma placa, el{' '}
            <strong>#{(Number(visitsRequired) || 5) + 1}</strong> tendrá{' '}
            {rewardType === 'free_basic'
              ? 'un Lavado Básico GRATIS.'
              : rewardType === 'percent'
              ? `un ${rewardValue}% de descuento.`
              : `un descuento fijo de ${formatCurrency(Number(rewardValue) || 0, db.settings.currencyCode)}.`}
          </div>

          {isAdmin && (
            <button
              type="submit"
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold shadow-sm transition"
            >
              Guardar regla de fidelización
            </button>
          )}
        </form>
      )}
    </div>
  );
};
