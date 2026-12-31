import React from 'react';
import { cn } from '../../lib/utils';
import type { VehicleType } from '../../types';

interface PlateBadgeProps {
  plate: string;
  vehicleType?: VehicleType;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const PlateBadge: React.FC<PlateBadgeProps> = ({
  plate,
  vehicleType = 'auto',
  size = 'md',
  className,
}) => {
  // Estilo sutil inspirado en placas reales: amarillo clásico para auto/suv, blanco limpio para moto
  const isMoto = vehicleType === 'moto';
  const sizeClasses = {
    sm: 'px-2 py-0.5 text-[11px] tracking-[0.08em] rounded border',
    md: 'px-2.5 py-0.5 text-xs tracking-[0.1em] rounded-md border-[1.5px]',
    lg: 'px-3.5 py-1 text-sm tracking-[0.12em] rounded-lg border-2',
  }[size];

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center font-mono font-bold uppercase leading-none shadow-sm select-all',
        isMoto
          ? 'bg-slate-50 border-slate-700 text-slate-900'
          : 'bg-amber-300/90 border-slate-900 text-slate-950',
        sizeClasses,
        className
      )}
    >
      {plate}
    </span>
  );
};
