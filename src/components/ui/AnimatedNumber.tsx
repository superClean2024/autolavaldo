import React from 'react';
import NumberFlow from '@number-flow/react';
import { CURRENCY_PRESETS } from '../../lib/utils';
import type { CurrencyCode } from '../../types';

interface AnimatedCurrencyProps {
  value: number;
  currencyCode?: CurrencyCode;
  prefix?: string;
  className?: string;
}

export const AnimatedCurrency: React.FC<AnimatedCurrencyProps> = ({
  value,
  currencyCode = 'COP',
  prefix,
  className,
}) => {
  const preset = CURRENCY_PRESETS[currencyCode] ?? CURRENCY_PRESETS.COP;
  const safeVal = Number.isFinite(value) ? value : 0;

  return (
    <NumberFlow
      value={safeVal}
      locales={preset.locale}
      prefix={prefix}
      format={{
        style: 'currency',
        currency: currencyCode,
        minimumFractionDigits: preset.decimals,
        maximumFractionDigits: preset.decimals,
      }}
      className={className}
    />
  );
};

interface AnimatedIntegerProps {
  value: number;
  className?: string;
}

export const AnimatedInteger: React.FC<AnimatedIntegerProps> = ({ value, className }) => {
  const safeVal = Number.isFinite(value) ? Math.round(value) : 0;
  return <NumberFlow value={safeVal} className={className} />;
};
