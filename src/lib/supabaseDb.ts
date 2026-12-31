import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS } from '../data/seed';
import type {
  AppDatabase,
  AppSettings,
  Coupon,
  CurrencyCode,
  CustomerProfile,
  LoanDeductionEntry,
  LoanPaymentEntry,
  LoyaltyRewardType,
  Operator,
  OperatorLoan,
  OperatorSettlement,
  Order,
  OrderServiceLine,
  OrderStatus,
  PaymentMethod,
  ServiceItem,
  UserRole,
  VehicleType,
} from '../types';

/* eslint-disable @typescript-eslint/no-explicit-any */

function toNum(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// ---------------------------------------------------------------------------
// Mappers: Postgres Row <-> App Type
// ---------------------------------------------------------------------------

function mapServiceFromRow(row: any): ServiceItem {
  const prices = row.prices ?? {};
  const available = row.available_for ?? {};
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    durationMin: toNum(row.duration_min, 30),
    prices: {
      auto: toNum(prices.auto, 25000),
      suv: toNum(prices.suv, 35000),
      moto: toNum(prices.moto, 15000),
    },
    availableFor: {
      auto: available.auto !== false,
      suv: available.suv !== false,
      moto: available.moto !== false,
    },
    commissionPercent: toNum(row.commission_percent, 40),
    active: row.active !== false,
    isBasicRewardEligible: Boolean(row.is_basic_reward_eligible),
  };
}

function mapServiceToRow(svc: ServiceItem) {
  return {
    id: svc.id,
    name: svc.name,
    description: svc.description,
    duration_min: svc.durationMin,
    prices: svc.prices,
    available_for: svc.availableFor,
    commission_percent: svc.commissionPercent,
    active: svc.active,
    is_basic_reward_eligible: Boolean(svc.isBasicRewardEligible),
  };
}

