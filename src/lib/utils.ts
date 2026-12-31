import type {
  AppSettings,
  Coupon,
  CurrencyCode,
  CustomerProfile,
  LoyaltyConfig,
  OperatorLoan,
  Order,
  OrderStatus,
  PaymentMethod,
  ServiceItem,
  VehicleType,
} from '../types';

export const VEHICLE_LABELS: Record<VehicleType, string> = {
  auto: 'Automóvil',
  suv: 'Camioneta/SUV',
  moto: 'Moto',
};

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
};

export const STATUS_LABELS: Record<OrderStatus, string> = {
  en_espera: 'En espera',
  lavando: 'Lavando',
  listo: 'Listo',
  entregado: 'Entregado',
};

export const STATUS_FLOW: OrderStatus[] = ['en_espera', 'lavando', 'listo', 'entregado'];

export const NEXT_STATUS: Record<OrderStatus, OrderStatus | null> = {
  en_espera: 'lavando',
  lavando: 'listo',
  listo: 'entregado',
  entregado: null,
};

export const PREV_STATUS: Record<OrderStatus, OrderStatus | null> = {
  en_espera: null,
  lavando: 'en_espera',
  listo: 'lavando',
  entregado: 'listo',
};

export const CURRENCY_PRESETS: Record<CurrencyCode, { label: string; locale: string; symbol: string; decimals: number }> = {
  COP: { label: 'Peso Colombiano (COP)', locale: 'es-CO', symbol: '$', decimals: 0 },
  MXN: { label: 'Peso Mexicano (MXN)', locale: 'es-MX', symbol: '$', decimals: 0 },
  USD: { label: 'Dólar (USD)', locale: 'en-US', symbol: '$', decimals: 2 },
  PEN: { label: 'Sol Peruano (PEN)', locale: 'es-PE', symbol: 'S/', decimals: 2 },
  CLP: { label: 'Peso Chileno (CLP)', locale: 'es-CL', symbol: '$', decimals: 0 },
};

export function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
}

