import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CarFront,
  Download,
  Receipt,
  TrendingUp,
  UserCog,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  cn,
  exportOrdersToCSV,
  formatCurrency,
  formatDateTime,
  PAYMENT_LABELS,
  toLocalDateInputValue,
  VEHICLE_LABELS,
} from '../../lib/utils';
import type { PaymentMethod } from '../../types';
import { PlateBadge } from '../ui/PlateBadge';
import { RoleLockCard } from '../ui/RoleLockCard';
import { StatusBadge } from '../ui/StatusBadge';
import { AnimatedCurrency, AnimatedInteger } from '../ui/AnimatedNumber';
import { PaymentDonutChart, PeakHoursChart, TopServicesChart } from './DashboardCharts';

type RangePreset = 'hoy' | 'semana' | 'mes' | 'todo' | 'custom';

export const DashboardView: React.FC = () => {
  const { db, isAdmin, notify } = useApp();
  const [preset, setPreset] = useState<RangePreset>('mes');
  const todayStr = toLocalDateInputValue(new Date());
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const [fromDate, setFromDate] = useState(toLocalDateInputValue(thirtyDaysAgo));
  const [toDate, setToDate] = useState(todayStr);

  // KPI globales (siempre calculados respecto a hoy/semana/mes actual)
  const globalKpis = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const startOfMonth = startOfToday - 29 * 24 * 60 * 60 * 1000;

    let revToday = 0;
    let countToday = 0;
    let revWeek = 0;
    let countWeek = 0;
    let revMonth = 0;
    let countMonth = 0;

    db.orders.forEach((order) => {
      const ts = new Date(order.createdAt).getTime();
      if (ts >= startOfToday) {
        revToday += order.total;
        countToday += 1;
      }
      if (ts >= startOfWeek) {
        revWeek += order.total;
        countWeek += 1;
      }
      if (ts >= startOfMonth) {
        revMonth += order.total;
        countMonth += 1;
      }
    });

    return { revToday, countToday, revWeek, countWeek, revMonth, countMonth };
  }, [db.orders]);

  // Órdenes filtradas por el rango seleccionado
  const filteredOrders = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    return db.orders
      .filter((order) => {
        const dt = new Date(order.createdAt);
        const ts = dt.getTime();
        if (preset === 'hoy') return ts >= startOfToday;
        if (preset === 'semana') return ts >= startOfToday - 6 * 24 * 60 * 60 * 1000;
        if (preset === 'mes') return ts >= startOfToday - 29 * 24 * 60 * 60 * 1000;
        if (preset === 'custom') {
          const orderDate = toLocalDateInputValue(dt);
          if (fromDate && orderDate < fromDate) return false;
          if (toDate && orderDate > toDate) return false;
          return true;
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [db.orders, preset, fromDate, toDate]);

  const filteredRevenue = useMemo(
    () => filteredOrders.reduce((sum, o) => sum + o.total, 0),
    [filteredOrders]
  );

  const averageTicket = filteredOrders.length > 0 ? filteredRevenue / filteredOrders.length : 0;

  // Servicios más vendidos
  const serviceStats = useMemo(() => {
    const map = new Map<string, { name: string; count: number; revenue: number }>();
    filteredOrders.forEach((order) => {
      order.items.forEach((line) => {
        const current = map.get(line.name) ?? { name: line.name, count: 0, revenue: 0 };
        current.count += 1;
        current.revenue += line.price;
        map.set(line.name, current);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count || b.revenue - a.revenue);
  }, [filteredOrders]);

  // Distribución por método de pago
  const paymentStats = useMemo(() => {
    const methods: PaymentMethod[] = ['efectivo', 'transferencia', 'tarjeta'];
    return methods.map((method) => {
      const matching = filteredOrders.filter((o) => o.paymentMethod === method);
      return {
        method,
        count: matching.length,
        amount: matching.reduce((sum, o) => sum + o.total, 0),
      };
    });
  }, [filteredOrders]);

  // Horas pico (8:00 a 18:00)
  const hourStats = useMemo(() => {
    const hours = Array.from({ length: 11 }, (_, i) => ({
      hour: 8 + i,
      count: 0,
      revenue: 0,
    }));
    filteredOrders.forEach((order) => {
      const h = new Date(order.createdAt).getHours();
      const slot = hours.find((s) => s.hour === h);
      if (slot) {
        slot.count += 1;
        slot.revenue += order.total;
      }
    });
    return hours;
  }, [filteredOrders]);

  // Productividad por operador en el rango filtrado
  const operatorStats = useMemo(() => {
    const map = new Map<string, { name: string; count: number; revenue: number }>();
    filteredOrders.forEach((order) => {
      const key = order.assignedOperatorId ?? 'sin_asignar';
      const label = order.assignedOperatorName ?? 'Sin asignar';
      const current = map.get(key) ?? { name: label, count: 0, revenue: 0 };
      current.count += 1;
      current.revenue += order.total;
      map.set(key, current);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count || b.revenue - a.revenue);
  }, [filteredOrders]);

  const handleExportCSV = () => {
    if (filteredOrders.length === 0) {
      notify('Sin registros', 'No hay órdenes en el rango seleccionado para exportar.', 'warning');
      return;
    }
    const label = preset === 'custom' ? `${fromDate}_a_${toDate}` : preset;
    const filename = `autolavado_reporte_${label}_${todayStr}.csv`;
    exportOrdersToCSV(filteredOrders, db.settings.currencyCode, filename);
    notify('CSV exportado para Excel', `${filteredOrders.length} registros descargados en ${filename}`, 'success');
  };

  if (!isAdmin) {
    return (
      <RoleLockCard
        title="Vista exclusiva de Administrador"
        description="El Dashboard de Métricas, ingresos y exportación contable en CSV está protegido para proteger la información financiera del negocio."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Filter Toolbar + Export CSV */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto no-scrollbar">
            {[
              { id: 'hoy' as RangePreset, label: 'Hoy' },
              { id: 'semana' as RangePreset, label: '7 días' },
              { id: 'mes' as RangePreset, label: '30 días' },
              { id: 'todo' as RangePreset, label: 'Todo' },
              { id: 'custom' as RangePreset, label: 'Rango' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition',
                  preset === item.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-700 outline-none"
                />
              </div>
              <span className="text-xs text-slate-400">a</span>
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-700 outline-none"
                />
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition shrink-0"
        >
          <Download className="w-4 h-4" />
          Exportar CSV / Excel ({filteredOrders.length})
        </button>
      </div>

      {/* 5 Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <div className="bg-gradient-to-br from-sky-600 to-cyan-600 text-white rounded-2xl p-4 shadow-sm col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-sky-100 text-xs font-semibold">
            <span>Ingresos Hoy</span>
            <Wallet className="w-4 h-4" />
          </div>
          <p className="text-xl sm:text-2xl font-extrabold mt-2 tabular-nums leading-tight">
            <AnimatedCurrency value={globalKpis.revToday} currencyCode={db.settings.currencyCode} />
          </p>
          <p className="text-[11px] text-sky-100 mt-1">{globalKpis.countToday} vehículos hoy</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Esta semana</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums leading-tight">
            <AnimatedCurrency value={globalKpis.revWeek} currencyCode={db.settings.currencyCode} />
          </p>
          <p className="text-[11px] text-slate-400 mt-1">{globalKpis.countWeek} órdenes (7 días)</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Este mes</span>
            <Calendar className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums leading-tight">
            <AnimatedCurrency value={globalKpis.revMonth} currencyCode={db.settings.currencyCode} />
          </p>
          <p className="text-[11px] text-slate-400 mt-1">{globalKpis.countMonth} órdenes (30 días)</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Atendidos</span>
            <CarFront className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums leading-tight">
            <AnimatedInteger value={filteredOrders.length} />
          </p>
          <p className="text-[11px] text-slate-400 mt-1">En el filtro actual</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Ticket promedio</span>
            <Receipt className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 mt-2 tabular-nums leading-tight">
            <AnimatedCurrency value={averageTicket} currencyCode={db.settings.currencyCode} />
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Total filtro: {formatCurrency(filteredRevenue, db.settings.currencyCode)}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <TopServicesChart data={serviceStats} currencyCode={db.settings.currencyCode} />
        <PaymentDonutChart data={paymentStats} currencyCode={db.settings.currencyCode} />
      </div>

      <PeakHoursChart data={hourStats} />

      {/* Productividad por Operador */}
      {operatorStats.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <UserCog className="w-4 h-4 text-sky-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Servicios por operador</h3>
              <p className="text-xs text-slate-500">Carga atendida e ingresos generados en el rango filtrado</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {operatorStats.map((op) => (
              <div
                key={op.name}
                className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/80 flex flex-col gap-1"
              >
                <p className="text-xs font-bold text-slate-800 truncate">{op.name}</p>
                <p className="text-lg font-extrabold text-sky-700 tabular-nums leading-tight">
                  {op.count} <span className="text-xs font-semibold text-slate-500">servicio{op.count === 1 ? '' : 's'}</span>
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {formatCurrency(op.revenue, db.settings.currencyCode)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filtered Transactions Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Detalle de registros filtrados</h3>
            <p className="text-xs text-slate-500">
              Mostrando {filteredOrders.length} orden{filteredOrders.length === 1 ? '' : 'es'} lista
              {filteredOrders.length === 1 ? '' : 's'} para respaldo contable
            </p>
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-100">
          {filteredOrders.slice(0, 15).map((order) => (
            <div key={order.id} className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <PlateBadge plate={order.plate} vehicleType={order.vehicleType} size="sm" />
                  <StatusBadge status={order.status} />
                </div>
                <p className="text-xs font-semibold text-slate-800 truncate">
                  {order.customerName} · {order.items.map((i) => i.name).join(', ')}
                </p>
                <p className="text-[11px] text-slate-400">
                  {formatDateTime(order.createdAt)} · {PAYMENT_LABELS[order.paymentMethod]}
                  {order.assignedOperatorName ? ` · ${order.assignedOperatorName}` : ''}
                </p>
              </div>
              <span className="text-sm font-extrabold text-slate-900 tabular-nums shrink-0">
                {formatCurrency(order.total, db.settings.currencyCode)}
              </span>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-100">
              <tr>
                <th className="py-3 px-4">Orden</th>
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Placa</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Servicios</th>
                <th className="py-3 px-4">Operador</th>
                <th className="py-3 px-4">Pago</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.map((order) => (
                <tr key={order.id} className="hover:bg-slate-50/70 transition">
                  <td className="py-3 px-4 font-mono font-semibold text-slate-600">{order.id}</td>
                  <td className="py-3 px-4 text-slate-500 whitespace-nowrap">{formatDateTime(order.createdAt)}</td>
                  <td className="py-3 px-4">
                    <PlateBadge plate={order.plate} vehicleType={order.vehicleType} size="sm" />
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-800">{order.customerName}</p>
                    <p className="text-[11px] text-slate-400">{VEHICLE_LABELS[order.vehicleType]}</p>
                  </td>
                  <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                    {order.items.map((i) => i.name).join(', ')}
                  </td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                    {order.assignedOperatorName ?? <span className="text-slate-400 italic">Sin asignar</span>}
                  </td>
                  <td className="py-3 px-4 text-slate-600">{PAYMENT_LABELS[order.paymentMethod]}</td>
                  <td className="py-3 px-4">
                    <StatusBadge status={order.status} />
                  </td>
                  <td className="py-3 px-4 text-right font-extrabold text-slate-900 tabular-nums">
                    {formatCurrency(order.total, db.settings.currencyCode)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
