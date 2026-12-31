export type VehicleType = 'auto' | 'suv' | 'moto';

export type PaymentMethod = 'efectivo' | 'transferencia' | 'tarjeta';

export type OrderStatus = 'en_espera' | 'lavando' | 'listo' | 'entregado';

export type UserRole = 'operador' | 'administrador';

export interface UserSession {
  email: string;
  name: string;
  role: UserRole;
  authMode: 'demo' | 'supabase';
}

export type AppSection =
  | 'pos'
  | 'fidelidad'
  | 'prestamos'
  | 'cierre'
  | 'liquidacion'
  | 'metricas'
  | 'config';

export type CurrencyCode = 'COP' | 'MXN' | 'USD' | 'PEN' | 'CLP';

export type DiscountType = 'percent' | 'fixed';

export type LoyaltyRewardType = 'free_basic' | 'percent' | 'fixed';

export interface ServiceItem {
  id: string;
  name: string;
  description: string;
  durationMin: number;
  prices: Record<VehicleType, number>;
  availableFor: Record<VehicleType, boolean>; // Habilitado por tipo de vehículo
  commissionPercent: number; // % de pago al operador (0 - 100)
  active: boolean;
  isBasicRewardEligible?: boolean;
}

export interface OrderServiceLine {
  serviceId: string;
  name: string;
  price: number;
}

export interface Operator {
  id: string;
  name: string;
  phone: string;
  specialty: string;
  active: boolean;
  createdAt: string; // ISO
}

export type LoanStatus = 'pendiente' | 'descontado';

export interface LoanPaymentEntry {
  amount: number;
  date: string; // ISO
  settlementId?: string;
}

export interface OperatorLoan {
  id: string;
  operatorId: string;
  operatorName: string;
  amount: number; // Monto original del préstamo
  paidAmount: number; // Monto ya descontado / abonado
  payments?: LoanPaymentEntry[]; // Historial de abonos realizados
  reason: string;
  date: string; // ISO
  status: LoanStatus;
  settledAt?: string; // ISO
  settlementId?: string;
  createdByRole: UserRole;
}

export interface LoanDeductionEntry {
  loanId: string;
  amount: number;
}

export interface OperatorSettlement {
  id: string;
  operatorId: string;
  operatorName: string;
  periodStart: string; // datetime-local string
  periodEnd: string; // datetime-local string
  servicesCount: number;
  grossServicesTotal: number;
  commissionTotal: number;
  loansDeducted: number;
  loanIds: string[];
  loanDeductions?: LoanDeductionEntry[];
  netPayable: number;
  servicePercentages: Record<string, number>;
  createdAt: string; // ISO
}

export interface Order {
  id: string;
  plate: string;
  customerName: string;
  customerPhone: string;
  vehicleType: VehicleType;
  items: OrderServiceLine[];
  subtotal: number;
  couponCode?: string;
  couponDiscount: number;
  loyaltyRedeemed: boolean;
  loyaltyDiscount: number;
  total: number;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  assignedOperatorId?: string;
  assignedOperatorName?: string;
  notes: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  deliveredAt?: string; // ISO
}

export interface CustomerProfile {
  plate: string;
  name: string;
  phone: string;
  vehicleType: VehicleType;
  paidVisits: number; // Total paid (non-redeemed) washes counted for loyalty
  redeemedRewards: number;
  totalSpent: number;
  lastVisitAt: string; // ISO
  createdAt: string; // ISO
}

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: DiscountType;
  discountValue: number;
  minAmount: number;
  maxUses?: number;
  usedCount: number;
  expiresAt?: string; // YYYY-MM-DD
  active: boolean;
  createdAt: string; // ISO
}

export interface LoyaltyConfig {
  visitsRequired: number; // e.g. 5 -> 6th wash free / discounted
  rewardType: LoyaltyRewardType;
  rewardValue: number; // % when percent, amount when fixed
}

export interface AppSettings {
  businessName: string;
  tagline: string;
  countryCode: string; // e.g. "57"
  currencyCode: CurrencyCode;
  currencyLocale: string;
  whatsappTemplate: string;
  loyalty: LoyaltyConfig;
}

export interface AppDatabase {
  services: ServiceItem[];
  operators: Operator[];
  loans: OperatorLoan[];
  settlements: OperatorSettlement[];
  orders: Order[];
  customers: CustomerProfile[];
  coupons: Coupon[];
  settings: AppSettings;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'info' | 'warning' | 'error';
}