export function formatCurrency(amount: number, currencyCode: CurrencyCode = 'COP'): string {
  const preset = CURRENCY_PRESETS[currencyCode] ?? CURRENCY_PRESETS.COP;
  return new Intl.NumberFormat(preset.locale, {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits: preset.decimals,
    maximumFractionDigits: preset.decimals,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatShortTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function sanitizePhoneForWhatsApp(phone: string, defaultCountryCode = '57'): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith(defaultCountryCode) && digits.length >= defaultCountryCode.length + 7) {
    return digits;
  }
  if (digits.length === 10) {
    return `${defaultCountryCode}${digits}`;
  }
  return digits;
}

export function buildWhatsAppMessage(order: Order, settings: AppSettings): string {
  const serviceList = order.items.map((i) => i.name).join(', ');
  const totalFormatted = formatCurrency(order.total, settings.currencyCode);
  return settings.whatsappTemplate
    .replaceAll('{cliente}', order.customerName || 'cliente')
    .replaceAll('{placa}', order.plate)
    .replaceAll('{vehiculo}', VEHICLE_LABELS[order.vehicleType])
    .replaceAll('{servicios}', serviceList)
    .replaceAll('{total}', totalFormatted)
    .replaceAll('{negocio}', settings.businessName);
}

export function buildWhatsAppUrl(order: Order, settings: AppSettings): string {
  const phone = sanitizePhoneForWhatsApp(order.customerPhone, settings.countryCode);
  const message = buildWhatsAppMessage(order, settings);
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function getLoyaltyProgress(
  customer: Pick<CustomerProfile, 'paidVisits' | 'redeemedRewards'> | undefined,
  config: LoyaltyConfig
) {
  const paidVisits = customer?.paidVisits ?? 0;
  const redeemedRewards = customer?.redeemedRewards ?? 0;
  const required = Math.max(1, config.visitsRequired);
  const availableRewards = Math.max(0, Math.floor(paidVisits / required) - redeemedRewards);
  const currentCycleVisits = availableRewards > 0 ? required : paidVisits % required;
  const remaining = Math.max(0, required - currentCycleVisits);
  return {
    paidVisits,
    redeemedRewards,
    required,
    availableRewards,
    rewardAvailable: availableRewards > 0,
    currentCycleVisits,
    remaining,
    progressPct: Math.min(100, (currentCycleVisits / required) * 100),
  };
}

export function computeLoyaltyDiscount(
  selectedServices: { serviceId: string; price: number }[],
  allServices: ServiceItem[],
  vehicleType: VehicleType,
  config: LoyaltyConfig
): number {
  const subtotal = selectedServices.reduce((acc, item) => acc + item.price, 0);
  if (subtotal <= 0) return 0;

  if (config.rewardType === 'free_basic') {
    const basicSelected = selectedServices.find((line) => {
      const svc = allServices.find((s) => s.id === line.serviceId);
      return svc?.isBasicRewardEligible;
    });
    if (basicSelected) {
      return basicSelected.price;
    }
    const basicCatalog = allServices.find((s) => s.isBasicRewardEligible && s.active) ?? allServices[0];
    if (basicCatalog) {
      return Math.min(subtotal, basicCatalog.prices[vehicleType]);
    }
    return 0;
  }

  if (config.rewardType === 'percent') {
    return Math.round((subtotal * Math.min(100, Math.max(0, config.rewardValue))) / 100);
  }

  return Math.min(subtotal, Math.max(0, config.rewardValue));
}

export function validateCoupon(
  coupon: Coupon | undefined,
  subtotalAfterLoyalty: number
): { valid: boolean; reason?: string; discount: number } {
  if (!coupon) {
    return { valid: false, reason: 'Cupón no encontrado.', discount: 0 };
  }
  if (!coupon.active) {
    return { valid: false, reason: 'Este cupón está inactivo.', discount: 0 };
  }
  if (coupon.expiresAt) {
    const todayStr = toLocalDateInputValue(new Date());
    if (coupon.expiresAt < todayStr) {
      return { valid: false, reason: `Este cupón expiró el ${coupon.expiresAt}.`, discount: 0 };
    }
  }
  if (coupon.maxUses !== undefined && coupon.maxUses > 0 && coupon.usedCount >= coupon.maxUses) {
    return { valid: false, reason: 'Este cupón alcanzó el límite de usos.', discount: 0 };
  }
  if (coupon.minAmount > 0 && subtotalAfterLoyalty < coupon.minAmount) {
    return { valid: false, reason: `Compra mínima de ${coupon.minAmount.toLocaleString('es-CO')} para aplicar este cupón.`, discount: 0 };
  }

  const rawDiscount =
    coupon.discountType === 'percent'
      ? Math.round((subtotalAfterLoyalty * Math.min(100, coupon.discountValue)) / 100)
      : coupon.discountValue;

  return {
    valid: true,
    discount: Math.min(subtotalAfterLoyalty, Math.max(0, rawDiscount)),
  };
}

export function toLocalDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalDateTimeInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export interface SettlementCSVRow {
  fecha: string;
  hora: string;
  orderId: string;
  plate: string;
  serviceName: string;
  servicePrice: number;
  percent: number;
  commission: number;
}

export function getLoanRemainingBalance(loan: Pick<OperatorLoan, 'amount' | 'paidAmount' | 'status'>): number {
  if (loan.status === 'descontado') return 0;
  const paid = typeof loan.paidAmount === 'number' ? loan.paidAmount : 0;
  return Math.max(0, loan.amount - paid);
}

export function exportSettlementToCSV(
  operatorName: string,
  periodStart: string,
  periodEnd: string,
  rows: SettlementCSVRow[],
  summary: { grossTotal: number; commissionTotal: number; loansDeducted: number; netPayable: number },
  currencyCode: CurrencyCode,
  filename: string
): void {
  const escapeCell = (value: string | number | undefined): string => {
    const str = String(value ?? '').replaceAll('"', '""');
    return `"${str}"`;
  };

  const lines: string[] = [
    ['LIQUIDACIÓN DE OPERADOR', operatorName].map(escapeCell).join(';'),
    ['Período desde', periodStart.replace('T', ' '), 'Hasta', periodEnd.replace('T', ' ')].map(escapeCell).join(';'),
    '',
    ['Fecha', 'Hora', 'Orden', 'Placa', 'Servicio', `Valor Servicio (${currencyCode})`, '% Pago', `Comisión (${currencyCode})`]
      .map(escapeCell)
      .join(';'),
    ...rows.map((r) =>
      [r.fecha, r.hora, r.orderId, r.plate, r.serviceName, r.servicePrice, `${r.percent}%`, r.commission]
        .map(escapeCell)
        .join(';')
    ),
    '',
    ['Total bruto servicios', summary.grossTotal].map(escapeCell).join(';'),
    ['Total comisión ganada', summary.commissionTotal].map(escapeCell).join(';'),
    ['Préstamos descontados', -summary.loansDeducted].map(escapeCell).join(';'),
    ['LIQUIDACIÓN FINAL A PAGAR', summary.netPayable].map(escapeCell).join(';'),
  ];

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function generateOrderId(existingCount: number): string {
  const num = String(1001 + existingCount).padStart(4, '0');
  return `ORD-${num}`;
}

export function generateRandomCouponCode(): string {
  const prefixes = ['LAVADO', 'BRILLO', 'VIP', 'PROMO', 'AUTO', 'FRESH'];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const suffix = Math.floor(10 + Math.random() * 89);
  return `${prefix}${suffix}`;
}

export function exportOrdersToCSV(orders: Order[], currencyCode: CurrencyCode, filename: string): void {
  const headers = [
    'ID Orden',
    'Fecha',
    'Hora',
    'Placa',
    'Tipo Vehículo',
    'Cliente',
    'WhatsApp',
    'Servicios',
    `Subtotal (${currencyCode})`,
    'Cupón',
    `Desc. Cupón (${currencyCode})`,
    'Premio Fidelidad',
    `Desc. Fidelidad (${currencyCode})`,
    `Total (${currencyCode})`,
    'Método de Pago',
    'Estado',
    'Operador Asignado',
    'Notas',
  ];

  const escapeCell = (value: string | number | boolean | undefined): string => {
    const str = String(value ?? '').replaceAll('"', '""');
    return `"${str}"`;
  };

  const rows = orders.map((order) => {
    const dt = new Date(order.createdAt);
    const fecha = dt.toLocaleDateString('es-CO');
    const hora = dt.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false });
    return [
      order.id,
      fecha,
      hora,
      order.plate,
      VEHICLE_LABELS[order.vehicleType],
      order.customerName,
      order.customerPhone,
      order.items.map((i) => i.name).join(' + '),
      order.subtotal,
      order.couponCode ?? '',
      order.couponDiscount,
      order.loyaltyRedeemed ? 'Sí' : 'No',
      order.loyaltyDiscount,
      order.total,
      PAYMENT_LABELS[order.paymentMethod],
      STATUS_LABELS[order.status],
      order.assignedOperatorName ?? 'Sin asignar',
      order.notes,
    ]
      .map(escapeCell)
      .join(';');
  });

  // BOM UTF-8 para compatibilidad directa con Microsoft Excel
  const csvContent = '\uFEFF' + [headers.map(escapeCell).join(';'), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
