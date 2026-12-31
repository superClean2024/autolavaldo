import React, { useState } from 'react';
import { ClipboardPlus, LayoutGrid } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { cn } from '../../lib/utils';
import { OrderForm } from './OrderForm';
import { StatusBoard } from './StatusBoard';

export const PosView: React.FC = () => {
  const { db } = useApp();
  const [mobileTab, setMobileTab] = useState<'form' | 'board'>('form');

  const activeCount = db.orders.filter((o) => o.status !== 'entregado').length;
  const readyCount = db.orders.filter((o) => o.status === 'listo').length;

  return (
    <div className="space-y-4">
      {/* Mobile / Tablet Quick Switcher */}
      <div className="lg:hidden grid grid-cols-2 gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-card">
        <button
          type="button"
          onClick={() => setMobileTab('form')}
          className={cn(
            'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition',
            mobileTab === 'form'
              ? 'bg-sky-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50'
          )}
        >
          <ClipboardPlus className="w-4 h-4" />
          Nueva Orden
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('board')}
          className={cn(
            'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition',
            mobileTab === 'board'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-50'
          )}
        >
          <LayoutGrid className="w-4 h-4" />
          <span>Tablero ({activeCount})</span>
          {readyCount > 0 && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          )}
        </button>
      </div>

      {/* Desktop Split Layout / Mobile Single Tab */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className={cn('lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20', mobileTab !== 'form' && 'hidden lg:block')}>
          <OrderForm onOrderCreated={() => setMobileTab('board')} />
        </div>
        <div className={cn('lg:col-span-7 xl:col-span-8', mobileTab !== 'board' && 'hidden lg:block')}>
          <StatusBoard />
        </div>
      </div>
    </div>
  );
};
