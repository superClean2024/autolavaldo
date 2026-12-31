import React from 'react';
import { cn, STATUS_LABELS } from '../../lib/utils';
import type { OrderStatus } from '../../types';

const STATUS_STYLES: Record<OrderStatus, { pill: string; dot: string }> = {
  en_espera: {
    pill: 'bg-amber-50 text-amber-800 border-amber-200/90',
    dot: 'bg-amber-500',
  },
  lavando: {
    pill: 'bg-sky-50 text-sky-800 border-sky-200/90',
    dot: 'bg-sky-500 animate-pulse',
  },
  listo: {
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200/90',
    dot: 'bg-emerald-500',
  },
  entregado: {
    pill: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
  },
};

export const StatusBadge: React.FC<{ status: OrderStatus; className?: string }> = ({ status, className }) => {
  const styles = STATUS_STYLES[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
        styles.pill,
        className
      )}
    >
      <span className={cn('w-1.5 h-1.5 rounded-full', styles.dot)} />
      {STATUS_LABELS[status]}
    </span>
  );
};
