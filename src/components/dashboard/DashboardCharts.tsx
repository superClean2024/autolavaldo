import React from 'react';
import { formatCurrency, PAYMENT_LABELS } from '../../lib/utils';
import type { CurrencyCode, PaymentMethod } from '../../types';

interface ServiceStat {
  name: string;
  count: number;
  revenue: number;
}

interface PaymentStat {
  method: PaymentMethod;
  count: number;
  amount: number;
}

interface HourStat {
  hour: number;
  count: number;
  revenue: number;
}

const PAYMENT_COLORS: Record<PaymentMethod, { hex: string; bg: string }> = {
  efectivo: { hex: '#10b981', bg: 'bg-emerald-500' },
  transferencia: { hex: '#0284c7', bg: 'bg-sky-600' },
  tarjeta: { hex: '#6366f1', bg: 'bg-indigo-500' },
};

export const TopServicesChart: React.FC<{ data: ServiceStat[]; currencyCode: CurrencyCode }> = ({
  data,
  currencyCode,
}) => {
  const maxCount = Math.max(1, ...data.map((d) => d.count));

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-slate-900">Servicios más vendidos</h3>
        <p className="text-xs text-slate-500">Cantidad e ingresos en el rango filtrado</p>
      </div>
      {data.length === 0 ? (
        <p className="text-xs text-slate-400 py-8 text-center">Sin datos en este período.</p>
      ) : (
        <div className="space-y-3.5">
          {data.slice(0, 6).map((item, idx) => {
            const pct = (item.count / maxCount) * 100;
            return (
              <div key={item.name} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 truncate">
                    <span className="text-slate-400 mr-1.5 font-mono">#{idx + 1}</span>
                    {item.name}
                  </span>
                  <span className="text-slate-500 shrink-0 tabular-nums">
                    <strong className="text-slate-900">{item.count}</strong> ·{' '}
                    {formatCurrency(item.revenue, currencyCode)}
                  </span>
                </div>
                <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 transition-all duration-500"
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const PaymentDonutChart: React.FC<{ data: PaymentStat[]; currencyCode: CurrencyCode }> = ({
  data,
  currencyCode,
}) => {
  const total = data.reduce((sum, d) => sum + d.amount, 0);
  const radius = 56;
  const stroke = 18;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 flex flex-col">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-slate-900">Método de pago</h3>
        <p className="text-xs text-slate-500">Distribución de ingresos cobrados</p>
      </div>
      {total <= 0 ? (
        <p className="text-xs text-slate-400 py-8 text-center">Sin pagos registrados en este período.</p>
      ) : (
        <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5 my-auto">
          <div className="relative w-36 h-36 shrink-0">
            <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90">
              <circle
                cx="72"
                cy="72"
                r={radius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth={stroke}
              />
              {data.map((item) => {
                const fraction = item.amount / total;
                const dash = fraction * circumference;
                const offset = cumulativeOffset;
                cumulativeOffset += dash;
                return (
                  <circle
                    key={item.method}
                    cx="72"
                    cy="72"
                    r={radius}
                    fill="none"
                    stroke={PAYMENT_COLORS[item.method].hex}
                    strokeWidth={stroke}
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={-offset}
                    strokeLinecap="butt"
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Total
              </span>
              <span className="text-xs font-extrabold text-slate-900 tabular-nums leading-tight mt-0.5">
                {formatCurrency(total, currencyCode)}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2.5">
            {data.map((item) => {
              const pct = total > 0 ? Math.round((item.amount / total) * 100) : 0;
              return (
                <div key={item.method} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-3 h-3 rounded-sm shrink-0 ${PAYMENT_COLORS[item.method].bg}`} />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800">{PAYMENT_LABELS[item.method]}</p>
                      <p className="text-[11px] text-slate-400">{item.count} orden{item.count === 1 ? '' : 'es'}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-slate-900 tabular-nums">{pct}%</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {formatCurrency(item.amount, currencyCode)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const PeakHoursChart: React.FC<{ data: HourStat[] }> = ({ data }) => {
  const maxCount = Math.max(1, ...data.map((d) => d.count));
  const peak = data.reduce((best, cur) => (cur.count > best.count ? cur : best), data[0] ?? { hour: 0, count: 0, revenue: 0 });

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5">
      <div className="flex items-start justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Horas de mayor flujo</h3>
          <p className="text-xs text-slate-500">Vehículos ingresados por franja horaria</p>
        </div>
        {peak && peak.count > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold shrink-0">
            Hora pico: {String(peak.hour).padStart(2, '0')}:00
          </span>
        )}
      </div>

      <div className="h-44 flex items-end gap-1.5 sm:gap-2 pt-4">
        {data.map((slot) => {
          const isPeak = slot.count > 0 && slot.hour === peak.hour;
          const heightPct = slot.count > 0 ? Math.max(14, (slot.count / maxCount) * 100) : 4;
          return (
            <div
              key={slot.hour}
              className="flex-1 flex flex-col items-center h-full justify-end group relative"
            >
              {slot.count > 0 && (
                <span className="text-[10px] font-bold text-slate-600 mb-1 opacity-80 group-hover:opacity-100">
                  {slot.count}
                </span>
              )}
              <div
                className={`w-full max-w-[32px] rounded-t-lg transition-all duration-300 ${
                  isPeak
                    ? 'bg-gradient-to-t from-amber-500 to-amber-400 shadow-sm'
                    : slot.count > 0
                    ? 'bg-gradient-to-t from-sky-600 to-sky-400 hover:from-sky-700 hover:to-sky-500'
                    : 'bg-slate-100'
                }`}
                style={{ height: `${heightPct}%` }}
                title={`${String(slot.hour).padStart(2, '0')}:00 — ${slot.count} vehículo(s)`}
              />
              <span className="text-[10px] font-mono text-slate-400 mt-1.5">
                {String(slot.hour).padStart(2, '0')}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
