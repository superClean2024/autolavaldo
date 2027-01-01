import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock,
  CreditCard,
  Gift,
  MessageCircle,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  UserCog,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  buildWhatsAppUrl,
  cn,
  formatCurrency,
  formatShortTime,
  getLoyaltyProgress,
  NEXT_STATUS,
  PAYMENT_LABELS,
  PREV_STATUS,
  STATUS_LABELS,
  VEHICLE_LABELS,
} from '../../lib/utils';
import { SPRING_LAYOUT, TRANSITION_FAST } from '../../lib/motion';
import type { Order, OrderStatus, PaymentMethod } from '../../types';
import { PlateBadge } from '../ui/PlateBadge';
import { StatusBadge } from '../ui/StatusBadge';

type FilterTab = 'lavando' | 'listo' | 'entregado' | 'todas';

const PAYMENT_OPTIONS: { id: PaymentMethod; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'efectivo', label: 'Efectivo', icon: Banknote },
  { id: 'transferencia', label: 'Transferencia', icon: Smartphone },
  { id: 'tarjeta', label: 'Tarjeta', icon: CreditCard },
];

const NEXT_ACTION_LABEL: Record<OrderStatus, string | null> = {
  en_espera: 'Marcar Listo',
  lavando: 'Marcar Listo',
  listo: 'Entregar',
  entregado: null,
};

const NEXT_BUTTON_STYLE: Record<OrderStatus, string> = {
  en_espera: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  lavando: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  listo: 'bg-slate-900 hover:bg-slate-800 text-white',
  entregado: '',
};

/** Trata cualquier orden histórica en "en_espera" como "lavando" para no ocultar registros */
function normalizeBoardStatus(status: OrderStatus): 'lavando' | 'listo' | 'entregado' {
  return status === 'en_espera' ? 'lavando' : status;
}