function mapOperatorFromRow(row: any): Operator {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    phone: String(row.phone ?? ''),
    specialty: String(row.specialty ?? ''),
    active: row.active !== false,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

function mapOperatorToRow(op: Operator) {
  return {
    id: op.id,
    name: op.name,
    phone: op.phone,
    specialty: op.specialty,
    active: op.active,
    created_at: op.createdAt,
  };
}

function mapLoanFromRow(row: any): OperatorLoan {
  const status = row.status === 'descontado' ? 'descontado' : 'pendiente';
  const amount = toNum(row.amount);
  const paidAmount =
    row.paid_amount !== undefined && row.paid_amount !== null
      ? toNum(row.paid_amount)
      : status === 'descontado'
      ? amount
      : 0;
  const payments: LoanPaymentEntry[] = Array.isArray(row.payments)
    ? row.payments.map((p: any) => ({
        amount: toNum(p.amount),
        date: String(p.date ?? new Date().toISOString()),
        settlementId: p.settlementId ? String(p.settlementId) : undefined,
      }))
    : [];

  return {
    id: String(row.id),
    operatorId: String(row.operator_id),
    operatorName: String(row.operator_name ?? ''),
    amount,
    paidAmount,
    payments,
    reason: String(row.reason ?? ''),
    date: row.date ?? row.created_at ?? new Date().toISOString(),
    status,
    settledAt: row.settled_at ?? undefined,
    settlementId: row.settlement_id ?? undefined,
    createdByRole: (row.created_by_role === 'administrador' ? 'administrador' : 'operador') as UserRole,
  };
}

function mapLoanToRow(loan: OperatorLoan) {
  return {
    id: loan.id,
    operator_id: loan.operatorId,
    operator_name: loan.operatorName,
    amount: loan.amount,
    paid_amount: loan.paidAmount ?? 0,
    payments: loan.payments ?? [],
    reason: loan.reason,
    date: loan.date,
    status: loan.status,
    settled_at: loan.settledAt ?? null,
    settlement_id: loan.settlementId ?? null,
    created_by_role: loan.createdByRole,
  };
}

function mapSettlementFromRow(row: any): OperatorSettlement {
  const loanDeductions: LoanDeductionEntry[] = Array.isArray(row.loan_deductions)
    ? row.loan_deductions.map((d: any) => ({
        loanId: String(d.loanId ?? d.loan_id ?? ''),
        amount: toNum(d.amount),
      }))
    : [];

  return {
    id: String(row.id),
    operatorId: String(row.operator_id),
    operatorName: String(row.operator_name ?? ''),
    periodStart: String(row.period_start ?? ''),
    periodEnd: String(row.period_end ?? ''),
    servicesCount: toNum(row.services_count),
    grossServicesTotal: toNum(row.gross_services_total),
    commissionTotal: toNum(row.commission_total),
    loansDeducted: toNum(row.loans_deducted),
    loanIds: Array.isArray(row.loan_ids) ? row.loan_ids.map(String) : [],
    loanDeductions,
    netPayable: toNum(row.net_payable),
    servicePercentages:
      row.service_percentages && typeof row.service_percentages === 'object'
        ? row.service_percentages
        : {},
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

function mapSettlementToRow(s: OperatorSettlement) {
  const toIsoOrNull = (raw: string) => {
    const dt = new Date(raw);
    return Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();
  };
  return {
    id: s.id,
    operator_id: s.operatorId,
    operator_name: s.operatorName,
    period_start: toIsoOrNull(s.periodStart),
    period_end: toIsoOrNull(s.periodEnd),
    services_count: s.servicesCount,
    gross_services_total: s.grossServicesTotal,
    commission_total: s.commissionTotal,
    loans_deducted: s.loansDeducted,
    loan_ids: s.loanIds,
    loan_deductions: s.loanDeductions ?? [],
    net_payable: s.netPayable,
    service_percentages: s.servicePercentages,
    created_at: s.createdAt,
  };
}

function mapCustomerFromRow(row: any): CustomerProfile {
  return {
    plate: String(row.plate),
    name: String(row.name ?? ''),
    phone: String(row.phone ?? ''),
    vehicleType: (row.vehicle_type ?? 'auto') as VehicleType,
    paidVisits: toNum(row.paid_visits),
    redeemedRewards: toNum(row.redeemed_rewards),
    totalSpent: toNum(row.total_spent),
    lastVisitAt: row.last_visit_at ?? new Date().toISOString(),
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

function mapCustomerToRow(c: CustomerProfile) {
  return {
    plate: c.plate,
    name: c.name,
    phone: c.phone,
    vehicle_type: c.vehicleType,
    paid_visits: c.paidVisits,
    redeemed_rewards: c.redeemedRewards,
    total_spent: c.totalSpent,
    last_visit_at: c.lastVisitAt,
    created_at: c.createdAt,
  };
}

function mapCouponFromRow(row: any): Coupon {
  return {
    id: String(row.id),
    code: String(row.code ?? '').toUpperCase(),
    description: String(row.description ?? ''),
    discountType: row.discount_type === 'fixed' ? 'fixed' : 'percent',
    discountValue: toNum(row.discount_value),
    minAmount: toNum(row.min_amount),
    maxUses: row.max_uses !== null && row.max_uses !== undefined ? toNum(row.max_uses) : undefined,
    usedCount: toNum(row.used_count),
    expiresAt: row.expires_at ?? undefined,
    active: row.active !== false,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

function mapCouponToRow(c: Coupon) {
  return {
    id: c.id,
    code: c.code.toUpperCase(),
    description: c.description,
    discount_type: c.discountType,
    discount_value: c.discountValue,
    min_amount: c.minAmount,
    max_uses: c.maxUses ?? null,
    used_count: c.usedCount,
    expires_at: c.expiresAt ?? null,
    active: c.active,
    created_at: c.createdAt,
  };
}

function mapOrderFromRow(row: any): Order {
  const items: OrderServiceLine[] = Array.isArray(row.items)
    ? row.items.map((item: any) => ({
        serviceId: String(item.serviceId ?? item.service_id ?? ''),
        name: String(item.name ?? ''),
        price: toNum(item.price),
      }))
    : [];

  return {
    id: String(row.id),
    plate: String(row.plate),
    customerName: String(row.customer_name ?? ''),
    customerPhone: String(row.customer_phone ?? ''),
    vehicleType: (row.vehicle_type ?? 'auto') as VehicleType,
    items,
    subtotal: toNum(row.subtotal),
    couponCode: row.coupon_code ?? undefined,
    couponDiscount: toNum(row.coupon_discount),
    loyaltyRedeemed: Boolean(row.loyalty_redeemed),
    loyaltyDiscount: toNum(row.loyalty_discount),
    total: toNum(row.total),
    paymentMethod: (row.payment_method ?? 'efectivo') as PaymentMethod,
    status: (row.status ?? 'en_espera') as OrderStatus,
    assignedOperatorId: row.assigned_operator_id ?? undefined,
    assignedOperatorName: row.assigned_operator_name ?? undefined,
    notes: String(row.notes ?? ''),
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
    deliveredAt: row.delivered_at ?? undefined,
  };
}

function mapOrderToRow(o: Order) {
  return {
    id: o.id,
    plate: o.plate,
    customer_name: o.customerName,
    customer_phone: o.customerPhone,
    vehicle_type: o.vehicleType,
    items: o.items,
    subtotal: o.subtotal,
    coupon_code: o.couponCode ?? null,
    coupon_discount: o.couponDiscount,
    loyalty_redeemed: o.loyaltyRedeemed,
    loyalty_discount: o.loyaltyDiscount,
    total: o.total,
    payment_method: o.paymentMethod,
    status: o.status,
    assigned_operator_id: o.assignedOperatorId ?? null,
    assigned_operator_name: o.assignedOperatorName ?? null,
    notes: o.notes,
    created_at: o.createdAt,
    updated_at: o.updatedAt,
    delivered_at: o.deliveredAt ?? null,
  };
}

function mapSettingsFromRow(row: any): AppSettings {
  if (!row) return DEFAULT_SETTINGS;
  return {
    businessName: String(row.business_name || DEFAULT_SETTINGS.businessName),
    tagline: String(row.tagline || DEFAULT_SETTINGS.tagline),
    countryCode: String(row.country_code || DEFAULT_SETTINGS.countryCode),
    currencyCode: (row.currency_code || DEFAULT_SETTINGS.currencyCode) as CurrencyCode,
    currencyLocale: String(row.currency_locale || DEFAULT_SETTINGS.currencyLocale),
    whatsappTemplate: String(row.whatsapp_template || DEFAULT_SETTINGS.whatsappTemplate),
    loyalty: {
      visitsRequired: Math.max(1, toNum(row.loyalty_visits_required, 5)),
      rewardType: (row.loyalty_reward_type || 'free_basic') as LoyaltyRewardType,
      rewardValue: toNum(row.loyalty_reward_value, 100),
    },
  };
}

function mapSettingsToRow(s: AppSettings) {
  return {
    id: 1,
    business_name: s.businessName,
    tagline: s.tagline,
    country_code: s.countryCode,
    currency_code: s.currencyCode,
    currency_locale: s.currencyLocale,
    whatsapp_template: s.whatsappTemplate,
    loyalty_visits_required: s.loyalty.visitsRequired,
    loyalty_reward_type: s.loyalty.rewardType,
    loyalty_reward_value: s.loyalty.rewardValue,
    updated_at: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Queries: Full database hydration
// ---------------------------------------------------------------------------

export async function fetchAllFromSupabase(client: SupabaseClient): Promise<AppDatabase> {
  const [
    servicesRes,
    operatorsRes,
    loansRes,
    settlementsRes,
    customersRes,
    couponsRes,
    ordersRes,
    settingsRes,
  ] = await Promise.all([
    client.from('services').select('*').order('created_at', { ascending: true }),
    client.from('operators').select('*').order('created_at', { ascending: true }),
    client.from('operator_loans').select('*').order('date', { ascending: false }),
    client.from('operator_settlements').select('*').order('created_at', { ascending: false }),
    client.from('customers').select('*').order('last_visit_at', { ascending: false }),
    client.from('coupons').select('*').order('created_at', { ascending: false }),
    client.from('orders').select('*').order('created_at', { ascending: false }),
    client.from('app_settings').select('*').eq('id', 1).maybeSingle(),
  ]);

  // Report critical table read failures (ignore operator_settlements RLS if operador)
  const criticalErrors = [
    servicesRes.error,
    operatorsRes.error,
    loansRes.error,
    customersRes.error,
    couponsRes.error,
    ordersRes.error,
    settingsRes.error,
  ].filter(Boolean);

  if (criticalErrors.length > 0) {
    throw new Error(criticalErrors[0]!.message);
  }

  return {
    services: (servicesRes.data ?? []).map(mapServiceFromRow),
    operators: (operatorsRes.data ?? []).map(mapOperatorFromRow),
    loans: (loansRes.data ?? []).map(mapLoanFromRow),
    settlements: settlementsRes.error ? [] : (settlementsRes.data ?? []).map(mapSettlementFromRow),
    customers: (customersRes.data ?? []).map(mapCustomerFromRow),
    coupons: (couponsRes.data ?? []).map(mapCouponFromRow),
    orders: (ordersRes.data ?? []).map(mapOrderFromRow),
    settings: mapSettingsFromRow(settingsRes.data),
  };
}

// ---------------------------------------------------------------------------
// Mutations (Write directly to Supabase)
// ---------------------------------------------------------------------------

export async function dbUpsertCustomer(client: SupabaseClient, customer: CustomerProfile) {
  const { error } = await client.from('customers').upsert(mapCustomerToRow(customer), {
    onConflict: 'plate',
  });
  if (error) throw new Error(error.message);
}

export async function dbInsertOrder(client: SupabaseClient, order: Order) {
  const { error } = await client.from('orders').insert(mapOrderToRow(order));
  if (error) throw new Error(error.message);
}

export async function dbUpdateOrderStatus(
  client: SupabaseClient,
  orderId: string,
  status: OrderStatus,
  updatedAt: string,
  deliveredAt?: string,
  paymentMethod?: PaymentMethod
) {
  const patch: Record<string, any> = { status, updated_at: updatedAt };
  if (status === 'entregado') {
    patch.delivered_at = deliveredAt ?? updatedAt;
  }
  if (paymentMethod) {
    patch.payment_method = paymentMethod;
  }
  const { error } = await client.from('orders').update(patch).eq('id', orderId);
  if (error) throw new Error(error.message);
}

export async function dbUpdateOrderPaymentMethod(
  client: SupabaseClient,
  orderId: string,
  paymentMethod: PaymentMethod,
  updatedAt: string
) {
  const { error } = await client
    .from('orders')
    .update({
      payment_method: paymentMethod,
      updated_at: updatedAt,
    })
    .eq('id', orderId);
  if (error) throw new Error(error.message);
}

export async function dbAssignOrderOperator(
  client: SupabaseClient,
  orderId: string,
  operatorId: string | null,
  operatorName: string | null,
  updatedAt: string
) {
  const { error } = await client
    .from('orders')
    .update({
      assigned_operator_id: operatorId,
      assigned_operator_name: operatorName,
      updated_at: updatedAt,
    })
    .eq('id', orderId);
  if (error) throw new Error(error.message);
}

export async function dbDeleteOrder(client: SupabaseClient, orderId: string) {
  const { error } = await client.from('orders').delete().eq('id', orderId);
  if (error) throw new Error(error.message);
}

export async function dbUpsertOperator(client: SupabaseClient, op: Operator) {
  const { error } = await client.from('operators').upsert(mapOperatorToRow(op), {
    onConflict: 'id',
  });
  if (error) throw new Error(error.message);
}

export async function dbToggleOperatorActive(
  client: SupabaseClient,
  operatorId: string,
  active: boolean
) {
  const { error } = await client.from('operators').update({ active }).eq('id', operatorId);
  if (error) throw new Error(error.message);
}

export async function dbDeleteOperator(client: SupabaseClient, operatorId: string) {
  const { error } = await client.from('operators').delete().eq('id', operatorId);
  if (error) throw new Error(error.message);
}

export async function dbInsertLoan(client: SupabaseClient, loan: OperatorLoan) {
  const { error } = await client.from('operator_loans').insert(mapLoanToRow(loan));
  if (error) throw new Error(error.message);
}

export async function dbUpdateLoan(client: SupabaseClient, loan: OperatorLoan) {
  const { error } = await client
    .from('operator_loans')
    .update({
      amount: loan.amount,
      paid_amount: loan.paidAmount ?? 0,
      payments: loan.payments ?? [],
      status: loan.status,
      settled_at: loan.settledAt ?? null,
      settlement_id: loan.settlementId ?? null,
    })
    .eq('id', loan.id);
  if (error) throw new Error(error.message);
}

export async function dbDeleteLoan(client: SupabaseClient, loanId: string) {
  const { error } = await client.from('operator_loans').delete().eq('id', loanId);
  if (error) throw new Error(error.message);
}

export async function dbInsertSettlement(client: SupabaseClient, settlement: OperatorSettlement) {
  const { error } = await client
    .from('operator_settlements')
    .insert(mapSettlementToRow(settlement));
  if (error) throw new Error(error.message);
}

export async function dbUpsertService(client: SupabaseClient, svc: ServiceItem) {
  const { error } = await client.from('services').upsert(mapServiceToRow(svc), {
    onConflict: 'id',
  });
  if (error) throw new Error(error.message);
}

export async function dbUpdateServiceCommission(
  client: SupabaseClient,
  serviceId: string,
  commissionPercent: number
) {
  const { error } = await client
    .from('services')
    .update({ commission_percent: commissionPercent })
    .eq('id', serviceId);
  if (error) throw new Error(error.message);
}

export async function dbDeleteService(client: SupabaseClient, serviceId: string) {
  const { error } = await client.from('services').delete().eq('id', serviceId);
  if (error) throw new Error(error.message);
}

export async function dbUpsertCoupon(client: SupabaseClient, coupon: Coupon) {
  const { error } = await client.from('coupons').upsert(mapCouponToRow(coupon), {
    onConflict: 'id',
  });
  if (error) throw new Error(error.message);
}

export async function dbToggleCouponActive(
  client: SupabaseClient,
  couponId: string,
  active: boolean
) {
  const { error } = await client.from('coupons').update({ active }).eq('id', couponId);
  if (error) throw new Error(error.message);
}

export async function dbIncrementCouponUse(client: SupabaseClient, couponCode: string) {
  const { error } = await client.rpc('increment_coupon_use', { target_code: couponCode });
  if (error) {
    // Soft fallback in case RPC wasn't executed yet (works for Admins)
    const { data } = await client
      .from('coupons')
      .select('id, used_count')
      .ilike('code', couponCode)
      .maybeSingle();
    if (data?.id) {
      await client
        .from('coupons')
        .update({ used_count: toNum(data.used_count) + 1 })
        .eq('id', data.id);
    }
  }
}

export async function dbDeleteCoupon(client: SupabaseClient, couponId: string) {
  const { error } = await client.from('coupons').delete().eq('id', couponId);
  if (error) throw new Error(error.message);
}

export async function dbUpsertSettings(client: SupabaseClient, settings: AppSettings) {
  const { error } = await client.from('app_settings').upsert(mapSettingsToRow(settings), {
    onConflict: 'id',
  });
  if (error) throw new Error(error.message);
}

/**
 * Carga un conjunto de datos (catálogo base o datos de prueba) respetando el orden de FKs.
 */
export async function dbSeedDatabase(
  client: SupabaseClient,
  data: AppDatabase,
  options: { includeDemoActivity: boolean }
) {
  // 1. Settings
  await dbUpsertSettings(client, data.settings);

  // 2. Services
  if (data.services.length > 0) {
    const { error } = await client
      .from('services')
      .upsert(data.services.map(mapServiceToRow), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }

  // 3. Operators
  if (data.operators.length > 0) {
    const { error } = await client
      .from('operators')
      .upsert(data.operators.map(mapOperatorToRow), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }

  if (!options.includeDemoActivity) return;

  // 4. Coupons
  if (data.coupons.length > 0) {
    const { error } = await client
      .from('coupons')
      .upsert(data.coupons.map(mapCouponToRow), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }

  // 5. Customers (must precede orders due to FK orders.plate -> customers.plate)
  if (data.customers.length > 0) {
    const { error } = await client
      .from('customers')
      .upsert(data.customers.map(mapCustomerToRow), { onConflict: 'plate' });
    if (error) throw new Error(error.message);
  }

  // 6. Orders
  if (data.orders.length > 0) {
    const { error } = await client
      .from('orders')
      .upsert(data.orders.map(mapOrderToRow), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }

  // 7. Loans
  if (data.loans.length > 0) {
    const { error } = await client
      .from('operator_loans')
      .upsert(data.loans.map(mapLoanToRow), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
}

// ---------------------------------------------------------------------------
// Realtime Subscription (Multi-device sync)
// ---------------------------------------------------------------------------

const REALTIME_TABLES = [
  'services',
  'operators',
  'operator_loans',
  'operator_settlements',
  'customers',
  'coupons',
  'orders',
  'app_settings',
];

export function subscribeToSupabaseChanges(
  client: SupabaseClient,
  onDatabaseChange: () => void,
  onStatusChange?: (status: string) => void
): RealtimeChannel {
  let channel = client.channel('aquabrillo-realtime-sync');
  REALTIME_TABLES.forEach((table) => {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      () => {
        onDatabaseChange();
      }
    );
  });
  return channel.subscribe((status) => {
    onStatusChange?.(status);
  });
}
