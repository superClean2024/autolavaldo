import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  HandCoins,
  Percent,
  ReceiptText,
  UserCog,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  cn,
  exportSettlementToCSV,
  formatCurrency,
  formatDateTime,
  getLoanRemainingBalance,
  STATUS_LABELS,
  toLocalDateTimeInputValue,
} from '../../lib/utils';
import { PlateBadge } from '../ui/PlateBadge';
import { RoleLockCard } from '../ui/RoleLockCard';
import { StatusBadge } from '../ui/StatusBadge';
import { AnimatedCurrency } from '../ui/AnimatedNumber';

type QuickRange = 'hoy' | '7d' | '30d' | 'todo';

interface DetailedLine {
  orderId: string;
  orderDateIso: string;
  plate: string;
  vehicleType: 'auto' | 'suv' | 'moto';
  status: 'en_espera' | 'lavando' | 'listo' | 'entregado';
  serviceId: string;
  serviceName: string;
  servicePrice: number;
  percent: number;
  commission: number;
}

function getDefaultRange(preset: QuickRange): { start: string; end: string } {
  const now = new Date();
  const end = new Date(now);
  end.setHours(23, 59, 0, 0);

  const start = new Date(now);
  if (preset === 'hoy') {
    start.setHours(0, 0, 0, 0);
  } else if (preset === '7d') {
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
  } else if (preset === '30d') {
    start.setDate(start.getDate() - 29);
    start.setHours(0, 0, 0, 0);
  } else {
    start.setFullYear(start.getFullYear() - 2);
    start.setHours(0, 0, 0, 0);
  }
  return {
    start: toLocalDateTimeInputValue(start),
    end: toLocalDateTimeInputValue(end),
  };
}