export const StatusBoard: React.FC = () => {
  const {
    db,
    isAdmin,
    updateOrderStatus,
    updateOrderPaymentMethod,
    assignOrderOperator,
    deleteOrder,
  } = useApp();
  const [filter, setFilter] = useState<FilterTab>('lavando');
  const [operatorFilter, setOperatorFilter] = useState<string>('todos');
  const [query, setQuery] = useState('');

  const activeOperators = useMemo(() => db.operators.filter((op) => op.active), [db.operators]);

  const counts = useMemo(() => {
    const map = { lavando: 0, listo: 0, entregado: 0, todas: db.orders.length };
    db.orders.forEach((o) => {
      const normalized = normalizeBoardStatus(o.status);
      map[normalized] += 1;
    });
    return map;
  }, [db.orders]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toUpperCase();
    return db.orders
      .filter((order) => {
        const normalized = normalizeBoardStatus(order.status);
        if (filter !== 'todas' && normalized !== filter) return false;
        if (operatorFilter === 'sin_asignar' && order.assignedOperatorId) return false;
        if (
          operatorFilter !== 'todos' &&
          operatorFilter !== 'sin_asignar' &&
          order.assignedOperatorId !== operatorFilter
        ) {
          return false;
        }
        if (q) {
          return (
            order.plate.toUpperCase().includes(q) ||
            order.customerName.toUpperCase().includes(q) ||
            (order.assignedOperatorName ?? '').toUpperCase().includes(q) ||
            order.id.toUpperCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [db.orders, filter, operatorFilter, query]);

  const filterTabs: { id: FilterTab; label: string; count: number; accent?: string }[] = [
    { id: 'lavando', label: 'Lavando', count: counts.lavando, accent: 'text-sky-700' },
    { id: 'listo', label: 'Listos', count: counts.listo, accent: 'text-emerald-700' },
    { id: 'entregado', label: 'Entregados', count: counts.entregado },
    { id: 'todas', label: 'Todas', count: counts.todas },
  ];

  const renderOrderCard = (order: Order) => {
    const boardStatus = normalizeBoardStatus(order.status);
    const nextStatus = boardStatus === 'lavando' ? 'listo' : NEXT_STATUS[boardStatus];
    const prevStatus = PREV_STATUS[boardStatus];
    const customer = db.customers.find((c) => c.plate === order.plate);
    const loyalty = getLoyaltyProgress(customer, db.settings.loyalty);
    const waUrl = buildWhatsAppUrl(order, db.settings);

    return (
      <motion.article
        key={order.id}
        layout
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95, y: -6 }}
        transition={SPRING_LAYOUT}
        className={cn(
          'bg-white rounded-2xl border p-4 shadow-card transition-shadow hover:shadow-elevated flex flex-col gap-3',
          boardStatus === 'listo'
            ? 'border-emerald-300 ring-1 ring-emerald-100'
            : boardStatus === 'lavando'
            ? 'border-sky-200'
            : 'border-slate-200 opacity-90'
        )}
      >
        {/* Top Row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <PlateBadge plate={order.plate} vehicleType={order.vehicleType} />
            <StatusBadge status={boardStatus} />
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-medium shrink-0">
            <Clock className="w-3.5 h-3.5" />
            <span>{formatShortTime(order.createdAt)}</span>
          </div>
        </div>

        {/* Customer Info */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-bold text-slate-900 text-sm truncate">{order.customerName}</p>
            <p className="text-xs text-slate-500">
              {VEHICLE_LABELS[order.vehicleType]}
              {boardStatus === 'entregado' && ` · ${PAYMENT_LABELS[order.paymentMethod]}`} ·{' '}
              <span className="font-mono text-[11px]">{order.id}</span>
            </p>
          </div>
          <span
            className={cn(
              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0',
              loyalty.rewardAvailable
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            )}
            title="Progreso de fidelización"
          >
            <Gift className="w-3 h-3" />
            {loyalty.rewardAvailable ? '¡Premio!' : `${loyalty.currentCycleVisits}/${loyalty.required}`}
          </span>
        </div>

        {/* Services list */}
        <div className="flex flex-wrap gap-1.5">
          {order.items.map((item) => (
            <span
              key={item.serviceId}
              className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium"
            >
              {item.name}
            </span>
          ))}
          {order.couponCode && (
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-mono font-semibold border border-emerald-200">
              {order.couponCode}
            </span>
          )}
          {order.loyaltyRedeemed && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[11px] font-semibold border border-amber-200">
              <Sparkles className="w-3 h-3" /> Premio canjeado
            </span>
          )}
        </div>

        {/* Assigned Operator Selector (editable in 1 click) */}
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-sky-50/70 border border-sky-100">
          <UserCog className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          <label htmlFor={`op-${order.id}`} className="text-[11px] font-semibold text-sky-800 shrink-0">
            Operador:
          </label>
          <select
            id={`op-${order.id}`}
            value={order.assignedOperatorId ?? ''}
            onChange={(e) => assignOrderOperator(order.id, e.target.value || null)}
            className="flex-1 min-w-0 bg-transparent text-xs font-bold text-slate-900 outline-none cursor-pointer truncate"
          >
            <option value="">Sin asignar</option>
            {db.operators
              .filter((op) => op.active || op.id === order.assignedOperatorId)
              .map((op) => (
                <option key={op.id} value={op.id}>
                  {op.name}
                  {!op.active ? ' (Inactivo)' : ''}
                </option>
              ))}
          </select>
        </div>

        {order.notes && (
          <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100 italic">
            “{order.notes}”
          </p>
        )}

        {/* Total + Payment (only on Listos) + Actions */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total</span>
            <span className="text-base font-extrabold text-slate-900 tabular-nums">
              {formatCurrency(order.total, db.settings.currencyCode)}
            </span>
          </div>

          {/* Payment selector + WhatsApp prominent on LISTO */}
          {boardStatus === 'listo' && (
            <>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Método de pago
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {PAYMENT_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = order.paymentMethod === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateOrderPaymentMethod(order.id, opt.id)}
                        className={cn(
                          'flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-1.5 rounded-lg border text-[11px] font-bold transition',
                          active
                            ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-sky-300 hover:text-slate-900'
                        )}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#25D366] hover:bg-[#1fb858] text-white text-xs font-bold shadow-sm transition"
              >
                <MessageCircle className="w-4 h-4 fill-white/20" />
                Avisar por WhatsApp ({formatCurrency(order.total, db.settings.currencyCode)})
              </a>
            </>
          )}

          <div className="flex items-center gap-2">
            {prevStatus && (
              <button
                type="button"
                onClick={() => updateOrderStatus(order.id, prevStatus)}
                title={`Volver a ${STATUS_LABELS[prevStatus]}`}
                className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800 transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}

            {nextStatus ? (
              <button
                type="button"
                onClick={() =>
                  boardStatus === 'listo'
                    ? updateOrderStatus(order.id, 'entregado', order.paymentMethod)
                    : updateOrderStatus(order.id, nextStatus)
                }
                className={cn(
                  'flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold transition shadow-sm',
                  NEXT_BUTTON_STYLE[boardStatus]
                )}
              >
                <span>
                  {boardStatus === 'listo'
                    ? `Entregar · ${PAYMENT_LABELS[order.paymentMethod]}`
                    : NEXT_ACTION_LABEL[boardStatus]}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Entregado ({PAYMENT_LABELS[order.paymentMethod]})
              </div>
            )}

            {boardStatus !== 'listo' && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir WhatsApp del cliente"
                className="p-2 rounded-xl border border-emerald-200 text-emerald-600 hover:bg-emerald-50 transition"
              >
                <MessageCircle className="w-4 h-4" />
              </a>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`¿Eliminar la orden ${order.id} (${order.plate})?`)) {
                    deleteOrder(order.id);
                  }
                }}
                title="Eliminar orden (Admin)"
                className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </motion.article>
    );
  };

  return (
    <section className="space-y-4">
      {/* Search + Status Summary Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Tablero en Tiempo Real
            </h2>
            <p className="text-xs text-slate-500">
              Flujo: Lavando → Listos (cobro y pago) → Entregados
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-44">
              <UserCog className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={operatorFilter}
                onChange={(e) => setOperatorFilter(e.target.value)}
                aria-label="Filtrar por operador"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-sky-500 outline-none text-xs font-medium transition"
              >
                <option value="todos">Todos los operadores</option>
                <option value="sin_asignar">Sin asignar</option>
                {activeOperators.map((op) => (
                  <option key={op.id} value={op.id}>
                    {op.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="relative w-full sm:w-52">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar placa o cliente..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-sky-500 outline-none text-xs font-medium transition"
              />
            </div>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition shrink-0',
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                )}
              >
                <span className={!active ? tab.accent : ''}>{tab.label}</span>
                <span
                  className={cn(
                    'px-1.5 py-0.2 rounded-full text-[10px] font-bold',
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cards Grid */}
      {filteredOrders.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={TRANSITION_FAST}
          className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center"
        >
          <p className="text-sm font-bold text-slate-700">No hay órdenes en esta vista</p>
          <p className="text-xs text-slate-500 mt-1">
            Registra un vehículo nuevo o cambia el filtro superior.
          </p>
        </motion.div>
      ) : (
        <motion.div layout className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5">
          <AnimatePresence mode="popLayout" initial={false}>
            {filteredOrders.map(renderOrderCard)}
          </AnimatePresence>
        </motion.div>
      )}
    </section>
  );
};
