import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  HandCoins,
  Plus,
  Search,
  Trash2,
  UserCog,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  cn,
  formatCurrency,
  formatDateTime,
  getLoanRemainingBalance,
  toLocalDateTimeInputValue,
} from '../../lib/utils';
import type { LoanStatus } from '../../types';
import { AnimatedCurrency, AnimatedInteger } from '../ui/AnimatedNumber';

type LoanFilter = 'todos' | LoanStatus;

export const LoansView: React.FC = () => {
  const { db, isAdmin, createLoan, toggleLoanStatus, deleteLoan, notify } = useApp();

  const [operatorId, setOperatorId] = useState<string>(() => db.operators.find((o) => o.active)?.id ?? '');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [dateTime, setDateTime] = useState(() => toLocalDateTimeInputValue(new Date()));

  const [statusFilter, setStatusFilter] = useState<LoanFilter>('todos');
  const [operatorFilter, setOperatorFilter] = useState<string>('todos');
  const [search, setSearch] = useState('');

  const activeOperators = useMemo(() => db.operators.filter((op) => op.active), [db.operators]);

  useEffect(() => {
    if (!operatorId && activeOperators.length > 0) {
      setOperatorId(activeOperators[0].id);
    }
  }, [operatorId, activeOperators]);

  const operatorPendingMap = useMemo(() => {
    const map: Record<string, { amount: number; count: number }> = {};
    db.loans.forEach((loan) => {
      const remaining = getLoanRemainingBalance(loan);
      if (remaining > 0) {
        const current = map[loan.operatorId] ?? { amount: 0, count: 0 };
        current.amount += remaining;
        current.count += 1;
        map[loan.operatorId] = current;
      }
    });
    return map;
  }, [db.loans]);

  const summary = useMemo(() => {
    let pendingAmount = 0;
    let pendingCount = 0;
    let deductedAmount = 0;
    let deductedCount = 0;
    const opsWithDebt = new Set<string>();

    db.loans.forEach((loan) => {
      const remaining = getLoanRemainingBalance(loan);
      const paid = loan.status === 'descontado' ? loan.amount : loan.paidAmount ?? 0;
      if (paid > 0) {
        deductedAmount += paid;
      }
      if (remaining > 0) {
        pendingAmount += remaining;
        pendingCount += 1;
        opsWithDebt.add(loan.operatorId);
      } else {
        deductedCount += 1;
      }
    });

    return {
      pendingAmount,
      pendingCount,
      deductedAmount,
      deductedCount,
      opsWithDebtCount: opsWithDebt.size,
    };
  }, [db.loans]);

  const filteredLoans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.loans
      .filter((loan) => {
        if (statusFilter !== 'todos' && loan.status !== statusFilter) return false;
        if (operatorFilter !== 'todos' && loan.operatorId !== operatorFilter) return false;
        if (q) {
          return (
            loan.operatorName.toLowerCase().includes(q) ||
            loan.reason.toLowerCase().includes(q) ||
            loan.id.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [db.loans, statusFilter, operatorFilter, search]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount) || 0;
    if (!operatorId) {
      notify('Selecciona un operador', 'Debes elegir a quién se entrega el préstamo.', 'warning');
      return;
    }
    if (numericAmount <= 0) {
      notify('Monto inválido', 'Ingresa un valor mayor a 0.', 'warning');
      return;
    }
    createLoan({
      operatorId,
      amount: numericAmount,
      reason: reason.trim() || 'Adelanto / préstamo',
      date: dateTime,
    });
    setAmount('');
    setReason('');
    setDateTime(toLocalDateTimeInputValue(new Date()));
  };

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-amber-50/80 rounded-2xl border border-amber-200 p-4 shadow-card">
          <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" /> Pendiente por descontar
          </p>
          <p className="text-xl font-extrabold text-amber-950 mt-1 tabular-nums">
            <AnimatedCurrency value={summary.pendingAmount} currencyCode={db.settings.currencyCode} />
          </p>
          <p className="text-[11px] text-amber-800/80 mt-0.5">
            {summary.pendingCount} préstamo{summary.pendingCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Ya descontados
          </p>
          <p className="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">
            <AnimatedCurrency value={summary.deductedAmount} currencyCode={db.settings.currencyCode} />
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {summary.deductedCount} liquidado{summary.deductedCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <p className="text-xs font-semibold text-slate-500">Operadores con saldo</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            <AnimatedInteger value={summary.opsWithDebtCount} />
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">de {activeOperators.length} activos</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-card">
          <p className="text-xs font-semibold text-slate-500">Total registros</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            <AnimatedInteger value={db.loans.length} />
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Historial de adelantos</p>
        </div>
      </div>

      {/* Form + Summary Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Form: Nuevo préstamo */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 xl:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2.5 bg-gradient-to-r from-amber-50/60 to-white">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shadow-sm">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                Registrar Préstamo / Adelanto
              </h2>
              <p className="text-[11px] text-slate-500">Se descontará automáticamente en la liquidación</p>
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            <div>
              <label htmlFor="loan-op" className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                Operador *
              </label>
              <select
                id="loan-op"
                required
                value={operatorId}
                onChange={(e) => setOperatorId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none"
              >
                <option value="">Selecciona un operador...</option>
                {activeOperators.map((op) => {
                  const pending = operatorPendingMap[op.id]?.amount ?? 0;
                  return (
                    <option key={op.id} value={op.id}>
                      {op.name} {pending > 0 ? `(Debe ${formatCurrency(pending, db.settings.currencyCode)})` : '(Sin saldo)'}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label htmlFor="loan-amount" className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                Monto ({db.settings.currencyCode}) *
              </label>
              <input
                id="loan-amount"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Ej: 10000"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base font-bold tabular-nums focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none"
              />
            </div>

            <div>
              <label htmlFor="loan-reason" className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                Concepto / Motivo
              </label>
              <input
                id="loan-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ej: Almuerzo, transporte, adelanto..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 outline-none"
              />
            </div>

            <div>
              <label htmlFor="loan-date" className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
                Fecha y hora
              </label>
              <input
                id="loan-date"
                type="datetime-local"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-sky-500 outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold shadow-sm transition flex items-center justify-center gap-2"
            >
              <HandCoins className="w-4 h-4" />
              Guardar préstamo
            </button>
          </div>
        </form>

        {/* Right: Balance por operador + Listado */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          {/* Saldo pendiente por operador */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <UserCog className="w-4 h-4 text-sky-600" />
              Saldo pendiente por operador
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {db.operators.map((op) => {
                const pending = operatorPendingMap[op.id] ?? { amount: 0, count: 0 };
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => setOperatorFilter((prev) => (prev === op.id ? 'todos' : op.id))}
                    className={cn(
                      'p-3 rounded-xl border text-left transition',
                      operatorFilter === op.id
                        ? 'border-sky-500 bg-sky-50 ring-1 ring-sky-200'
                        : pending.amount > 0
                        ? 'border-amber-200 bg-amber-50/40 hover:bg-amber-50'
                        : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                    )}
                  >
                    <p className="text-xs font-bold text-slate-800 truncate">{op.name}</p>
                    <p
                      className={cn(
                        'text-sm font-extrabold tabular-nums mt-0.5',
                        pending.amount > 0 ? 'text-amber-800' : 'text-emerald-700'
                      )}
                    >
                      {formatCurrency(pending.amount, db.settings.currencyCode)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {pending.count === 0 ? 'Al día' : `${pending.count} pendiente${pending.count === 1 ? '' : 's'}`}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'todos' as LoanFilter, label: 'Todos' },
                { id: 'pendiente' as LoanFilter, label: `Pendientes (${summary.pendingCount})` },
                { id: 'descontado' as LoanFilter, label: `Descontados (${summary.deductedCount})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition',
                    statusFilter === f.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar operador o motivo..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-sky-500 outline-none text-xs"
              />
            </div>
          </div>

          {/* Listado */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
            {filteredLoans.length === 0 ? (
              <p className="text-xs text-slate-400 py-10 text-center">
                No hay préstamos registrados para este filtro.
              </p>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredLoans.map((loan) => {
                    const remaining = getLoanRemainingBalance(loan);
                    const paid = loan.status === 'descontado' ? loan.amount : loan.paidAmount ?? 0;
                    const isPartial = loan.status === 'pendiente' && paid > 0;
                    const paidPct = loan.amount > 0 ? Math.min(100, (paid / loan.amount) * 100) : 0;

                    return (
                      <div key={loan.id} className="p-4 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-900">{loan.operatorName}</span>
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                loan.status === 'pendiente'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              )}
                            >
                              {isPartial
                                ? 'Saldo parcial'
                                : loan.status === 'pendiente'
                                ? 'Pendiente'
                                : 'Descontado'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">{loan.reason}</p>
                          {isPartial && (
                            <div className="space-y-1 pt-0.5">
                              <div className="h-1.5 w-full max-w-[180px] rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full bg-amber-500 rounded-full"
                                  style={{ width: `${paidPct}%` }}
                                />
                              </div>
                              <p className="text-[10px] text-amber-800 font-semibold">
                                Abonado {formatCurrency(paid, db.settings.currencyCode)} de{' '}
                                {formatCurrency(loan.amount, db.settings.currencyCode)}
                              </p>
                            </div>
                          )}
                          <p className="text-[11px] text-slate-400">
                            {formatDateTime(loan.date)} · Por {loan.createdByRole === 'administrador' ? 'Admin' : 'Operador'}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <div className="text-right">
                            <span className="text-sm font-extrabold text-slate-900 tabular-nums block">
                              {formatCurrency(
                                loan.status === 'pendiente' ? remaining : loan.amount,
                                db.settings.currencyCode
                              )}
                            </span>
                            {isPartial && (
                              <span className="text-[10px] text-slate-400">pendiente</span>
                            )}
                          </div>
                          {isAdmin && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => toggleLoanStatus(loan.id)}
                                className="px-2 py-1 rounded-md border border-slate-200 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
                              >
                                {loan.status === 'pendiente' ? 'Marcar desc.' : 'Reabrir'}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteLoan(loan.id)}
                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                title="Eliminar"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-100">
                      <tr>
                        <th className="py-3 px-4">Fecha y hora</th>
                        <th className="py-3 px-4">Operador</th>
                        <th className="py-3 px-4">Concepto</th>
                        <th className="py-3 px-4">Estado / Abono</th>
                        <th className="py-3 px-4 text-right">Original</th>
                        <th className="py-3 px-4 text-right">Pendiente</th>
                        {isAdmin && <th className="py-3 px-4 text-right">Acciones</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredLoans.map((loan) => {
                        const remaining = getLoanRemainingBalance(loan);
                        const paid = loan.status === 'descontado' ? loan.amount : loan.paidAmount ?? 0;
                        const isPartial = loan.status === 'pendiente' && paid > 0;
                        const paidPct = loan.amount > 0 ? Math.min(100, (paid / loan.amount) * 100) : 0;

                        return (
                          <tr key={loan.id} className="hover:bg-slate-50/70 transition">
                            <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                              {formatDateTime(loan.date)}
                            </td>
                            <td className="py-3 px-4 font-bold text-slate-900">{loan.operatorName}</td>
                            <td className="py-3 px-4 text-slate-600">
                              <p>{loan.reason}</p>
                              <p className="text-[10px] text-slate-400">
                                Registrado por {loan.createdByRole === 'administrador' ? 'Administrador' : 'Operador'}
                              </p>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={cn(
                                  'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border',
                                  loan.status === 'pendiente'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                )}
                              >
                                {isPartial
                                  ? 'Saldo parcial'
                                  : loan.status === 'pendiente'
                                  ? 'Pendiente'
                                  : 'Descontado'}
                              </span>
                              {loan.settlementId && (
                                <span className="ml-1.5 text-[10px] font-mono text-slate-400">
                                  {loan.settlementId}
                                </span>
                              )}
                              {isPartial && (
                                <div className="mt-1.5 space-y-0.5 max-w-[140px]">
                                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                    <div
                                      className="h-full bg-amber-500 rounded-full"
                                      style={{ width: `${paidPct}%` }}
                                    />
                                  </div>
                                  <p className="text-[10px] text-slate-500">
                                    Abonado: {formatCurrency(paid, db.settings.currencyCode)}
                                  </p>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right text-slate-500 tabular-nums">
                              {formatCurrency(loan.amount, db.settings.currencyCode)}
                            </td>
                            <td
                              className={cn(
                                'py-3 px-4 text-right font-extrabold tabular-nums',
                                remaining > 0 ? 'text-amber-800' : 'text-emerald-700'
                              )}
                            >
                              {formatCurrency(remaining, db.settings.currencyCode)}
                            </td>
                            {isAdmin && (
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleLoanStatus(loan.id)}
                                    className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-600 transition"
                                  >
                                    {loan.status === 'pendiente' ? 'Marcar saldado' : 'Reabrir'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (window.confirm(`¿Eliminar préstamo de ${loan.operatorName}?`)) {
                                        deleteLoan(loan.id);
                                      }
                                    }}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                                    title="Eliminar préstamo"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