export const SettlementView: React.FC = () => {
  const { db, isAdmin, updateServiceCommission, finalizeSettlement, notify } = useApp();

  const initial = getDefaultRange('30d');
  const [periodStart, setPeriodStart] = useState(initial.start);
  const [periodEnd, setPeriodEnd] = useState(initial.end);
  const [onlyDelivered, setOnlyDelivered] = useState(false);
  const [showPercentages, setShowPercentages] = useState(true);
  const [selectedOperatorId, setSelectedOperatorId] = useState<string>(
    () => db.operators[0]?.id ?? ''
  );

  useEffect(() => {
    if (!selectedOperatorId && db.operators.length > 0) {
      setSelectedOperatorId(db.operators[0].id);
    }
  }, [selectedOperatorId, db.operators]);
  // Tracks unchecked loan IDs (all pending loans are included by default)
  const [excludedLoanIds, setExcludedLoanIds] = useState<Record<string, boolean>>({});
  // Tracks custom partial deduction amount per loan ID (overrides full remaining balance)
  const [customLoanDeductions, setCustomLoanDeductions] = useState<Record<string, number>>({});

  const applyQuickRange = (preset: QuickRange) => {
    const r = getDefaultRange(preset);
    setPeriodStart(r.start);
    setPeriodEnd(r.end);
  };

  // Mapa rápido de % por servicio
  const percentMap = useMemo(() => {
    const map: Record<string, number> = {};
    db.services.forEach((s) => {
      map[s.id] = typeof s.commissionPercent === 'number' ? s.commissionPercent : 40;
    });
    return map;
  }, [db.services]);

  // Órdenes filtradas por fecha Y hora exacta
  const ordersInRange = useMemo(() => {
    const startTs = periodStart ? new Date(periodStart).getTime() : 0;
    const endTs = periodEnd ? new Date(periodEnd).getTime() : Number.MAX_SAFE_INTEGER;
    return db.orders
      .filter((order) => {
        if (onlyDelivered && order.status !== 'entregado') return false;
        const ts = new Date(order.createdAt).getTime();
        return ts >= startTs && ts <= endTs;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [db.orders, periodStart, periodEnd, onlyDelivered]);

  // Resumen por cada operador
  const operatorSummaries = useMemo(() => {
    return db.operators.map((op) => {
      const opOrders = ordersInRange.filter((o) => o.assignedOperatorId === op.id);
      const lines: DetailedLine[] = [];
      let grossTotal = 0;
      let commissionTotal = 0;

      opOrders.forEach((order) => {
        order.items.forEach((item) => {
          const pct = percentMap[item.serviceId] ?? 40;
          const commission = Math.round((item.price * pct) / 100);
          grossTotal += item.price;
          commissionTotal += commission;
          lines.push({
            orderId: order.id,
            orderDateIso: order.createdAt,
            plate: order.plate,
            vehicleType: order.vehicleType,
            status: order.status,
            serviceId: item.serviceId,
            serviceName: item.name,
            servicePrice: item.price,
            percent: pct,
            commission,
          });
        });
      });

      const pendingLoans = db.loans.filter(
        (l) => l.operatorId === op.id && getLoanRemainingBalance(l) > 0
      );
      const totalPendingLoans = pendingLoans.reduce(
        (sum, l) => sum + getLoanRemainingBalance(l),
        0
      );

      return {
        operator: op,
        ordersCount: opOrders.length,
        lines,
        grossTotal,
        commissionTotal,
        pendingLoans,
        totalPendingLoans,
        estimatedNet: commissionTotal - totalPendingLoans,
      };
    });
  }, [db.operators, ordersInRange, percentMap, db.loans]);

  const activeSummary = useMemo(() => {
    return (
      operatorSummaries.find((s) => s.operator.id === selectedOperatorId) ??
      operatorSummaries[0]
    );
  }, [operatorSummaries, selectedOperatorId]);

  const getLoanDeductionValue = (loanId: string, remaining: number): number => {
    if (excludedLoanIds[loanId]) return 0;
    const custom = customLoanDeductions[loanId];
    if (custom === undefined) return remaining;
    return Math.max(0, Math.min(remaining, Math.round(custom)));
  };

  const selectedLoanDeductions = useMemo(() => {
    if (!activeSummary) return [];
    return activeSummary.pendingLoans
      .map((loan) => {
        const remaining = getLoanRemainingBalance(loan);
        const deductNow = getLoanDeductionValue(loan.id, remaining);
        return {
          loan,
          remaining,
          deductNow,
          willRemain: Math.max(0, remaining - deductNow),
          included: !excludedLoanIds[loan.id],
        };
      })
      .filter((entry) => entry.included && entry.deductNow > 0);
  }, [activeSummary, excludedLoanIds, customLoanDeductions]);

  const loansDeductedAmount = useMemo(
    () => selectedLoanDeductions.reduce((sum, entry) => sum + entry.deductNow, 0),
    [selectedLoanDeductions]
  );

  const remainingAfterSettlement = useMemo(() => {
    if (!activeSummary) return 0;
    return activeSummary.pendingLoans.reduce((sum, loan) => {
      const remaining = getLoanRemainingBalance(loan);
      const deductNow = getLoanDeductionValue(loan.id, remaining);
      return sum + Math.max(0, remaining - deductNow);
    }, 0);
  }, [activeSummary, excludedLoanIds, customLoanDeductions]);

  const finalNetPayable = (activeSummary?.commissionTotal ?? 0) - loansDeductedAmount;

  const toggleLoanDeduction = (loanId: string) => {
    setExcludedLoanIds((prev) => ({ ...prev, [loanId]: !prev[loanId] }));
  };

  const setLoanDeductionAmount = (loanId: string, rawValue: number, maxRemaining: number) => {
    const safe = Math.max(0, Math.min(maxRemaining, Math.round(rawValue) || 0));
    setExcludedLoanIds((prev) => ({ ...prev, [loanId]: false }));
    setCustomLoanDeductions((prev) => ({ ...prev, [loanId]: safe }));
  };

  const handleExportCSV = () => {
    if (!activeSummary) return;
    const csvRows = activeSummary.lines.map((line) => {
      const dt = new Date(line.orderDateIso);
      return {
        fecha: dt.toLocaleDateString('es-CO'),
        hora: dt.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false }),
        orderId: line.orderId,
        plate: line.plate,
        serviceName: line.serviceName,
        servicePrice: line.servicePrice,
        percent: line.percent,
        commission: line.commission,
      };
    });

    const slug = activeSummary.operator.name.toLowerCase().replace(/\s+/g, '_');
    const filename = `liquidacion_${slug}_${periodStart.slice(0, 10)}.csv`;
    exportSettlementToCSV(
      activeSummary.operator.name,
      periodStart,
      periodEnd,
      csvRows,
      {
        grossTotal: activeSummary.grossTotal,
        commissionTotal: activeSummary.commissionTotal,
        loansDeducted: loansDeductedAmount,
        netPayable: finalNetPayable,
      },
      db.settings.currencyCode,
      filename
    );
    notify('Liquidación exportada', `Archivo ${filename} descargado para Excel.`, 'success');
  };

  const handleFinalize = () => {
    if (!activeSummary) return;
    if (activeSummary.lines.length === 0 && selectedLoanDeductions.length === 0) {
      notify('Nada por liquidar', 'Este operador no tiene servicios ni descuentos seleccionados.', 'warning');
      return;
    }

    const partialSummary = selectedLoanDeductions.filter((e) => e.willRemain > 0).length;
    const confirmMsg =
      `¿Registrar liquidación para ${activeSummary.operator.name}?\n\n` +
      `• Servicios incluidos: ${activeSummary.lines.length}\n` +
      `• Comisión ganada: ${formatCurrency(activeSummary.commissionTotal, db.settings.currencyCode)}\n` +
      `• Préstamos descontados ahora: -${formatCurrency(loansDeductedAmount, db.settings.currencyCode)} (${selectedLoanDeductions.length})\n` +
      (remainingAfterSettlement > 0
        ? `• Saldo pendiente para próximas semanas: ${formatCurrency(remainingAfterSettlement, db.settings.currencyCode)}\n`
        : '') +
      `• Liquidación final: ${formatCurrency(finalNetPayable, db.settings.currencyCode)}\n\n` +
      (partialSummary > 0
        ? `Nota: ${partialSummary} préstamo(s) con abono parcial seguirán visibles como pendientes por su saldo restante.`
        : `Los préstamos descontados al 100% pasarán a estado "Descontado".`);

    if (!window.confirm(confirmMsg)) return;

    finalizeSettlement({
      operatorId: activeSummary.operator.id,
      operatorName: activeSummary.operator.name,
      periodStart,
      periodEnd,
      servicesCount: activeSummary.lines.length,
      grossServicesTotal: activeSummary.grossTotal,
      commissionTotal: activeSummary.commissionTotal,
      loansDeducted: loansDeductedAmount,
      loanIds: selectedLoanDeductions.map((e) => e.loan.id),
      loanDeductions: selectedLoanDeductions.map((e) => ({
        loanId: e.loan.id,
        amount: e.deductNow,
      })),
      netPayable: finalNetPayable,
      servicePercentages: { ...percentMap },
    });
    setExcludedLoanIds({});
    setCustomLoanDeductions({});
  };

  if (!isAdmin) {
    return (
      <RoleLockCard
        title="Liquidación exclusiva de Administrador"
        description="El cálculo de comisiones, ajuste de porcentajes por servicio y cierre de liquidaciones solo puede ser gestionado por el Administrador."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. Filtro de Fecha y Hora + Estado */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Filtro por fecha y hora
              </h2>
              <p className="text-xs text-slate-500">
                Define el rango exacto (incluso por turno u hora) para liquidar los servicios
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'hoy' as QuickRange, label: 'Hoy' },
              { id: '7d' as QuickRange, label: '7 días' },
              { id: '30d' as QuickRange, label: '30 días' },
              { id: 'todo' as QuickRange, label: 'Todo' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyQuickRange(p.id)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="liq-start" className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Desde (fecha y hora)
            </label>
            <input
              id="liq-start"
              type="datetime-local"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium focus:border-sky-500 outline-none"
            />
          </div>
          <div>
            <label htmlFor="liq-end" className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Hasta (fecha y hora)
            </label>
            <input
              id="liq-end"
              type="datetime-local"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium focus:border-sky-500 outline-none"
            />
          </div>
          <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={onlyDelivered}
              onChange={(e) => setOnlyDelivered(e.target.checked)}
              className="w-4 h-4 accent-sky-600 rounded"
            />
            <span>Incluir solo órdenes entregadas</span>
          </label>
        </div>
      </section>

      {/* 2. Porcentaje de pago por cada servicio */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
        <button
          type="button"
          onClick={() => setShowPercentages((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Percent className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Porcentaje de pago por servicio
              </h2>
              <p className="text-xs text-slate-500">
                Ajusta el % que gana el operador por cada tipo de servicio (recalcula en tiempo real)
              </p>
            </div>
          </div>
          {showPercentages ? (
            <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
          )}
        </button>

        {showPercentages && (
          <div className="px-5 pb-5 pt-1 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {db.services.map((svc) => (
              <div
                key={svc.id}
                className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{svc.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {[
                      (svc.availableFor?.auto ?? true) ? 'Auto' : null,
                      (svc.availableFor?.suv ?? true) ? 'SUV' : null,
                      (svc.availableFor?.moto ?? true) ? 'Moto' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    aria-label={`Porcentaje ${svc.name}`}
                    value={percentMap[svc.id] ?? 40}
                    onChange={(e) => updateServiceCommission(svc.id, Number(e.target.value))}
                    className="w-16 px-2 py-1.5 rounded-lg border border-indigo-300 bg-white text-right text-sm font-extrabold text-indigo-700 tabular-nums focus:border-indigo-500 outline-none"
                  />
                  <span className="text-sm font-bold text-indigo-700">%</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Resumen rápido de todos los operadores (selector) */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 px-1">
          <UserCog className="w-4 h-4 text-sky-600" />
          <h2 className="text-sm font-bold text-slate-900">
            Selecciona un operador para liquidar
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {operatorSummaries.map((item) => {
            const active = activeSummary?.operator.id === item.operator.id;
            return (
              <button
                key={item.operator.id}
                type="button"
                onClick={() => setSelectedOperatorId(item.operator.id)}
                className={cn(
                  'p-4 rounded-2xl border-2 text-left transition flex flex-col gap-2 shadow-card',
                  active
                    ? 'border-sky-600 bg-sky-50/60 ring-1 ring-sky-200'
                    : 'border-slate-200 bg-white hover:border-sky-300'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-sm text-slate-900 truncate">{item.operator.name}</p>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                    {item.lines.length} serv.
                  </span>
                </div>
                <div className="space-y-0.5 text-xs">
                  <div className="flex justify-between text-slate-500">
                    <span>Comisión</span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatCurrency(item.commissionTotal, db.settings.currencyCode)}
                    </span>
                  </div>
                  <div className="flex justify-between text-amber-700">
                    <span>Préstamos</span>
                    <span className="font-semibold tabular-nums">
                      -{formatCurrency(item.totalPendingLoans, db.settings.currencyCode)}
                    </span>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200/80 flex items-baseline justify-between">
                  <span className="text-[11px] font-bold uppercase text-slate-500">A pagar</span>
                  <span
                    className={cn(
                      'text-base font-extrabold tabular-nums',
                      item.estimatedNet < 0 ? 'text-rose-600' : 'text-emerald-700'
                    )}
                  >
                    {formatCurrency(item.estimatedNet, db.settings.currencyCode)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Detalle de Liquidación del Operador Seleccionado */}
      {activeSummary && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Izquierda: Cálculo final + préstamos descontables */}
          <div className="xl:col-span-5 space-y-4">
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-5 shadow-elevated space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Liquidación Final
                  </p>
                  <h3 className="text-xl font-extrabold mt-0.5">{activeSummary.operator.name}</h3>
                </div>
                <Calculator className="w-6 h-6 text-sky-300 shrink-0" />
              </div>

              <div className="space-y-2 text-sm border-y border-white/10 py-3.5">
                <div className="flex justify-between text-slate-300">
                  <span>Valor bruto servicios ({activeSummary.lines.length})</span>
                  <span className="tabular-nums font-medium">
                    {formatCurrency(activeSummary.grossTotal, db.settings.currencyCode)}
                  </span>
                </div>
                <div className="flex justify-between text-sky-200 font-semibold">
                  <span>Comisión ganada (según %)</span>
                  <span className="tabular-nums">
                    <AnimatedCurrency
                      value={activeSummary.commissionTotal}
                      currencyCode={db.settings.currencyCode}
                      prefix="+"
                    />
                  </span>
                </div>
                <div className="flex justify-between text-amber-300 font-semibold">
                  <span>Descuento préstamos ({selectedLoanDeductions.length})</span>
                  <span className="tabular-nums">
                    <AnimatedCurrency
                      value={loansDeductedAmount}
                      currencyCode={db.settings.currencyCode}
                      prefix="-"
                    />
                  </span>
                </div>
                {remainingAfterSettlement > 0 && (
                  <div className="flex justify-between text-slate-400 text-xs">
                    <span>Quedará pendiente próximas semanas</span>
                    <span className="tabular-nums font-semibold">
                      {formatCurrency(remainingAfterSettlement, db.settings.currencyCode)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-300">
                  Total neto a pagar
                </span>
                <span
                  className={cn(
                    'text-2xl sm:text-3xl font-extrabold tabular-nums',
                    finalNetPayable < 0 ? 'text-rose-400' : 'text-emerald-400'
                  )}
                >
                  <AnimatedCurrency
                    value={finalNetPayable}
                    currencyCode={db.settings.currencyCode}
                  />
                </span>
              </div>

              {finalNetPayable < 0 && (
                <p className="text-[11px] bg-rose-500/20 border border-rose-400/30 rounded-xl px-3 py-2 text-rose-200">
                  Los préstamos descontados superan la comisión ganada en este período. Saldo pendiente a favor del negocio:{' '}
                  <strong>{formatCurrency(Math.abs(finalNetPayable), db.settings.currencyCode)}</strong>.
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition"
                >
                  <Download className="w-4 h-4" />
                  Exportar CSV
                </button>
                <button
                  type="button"
                  onClick={handleFinalize}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-extrabold transition shadow-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Registrar liquidación
                </button>
              </div>
            </div>

            {/* Préstamos pendientes seleccionables con monto editable (abono parcial) */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <HandCoins className="w-4 h-4 text-amber-600" />
                    Préstamos pendientes de descuento
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Edita el monto a descontar hoy; el saldo restante seguirá pendiente.
                  </p>
                </div>
                <span className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full shrink-0">
                  {activeSummary.pendingLoans.length}
                </span>
              </div>

              {activeSummary.pendingLoans.length === 0 ? (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  Este operador no tiene préstamos pendientes.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {activeSummary.pendingLoans.map((loan) => {
                    const remaining = getLoanRemainingBalance(loan);
                    const checked = !excludedLoanIds[loan.id];
                    const deductNow = getLoanDeductionValue(loan.id, remaining);
                    const willRemain = Math.max(0, remaining - deductNow);
                    const hasPrevPayments = (loan.paidAmount ?? 0) > 0;

                    return (
                      <div
                        key={loan.id}
                        className={cn(
                          'p-3 rounded-xl border space-y-2.5 transition',
                          checked
                            ? 'bg-amber-50/60 border-amber-300'
                            : 'bg-slate-50 border-slate-200 opacity-75'
                        )}
                      >
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleLoanDeduction(loan.id)}
                            className="w-4 h-4 mt-0.5 accent-amber-600 rounded shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold text-slate-900 truncate">{loan.reason}</p>
                              <span className="text-xs font-extrabold text-amber-900 tabular-nums shrink-0">
                                Saldo: {formatCurrency(remaining, db.settings.currencyCode)}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {formatDateTime(loan.date)}
                              {hasPrevPayments && (
                                <>
                                  {' · '}Original {formatCurrency(loan.amount, db.settings.currencyCode)} · Abonado{' '}
                                  {formatCurrency(loan.paidAmount ?? 0, db.settings.currencyCode)}
                                </>
                              )}
                            </p>
                          </div>
                        </label>

                        {checked && (
                          <div className="pl-6 space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-semibold text-slate-600">Descontar:</span>
                              <input
                                type="number"
                                min={0}
                                max={remaining}
                                step={1}
                                inputMode="numeric"
                                aria-label={`Monto a descontar de ${loan.reason}`}
                                value={deductNow}
                                onChange={(e) =>
                                  setLoanDeductionAmount(loan.id, Number(e.target.value), remaining)
                                }
                                className="w-28 px-2.5 py-1 rounded-lg border border-amber-400 bg-white text-right text-xs font-extrabold text-slate-900 tabular-nums focus:border-amber-600 outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setLoanDeductionAmount(loan.id, Math.round(remaining / 2), remaining)
                                }
                                className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-amber-400 text-[10px] font-bold text-slate-600 transition"
                              >
                                50%
                              </button>
                              <button
                                type="button"
                                onClick={() => setLoanDeductionAmount(loan.id, remaining, remaining)}
                                className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-emerald-400 text-[10px] font-bold text-emerald-700 transition"
                              >
                                Todo
                              </button>
                            </div>
                            <p
                              className={cn(
                                'text-[11px] font-semibold',
                                willRemain === 0 ? 'text-emerald-700' : 'text-amber-800'
                              )}
                            >
                              {willRemain === 0
                                ? '✓ Quedará saldado completamente.'
                                : `Quedará pendiente para próximas semanas: ${formatCurrency(willRemain, db.settings.currencyCode)}`}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Derecha: Desglose detallado de servicios */}
          <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ReceiptText className="w-4 h-4 text-sky-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Servicios realizados ({activeSummary.lines.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Desglose del cálculo para {activeSummary.operator.name}
                  </p>
                </div>
              </div>
            </div>

            {activeSummary.lines.length === 0 ? (
              <p className="text-xs text-slate-400 py-10 text-center">
                No hay servicios asignados a este operador en el rango de fecha y hora seleccionado.
              </p>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {activeSummary.lines.map((line, idx) => (
                    <div key={`${line.orderId}-${line.serviceId}-${idx}`} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <PlateBadge plate={line.plate} vehicleType={line.vehicleType} size="sm" />
                          <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                            {line.percent}%
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-800 truncate">{line.serviceName}</p>
                        <p className="text-[11px] text-slate-400">
                          {formatDateTime(line.orderDateIso)} · {STATUS_LABELS[line.status]} · Base:{' '}
                          {formatCurrency(line.servicePrice, db.settings.currencyCode)}
                        </p>
                      </div>
                      <span className="text-sm font-extrabold text-emerald-700 tabular-nums shrink-0">
                        {formatCurrency(line.commission, db.settings.currencyCode)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-100">
                      <tr>
                        <th className="py-3 px-4">Fecha y hora</th>
                        <th className="py-3 px-4">Placa</th>
                        <th className="py-3 px-4">Servicio</th>
                        <th className="py-3 px-4">Estado</th>
                        <th className="py-3 px-4 text-right">Valor</th>
                        <th className="py-3 px-4 text-center">% Pago</th>
                        <th className="py-3 px-4 text-right">Comisión</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeSummary.lines.map((line, idx) => (
                        <tr key={`${line.orderId}-${line.serviceId}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                            {formatDateTime(line.orderDateIso)}
                          </td>
                          <td className="py-3 px-4">
                            <PlateBadge plate={line.plate} vehicleType={line.vehicleType} size="sm" />
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-800">{line.serviceName}</td>
                          <td className="py-3 px-4">
                            <StatusBadge status={line.status} />
                          </td>
                          <td className="py-3 px-4 text-right text-slate-600 tabular-nums">
                            {formatCurrency(line.servicePrice, db.settings.currencyCode)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold tabular-nums">
                              {line.percent}%
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-extrabold text-emerald-700 tabular-nums">
                            {formatCurrency(line.commission, db.settings.currencyCode)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* 5. Historial de Liquidaciones Cerradas */}
      {db.settlements.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Historial de liquidaciones registradas</h3>
            <p className="text-xs text-slate-500">Respaldo de pagos y descuentos de préstamos aplicados</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Fecha cierre</th>
                  <th className="py-3 px-4">Operador</th>
                  <th className="py-3 px-4">Servicios</th>
                  <th className="py-3 px-4 text-right">Comisión</th>
                  <th className="py-3 px-4 text-right">Préstamos desc.</th>
                  <th className="py-3 px-4 text-right">Neto pagado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.settlements.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-bold text-slate-600">{s.id}</td>
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">{formatDateTime(s.createdAt)}</td>
                    <td className="py-3 px-4 font-bold text-slate-900">{s.operatorName}</td>
                    <td className="py-3 px-4 text-slate-600">{s.servicesCount}</td>
                    <td className="py-3 px-4 text-right text-slate-700 tabular-nums">
                      {formatCurrency(s.commissionTotal, db.settings.currencyCode)}
                    </td>
                    <td className="py-3 px-4 text-right text-amber-700 font-semibold tabular-nums">
                      -{formatCurrency(s.loansDeducted, db.settings.currencyCode)}
                    </td>
                    <td className="py-3 px-4 text-right font-extrabold text-emerald-700 tabular-nums">
                      {formatCurrency(s.netPayable, db.settings.currencyCode)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
