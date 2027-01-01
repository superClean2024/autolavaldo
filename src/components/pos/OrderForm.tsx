import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bike,
  Camera,
  Car,
  Check,
  Gift,
  Lock,
  Phone,
  Plus,
  Sparkles,
  Tag,
  Truck,
  User,
  UserCog,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  cn,
  computeLoyaltyDiscount,
  formatCurrency,
  getLoyaltyProgress,
  normalizePlate,
  toLocalDateInputValue,
  validateCoupon,
  VEHICLE_LABELS,
} from '../../lib/utils';
import type { OrderServiceLine, VehicleType } from '../../types';
import { PlateBadge } from '../ui/PlateBadge';
import { AnimatedCurrency } from '../ui/AnimatedNumber';
import { TRANSITION_BASE } from '../../lib/motion';
import { PlateScannerModal } from './PlateScannerModal';

interface OrderFormProps {
  onOrderCreated?: () => void;
}

const VEHICLE_OPTIONS: { id: VehicleType; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'auto', label: 'Automóvil', icon: Car },
  { id: 'suv', label: 'Camioneta/SUV', icon: Truck },
  { id: 'moto', label: 'Moto', icon: Bike },
];

export const OrderForm: React.FC<OrderFormProps> = ({ onOrderCreated }) => {
  const { db, isAdmin, prefillPlate, setPrefillPlate, createOrder, notify } = useApp();

  const [plate, setPlate] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('auto');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedLines, setSelectedLines] = useState<Record<string, number>>({});
  const [includeOther, setIncludeOther] = useState(false);
  const [otherDescription, setOtherDescription] = useState('');
  const [otherPrice, setOtherPrice] = useState('');
  const [assignedOperatorId, setAssignedOperatorId] = useState<string>('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null);
  const [redeemLoyalty, setRedeemLoyalty] = useState(false);
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const activeServices = useMemo(
    () => db.services.filter((s) => s.active && (s.availableFor?.[vehicleType] ?? true)),
    [db.services, vehicleType]
  );
  const activeCoupons = useMemo(() => {
    const today = toLocalDateInputValue(new Date());
    return db.coupons.filter((c) => {
      if (!c.active) return false;
      if (c.expiresAt && c.expiresAt < today) return false;
      if (c.maxUses !== undefined && c.maxUses > 0 && c.usedCount >= c.maxUses) return false;
      return true;
    });
  }, [db.coupons]);
  const activeOperators = useMemo(() => db.operators.filter((op) => op.active), [db.operators]);

  // Carga actual de vehículos activos por operador para equilibrar asignaciones
  const operatorActiveLoad = useMemo(() => {
    const counts: Record<string, number> = {};
    db.orders.forEach((o) => {
      if (o.status !== 'entregado' && o.assignedOperatorId) {
        counts[o.assignedOperatorId] = (counts[o.assignedOperatorId] ?? 0) + 1;
      }
    });
    return counts;
  }, [db.orders]);

  // Prefill when coming from Fidelidad tab
  useEffect(() => {
    if (!prefillPlate) return;
    const normalized = normalizePlate(prefillPlate);
    setPlate(normalized);
    const existing = db.customers.find((c) => c.plate === normalized);
    if (existing) {
      setCustomerName(existing.name);
      setCustomerPhone(existing.phone);
      setVehicleType(existing.vehicleType);
      const prog = getLoyaltyProgress(existing, db.settings.loyalty);
      if (prog.rewardAvailable) {
        setRedeemLoyalty(true);
        const compatible = db.services.filter(
          (s) => s.active && (s.availableFor?.[existing.vehicleType] ?? true)
        );
        const basicSvc = compatible.find((s) => s.isBasicRewardEligible) ?? compatible[0];
        if (basicSvc) {
          setSelectedLines({ [basicSvc.id]: basicSvc.prices[existing.vehicleType] });
        }
      }
    }
    setPrefillPlate(null);
  }, [prefillPlate, db.customers, db.services, db.settings.loyalty, setPrefillPlate]);

  // Matching existing customer by plate
  const matchedCustomer = useMemo(() => {
    if (!plate) return undefined;
    return db.customers.find((c) => c.plate === plate);
  }, [db.customers, plate]);

  const loyaltyProgress = useMemo(
    () => getLoyaltyProgress(matchedCustomer, db.settings.loyalty),
    [matchedCustomer, db.settings.loyalty]
  );

  // When typing a known plate, auto-populate contact info & vehicle type
  const handlePlateChange = (raw: string) => {
    const clean = normalizePlate(raw);
    setPlate(clean);
    setErrorMsg(null);
    const found = db.customers.find((c) => c.plate === clean);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
      setVehicleType(found.vehicleType);
      // Re-price any selected services for that vehicle type, removing incompatible ones
      setSelectedLines((prev) => {
        const next: Record<string, number> = {};
        Object.keys(prev).forEach((svcId) => {
          const svc = db.services.find((s) => s.id === svcId);
          if (svc && (svc.availableFor?.[found.vehicleType] ?? true)) {
            next[svcId] = svc.prices[found.vehicleType];
          }
        });
        return next;
      });
    } else {
      setRedeemLoyalty(false);
    }
  };

  const handleVehicleChange = (nextType: VehicleType) => {
    setVehicleType(nextType);
    const removedNames: string[] = [];
    // Update prices and automatically drop services not available for nextType
    setSelectedLines((prev) => {
      const next: Record<string, number> = {};
      Object.keys(prev).forEach((svcId) => {
        const svc = db.services.find((s) => s.id === svcId);
        if (!svc) return;
        if (svc.availableFor?.[nextType] ?? true) {
          next[svcId] = svc.prices[nextType];
        } else {
          removedNames.push(svc.name);
        }
      });
      return next;
    });
    if (removedNames.length > 0) {
      notify(
        'Servicios ajustados',
        `Se quitó ${removedNames.join(', ')} (no disponible para ${VEHICLE_LABELS[nextType]}).`,
        'info'
      );
    }
  };

  const toggleService = (serviceId: string) => {
    setErrorMsg(null);
    setSelectedLines((prev) => {
      if (serviceId in prev) {
        const copy = { ...prev };
        delete copy[serviceId];
        return copy;
      }
      const svc = db.services.find((s) => s.id === serviceId);
      if (!svc) return prev;
      return { ...prev, [serviceId]: svc.prices[vehicleType] };
    });
  };

  const updateLinePrice = (serviceId: string, rawValue: string) => {
    const numeric = Math.max(0, Number(rawValue.replace(/[^\d.]/g, '')) || 0);
    setSelectedLines((prev) => ({ ...prev, [serviceId]: numeric }));
  };

  const orderLines: OrderServiceLine[] = useMemo(() => {
    const catalogLines = Object.entries(selectedLines).map(([serviceId, price]) => {
      const svc = db.services.find((s) => s.id === serviceId);
      return {
        serviceId,
        name: svc?.name ?? 'Servicio',
        price,
      };
    });
    if (includeOther) {
      const customPrice = Math.max(0, Number(otherPrice) || 0);
      const desc = otherDescription.trim();
      catalogLines.push({
        serviceId: 'svc-otros',
        name: desc ? `Otros: ${desc}` : 'Otros',
        price: customPrice,
      });
    }
    return catalogLines;
  }, [selectedLines, db.services, includeOther, otherDescription, otherPrice]);

  const subtotal = useMemo(() => orderLines.reduce((sum, l) => sum + l.price, 0), [orderLines]);

  const loyaltyDiscount = useMemo(() => {
    if (!redeemLoyalty || !loyaltyProgress.rewardAvailable || orderLines.length === 0) return 0;
    return computeLoyaltyDiscount(orderLines, db.services, vehicleType, db.settings.loyalty);
  }, [redeemLoyalty, loyaltyProgress.rewardAvailable, orderLines, db.services, vehicleType, db.settings.loyalty]);

  const subtotalAfterLoyalty = Math.max(0, subtotal - loyaltyDiscount);

  const appliedCoupon = useMemo(() => {
    if (!appliedCouponCode) return undefined;
    return db.coupons.find((c) => c.code.toUpperCase() === appliedCouponCode.toUpperCase());
  }, [appliedCouponCode, db.coupons]);

  const couponCheck = useMemo(() => {
    if (!appliedCouponCode) return { valid: false, discount: 0, reason: undefined };
    return validateCoupon(appliedCoupon, subtotalAfterLoyalty);
  }, [appliedCouponCode, appliedCoupon, subtotalAfterLoyalty]);

  const couponDiscount = couponCheck.valid ? couponCheck.discount : 0;
  const total = Math.max(0, subtotal - loyaltyDiscount - couponDiscount);

  const handleToggleCoupon = (couponCode: string) => {
    if (appliedCouponCode?.toUpperCase() === couponCode.toUpperCase()) {
      setAppliedCouponCode(null);
      return;
    }
    const found = activeCoupons.find((c) => c.code.toUpperCase() === couponCode.toUpperCase());
    const check = validateCoupon(found, subtotalAfterLoyalty);
    if (!check.valid) {
      notify('Cupón no aplicable', check.reason, 'warning');
      return;
    }
    setAppliedCouponCode(couponCode);
    notify(
      'Cupón aplicado',
      `${couponCode} descontó ${formatCurrency(check.discount, db.settings.currencyCode)}`,
      'success'
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (plate.length < 4) {
      setErrorMsg('Ingresa una placa válida (mínimo 4 caracteres).');
      return;
    }
    if (!customerName.trim()) {
      setErrorMsg('Ingresa el nombre del cliente.');
      return;
    }
    if (customerPhone.replace(/\D/g, '').length < 7) {
      setErrorMsg('Ingresa un número de WhatsApp válido.');
      return;
    }
    if (orderLines.length === 0) {
      setErrorMsg('Selecciona al menos un servicio o agrega un servicio en "Otros".');
      return;
    }
    if (includeOther && !otherDescription.trim()) {
      setErrorMsg('Ingresa la descripción para el servicio "Otros".');
      return;
    }
    if (includeOther && (Number(otherPrice) || 0) <= 0) {
      setErrorMsg('Ingresa un valor mayor a 0 para el servicio "Otros".');
      return;
    }
    if (!assignedOperatorId) {
      setErrorMsg('Debes seleccionar el operador asignado al servicio.');
      return;
    }

    const selectedOperator = db.operators.find((op) => op.id === assignedOperatorId);
    if (!selectedOperator) {
      setErrorMsg('El operador seleccionado no es válido. Elige uno disponible.');
      return;
    }

    createOrder({
      plate,
      customerName,
      customerPhone,
      vehicleType,
      items: orderLines,
      couponCode: couponCheck.valid && appliedCoupon ? appliedCoupon.code : undefined,
      couponDiscount,
      loyaltyRedeemed: redeemLoyalty && loyaltyProgress.rewardAvailable && loyaltyDiscount > 0,
      loyaltyDiscount,
      assignedOperatorId: selectedOperator?.id,
      assignedOperatorName: selectedOperator?.name,
      notes,
    });

    // Reset form
    setPlate('');
    setCustomerName('');
    setCustomerPhone('');
    setSelectedLines({});
    setIncludeOther(false);
    setOtherDescription('');
    setOtherPrice('');
    setAssignedOperatorId('');
    setAppliedCouponCode(null);
    setRedeemLoyalty(false);
    setNotes('');
    setErrorMsg(null);
    onOrderCreated?.();
  };

  const rewardLabel =
    db.settings.loyalty.rewardType === 'free_basic'
      ? `¡${loyaltyProgress.required + 1}.º Lavado Básico GRATIS!`
      : db.settings.loyalty.rewardType === 'percent'
      ? `¡${db.settings.loyalty.rewardValue}% de descuento disponible!`
      : `¡${formatCurrency(db.settings.loyalty.rewardValue, db.settings.currencyCode)} de descuento disponible!`;

  return (
    <>
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-gradient-to-r from-slate-50/80 to-white">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shadow-sm">
            <Plus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
              Nueva Orden de Lavado
            </h2>
            <p className="text-[11px] text-slate-500">Auto-detecta clientes frecuentes por placa</p>
          </div>
        </div>
        {plate && <PlateBadge plate={plate} vehicleType={vehicleType} size="sm" />}
      </div>

      <div className="p-4 sm:p-5 space-y-5">
        {/* Placa + Tipo de vehículo */}
        <div className="space-y-3">
          <div>
            <label htmlFor="pos-plate" className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
              Placa del vehículo *
            </label>
            <div className="flex items-stretch gap-2">
              <input
                id="pos-plate"
                type="text"
                value={plate}
                onChange={(e) => handlePlateChange(e.target.value)}
                placeholder="Ej: ABC123"
                maxLength={10}
                autoComplete="off"
                className="flex-1 min-w-0 px-4 py-3 rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none font-mono font-bold text-lg tracking-[0.14em] uppercase text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-400 transition"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                title="Tomar foto o escanear placa"
                className="inline-flex flex-col items-center justify-center gap-0.5 px-3.5 py-2 rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold text-[11px] transition shrink-0"
              >
                <Camera className="w-5 h-5" />
                <span>Escanear</span>
              </button>
            </div>
          </div>

          {/* Live Loyalty Alert */}
          <AnimatePresence initial={false}>
            {matchedCustomer && (
              <motion.div
                key="loyalty-alert"
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={TRANSITION_BASE}
                className={cn(
                  'p-3.5 rounded-xl border flex flex-col gap-2.5',
                  loyaltyProgress.rewardAvailable
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-sky-50/70 border-sky-200 text-sky-950'
                )}
              >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Gift
                    className={cn(
                      'w-4 h-4 shrink-0',
                      loyaltyProgress.rewardAvailable ? 'text-amber-600' : 'text-sky-600'
                    )}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-tight">
                      {loyaltyProgress.rewardAvailable
                        ? `Cliente frecuente · ${rewardLabel}`
                        : `Cliente frecuente (${loyaltyProgress.currentCycleVisits}/${loyaltyProgress.required} lavados)`}
                    </p>
                    <p className="text-[11px] opacity-80 mt-0.5">
                      {loyaltyProgress.rewardAvailable
                        ? `Acumuló ${matchedCustomer.paidVisits} lavados pagados.`
                        : `Le falta${loyaltyProgress.remaining === 1 ? '' : 'n'} ${loyaltyProgress.remaining} lavado${loyaltyProgress.remaining === 1 ? '' : 's'} para su premio.`}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-white/80 border border-current/15 shrink-0">
                  {loyaltyProgress.currentCycleVisits}/{loyaltyProgress.required}
                </span>
              </div>

              {loyaltyProgress.rewardAvailable && (
                <label className="flex items-center gap-2.5 cursor-pointer bg-white/80 border border-amber-200 rounded-lg px-3 py-2 text-xs font-semibold hover:bg-white transition">
                  <input
                    type="checkbox"
                    checked={redeemLoyalty}
                    onChange={(e) => setRedeemLoyalty(e.target.checked)}
                    className="w-4 h-4 rounded accent-amber-600"
                  />
                  <span className="flex-1">Canjear premio de fidelidad en esta orden</span>
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                </label>
              )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Tipo de vehículo */}
          <div>
            <span className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
              Tipo de vehículo *
            </span>
            <div className="grid grid-cols-3 gap-2">
              {VEHICLE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = vehicleType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleVehicleChange(opt.id)}
                    className={cn(
                      'flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl border text-xs font-semibold transition',
                      active
                        ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:bg-sky-50/40'
                    )}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="truncate max-w-full">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Cliente & WhatsApp */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="pos-name" className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
              Nombre del cliente *
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="pos-name"
                type="text"
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Ej: Carlos Mendoza"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none transition"
              />
            </div>
          </div>
          <div>
            <label htmlFor="pos-phone" className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
              WhatsApp cliente *
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="pos-phone"
                type="tel"
                inputMode="tel"
                value={customerPhone}
                onChange={(e) => {
                  setCustomerPhone(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Ej: 3104567890"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none transition"
              />
            </div>
          </div>
        </div>

        {/* Servicios y combos */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-2">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Servicios / Combos ({VEHICLE_LABELS[vehicleType]}) *
            </span>
            {!isAdmin && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 shrink-0">
                <Lock className="w-3 h-3" /> Precios fijos (Operador)
              </span>
            )}
          </div>
          <div className="space-y-2">
            {activeServices.map((svc) => {
              const selected = svc.id in selectedLines;
              const linePrice = selected ? selectedLines[svc.id] : svc.prices[vehicleType];
              return (
                <div
                  key={svc.id}
                  className={cn(
                    'rounded-xl border transition',
                    selected
                      ? 'border-sky-400 bg-sky-50/50 ring-1 ring-sky-200'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  )}
                >
                  <div className="flex items-center gap-3 p-3">
                    <button
                      type="button"
                      onClick={() => toggleService(svc.id)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left"
                    >
                      <span
                        className={cn(
                          'w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition',
                          selected
                            ? 'bg-sky-600 border-sky-600 text-white'
                            : 'bg-white border-slate-300'
                        )}
                      >
                        {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900">{svc.name}</span>
                          {svc.isBasicRewardEligible && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Premio 6.º
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">{svc.durationMin} min · {svc.description}</p>
                      </div>
                    </button>

                    {/* Price display / editable for Admin */}
                    {selected && isAdmin ? (
                      <div className="shrink-0">
                        <label className="sr-only" htmlFor={`price-${svc.id}`}>
                          Precio {svc.name}
                        </label>
                        <input
                          id={`price-${svc.id}`}
                          type="number"
                          min={0}
                          step={500}
                          value={linePrice}
                          onChange={(e) => updateLinePrice(svc.id, e.target.value)}
                          className="w-24 sm:w-28 px-2.5 py-1.5 rounded-lg border border-sky-300 bg-white text-right text-sm font-bold text-slate-900 focus:border-sky-600 focus:ring-2 focus:ring-sky-500/20 outline-none"
                          title="Editar precio para esta orden"
                        />
                      </div>
                    ) : (
                      <span className={cn('text-sm font-bold shrink-0 tabular-nums', selected ? 'text-sky-700' : 'text-slate-700')}>
                        {formatCurrency(linePrice, db.settings.currencyCode)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Opción "Otros" para servicios fuera del catálogo */}
            <div
              className={cn(
                'rounded-xl border transition',
                includeOther
                  ? 'border-sky-400 bg-sky-50/50 ring-1 ring-sky-200'
                  : 'border-dashed border-slate-300 bg-slate-50/40 hover:border-slate-400'
              )}
            >
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setIncludeOther((v) => !v);
                }}
                className="w-full flex items-center gap-3 p-3 text-left"
              >
                <span
                  className={cn(
                    'w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition',
                    includeOther
                      ? 'bg-sky-600 border-sky-600 text-white'
                      : 'bg-white border-slate-300'
                  )}
                >
                  {includeOther && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="text-sm font-semibold text-slate-900">Otros</span>
                  <p className="text-[11px] text-slate-500">
                    Servicio adicional que no está en el catálogo
                  </p>
                </div>
                {includeOther && (Number(otherPrice) || 0) > 0 && (
                  <span className="text-sm font-bold text-sky-700 shrink-0 tabular-nums">
                    {formatCurrency(Number(otherPrice) || 0, db.settings.currencyCode)}
                  </span>
                )}
              </button>

              <AnimatePresence initial={false}>
                {includeOther && (
                  <motion.div
                    key="other-fields"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={TRANSITION_BASE}
                    className="overflow-hidden"
                  >
                    <div className="px-3 pb-3 pt-1 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-7">
                    <label
                      htmlFor="pos-other-desc"
                      className="block text-[10px] font-bold uppercase text-slate-500 mb-1"
                    >
                      Descripción del servicio *
                    </label>
                    <input
                      id="pos-other-desc"
                      type="text"
                      value={otherDescription}
                      onChange={(e) => {
                        setOtherDescription(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Ej: Quitar resina, limpieza baúl..."
                      className="w-full px-3 py-2 rounded-lg border border-sky-300 bg-white text-base sm:text-xs font-medium outline-none focus:border-sky-600"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="pos-other-price"
                      className="block text-[10px] font-bold uppercase text-slate-500 mb-1"
                    >
                      Valor ({db.settings.currencyCode}) *
                    </label>
                    <input
                      id="pos-other-price"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={otherPrice}
                      onChange={(e) => {
                        setOtherPrice(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Ej: 15000"
                      className="w-full px-3 py-2 rounded-lg border border-sky-300 bg-white text-right text-base sm:text-xs font-bold tabular-nums outline-none focus:border-sky-600"
                    />
                  </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Cupón / Promoción (solo se muestra si hay cupones activos; solo selección/deselección) */}
        {activeCoupons.length > 0 && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-sky-600" />
                Cupón o promoción
              </span>
              {appliedCouponCode && (
                <button
                  type="button"
                  onClick={() => setAppliedCouponCode(null)}
                  className="text-[11px] font-semibold text-rose-600 hover:underline flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" /> Quitar selección
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activeCoupons.map((cup) => {
                const isSelected = appliedCouponCode?.toUpperCase() === cup.code.toUpperCase();
                return (
                  <button
                    key={cup.id}
                    type="button"
                    onClick={() => handleToggleCoupon(cup.code)}
                    disabled={subtotal === 0 && !isSelected}
                    className={cn(
                      'p-2.5 rounded-xl border text-left transition flex items-start gap-2.5 disabled:opacity-50',
                      isSelected
                        ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-200'
                        : 'bg-white border-slate-200 hover:border-sky-300'
                    )}
                  >
                    <span
                      className={cn(
                        'w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 transition',
                        isSelected
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-300'
                      )}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-xs font-bold text-slate-900 truncate">
                          {cup.code}
                        </span>
                        <span className="text-[11px] font-extrabold text-emerald-700 shrink-0 tabular-nums">
                          {cup.discountType === 'percent'
                            ? `-${cup.discountValue}%`
                            : `-${formatCurrency(cup.discountValue, db.settings.currencyCode)}`}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{cup.description}</p>
                      {cup.minAmount > 0 && (
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          Mín: {formatCurrency(cup.minAmount, db.settings.currencyCode)}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {appliedCouponCode && (
              <p
                className={cn(
                  'text-xs font-medium',
                  couponCheck.valid ? 'text-emerald-700' : 'text-rose-600'
                )}
              >
                {couponCheck.valid
                  ? `✓ Cupón ${appliedCouponCode} aplicado (-${formatCurrency(couponDiscount, db.settings.currencyCode)})`
                  : couponCheck.reason}
              </p>
            )}
          </div>
        )}

        {/* Operador asignado (obligatorio) */}
        <div>
          <label htmlFor="pos-operator" className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
            <span className="flex items-center gap-1.5">
              <UserCog className="w-3.5 h-3.5 text-sky-600" />
              Asignar a operador *
            </span>
            <span className="text-[10px] font-medium normal-case tracking-normal text-slate-400">
              {activeOperators.length} disponible{activeOperators.length === 1 ? '' : 's'}
            </span>
          </label>
          <select
            id="pos-operator"
            required
            value={assignedOperatorId}
            onChange={(e) => {
              setAssignedOperatorId(e.target.value);
              setErrorMsg(null);
            }}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm font-medium text-slate-800 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none transition"
          >
            <option value="">Selecciona un operador...</option>
            {activeOperators.map((op) => {
              const load = operatorActiveLoad[op.id] ?? 0;
              return (
                <option key={op.id} value={op.id}>
                  {op.name} — {load === 0 ? 'Libre' : `${load} en curso`}
                  {op.specialty ? ` (${op.specialty})` : ''}
                </option>
              );
            })}
          </select>
        </div>

        {/* Notas */}
        <div>
          <label htmlFor="pos-notes" className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
            Observaciones (opcional)
          </label>
          <input
            id="pos-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej: Mancha en asiento, dejar llave en caja..."
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none transition"
          />
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {/* Total Summary & CTA */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="space-y-1 text-sm">
            <div className="flex justify-between text-slate-500">
              <span>Subtotal ({orderLines.length} servicio{orderLines.length === 1 ? '' : 's'})</span>
              <span className="tabular-nums font-medium">{formatCurrency(subtotal, db.settings.currencyCode)}</span>
            </div>
            {loyaltyDiscount > 0 && (
              <div className="flex justify-between text-amber-700">
                <span className="flex items-center gap-1">
                  <Gift className="w-3.5 h-3.5" /> Premio fidelidad
                </span>
                <span className="tabular-nums font-semibold">
                  -{formatCurrency(loyaltyDiscount, db.settings.currencyCode)}
                </span>
              </div>
            )}
            {couponDiscount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span className="flex items-center gap-1">
                  <Tag className="w-3.5 h-3.5" /> Cupón {appliedCouponCode}
                </span>
                <span className="tabular-nums font-semibold">
                  -{formatCurrency(couponDiscount, db.settings.currencyCode)}
                </span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-dashed border-slate-200">
              <span className="font-bold text-slate-900">Total a cobrar</span>
              <span className="text-2xl font-extrabold text-sky-700 tabular-nums">
                <AnimatedCurrency value={total} currencyCode={db.settings.currencyCode} />
              </span>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-700 hover:to-cyan-700 text-white font-bold text-sm shadow-sm active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Registrar Orden ({formatCurrency(total, db.settings.currencyCode)})
          </button>
        </div>
      </div>
    </form>

    <PlateScannerModal
      isOpen={scannerOpen}
      onClose={() => setScannerOpen(false)}
      onPlateConfirmed={(detectedPlate) => {
        handlePlateChange(detectedPlate);
        const existing = db.customers.find((c) => c.plate === detectedPlate);
        notify(
          `Placa ${detectedPlate} cargada`,
          existing
            ? `Cliente frecuente detectado: ${existing.name}.`
            : 'Puedes continuar registrando el servicio.',
          'success'
        );
      }}
    />
    </>
  );
};
