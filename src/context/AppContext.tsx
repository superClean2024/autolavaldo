import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { buildSeedDatabase, buildSeedLoans, SEED_OPERATORS } from '../data/seed';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { generateOrderId, normalizePlate } from '../lib/utils';
import type {
  AppDatabase,
  AppSection,
  AppSettings,
  Coupon,
  CustomerProfile,
  Operator,
  OperatorLoan,
  OperatorSettlement,
  Order,
  OrderServiceLine,
  OrderStatus,
  PaymentMethod,
  ServiceItem,
  ToastMessage,
  UserRole,
  UserSession,
  VehicleType,
} from '../types';

const STORAGE_KEY = 'aquabrillo_db_v1';
const ROLE_STORAGE_KEY = 'aquabrillo_role_v1';
const SESSION_STORAGE_KEY = 'aquabrillo_session_v1';

export const DEMO_ACCOUNTS = [
  {
    email: 'admin@aquabrillo.com',
    password: 'admin123',
    name: 'Administrador Principal',
    role: 'administrador' as UserRole,
  },
  {
    email: 'operador@aquabrillo.com',
    password: 'operador123',
    name: 'Operador de Turno',
    role: 'operador' as UserRole,
  },
];

export interface CreateOrderInput {
  plate: string;
  customerName: string;
  customerPhone: string;
  vehicleType: VehicleType;
  items: OrderServiceLine[];
  couponCode?: string;
  couponDiscount: number;
  loyaltyRedeemed: boolean;
  loyaltyDiscount: number;
  paymentMethod: PaymentMethod;
  assignedOperatorId?: string;
  assignedOperatorName?: string;
  notes: string;
}

interface AppContextValue {
  db: AppDatabase;
  currentUser: UserSession | null;
  authLoading: boolean;
  role: UserRole;
  isAdmin: boolean;
  activeSection: AppSection;
  prefillPlate: string | null;
  toasts: ToastMessage[];
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  setRole: (role: UserRole) => void;
  setActiveSection: (section: AppSection) => void;
  setPrefillPlate: (plate: string | null) => void;
  openPosWithPlate: (plate: string) => void;
  dismissToast: (id: string) => void;
  notify: (title: string, description?: string, variant?: ToastMessage['variant']) => void;
  // Orders
  createOrder: (input: CreateOrderInput) => Order;
  updateOrderStatus: (orderId: string, status: OrderStatus) => void;
  assignOrderOperator: (orderId: string, operatorId: string | null) => void;
  deleteOrder: (orderId: string) => void;
  // Operators
  upsertOperator: (operator: Operator) => void;
  toggleOperatorActive: (operatorId: string) => void;
  deleteOperator: (operatorId: string) => void;
  // Loans
  createLoan: (input: { operatorId: string; amount: number; reason: string; date?: string }) => void;
  toggleLoanStatus: (loanId: string) => void;
  deleteLoan: (loanId: string) => void;
  // Settlement
  updateServiceCommission: (serviceId: string, percent: number) => void;
  finalizeSettlement: (input: Omit<OperatorSettlement, 'id' | 'createdAt'>) => OperatorSettlement;
  // Services
  upsertService: (service: ServiceItem) => void;
  deleteService: (serviceId: string) => void;
  // Coupons
  upsertCoupon: (coupon: Coupon) => void;
  toggleCouponActive: (couponId: string) => void;
  deleteCoupon: (couponId: string) => void;
  // Settings
  updateSettings: (settings: AppSettings) => void;
  // Demo data management
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadDatabase(): AppDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildSeedDatabase();
    const parsed = JSON.parse(raw) as AppDatabase;
    if (!parsed || !Array.isArray(parsed.services) || !Array.isArray(parsed.orders)) {
      return buildSeedDatabase();
    }
    return {
      ...parsed,
      services: parsed.services.map((s) => ({
        ...s,
        availableFor: s.availableFor ?? {
          auto: true,
          suv: true,
          moto: s.id !== 'svc-tapiceria' && s.id !== 'svc-combo-vip',
        },
        commissionPercent: typeof s.commissionPercent === 'number' ? s.commissionPercent : 40,
      })),
      operators: Array.isArray(parsed.operators) ? parsed.operators : SEED_OPERATORS,
      loans: Array.isArray(parsed.loans)
        ? parsed.loans.map((loan) => ({
            ...loan,
            paidAmount:
              typeof loan.paidAmount === 'number'
                ? loan.paidAmount
                : loan.status === 'descontado'
                ? loan.amount
                : 0,
            payments: Array.isArray(loan.payments) ? loan.payments : [],
          }))
        : buildSeedLoans(),
      settlements: Array.isArray(parsed.settlements) ? parsed.settlements : [],
    };
  } catch {
    return buildSeedDatabase();
  }
}

function loadRole(): UserRole {
  try {
    const raw = window.localStorage.getItem(ROLE_STORAGE_KEY);
    return raw === 'operador' || raw === 'administrador' ? raw : 'administrador';
  } catch {
    return 'administrador';
  }
}

function loadDemoSession(): UserSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserSession;
    if (!parsed?.email || (parsed.role !== 'operador' && parsed.role !== 'administrador')) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [currentUser, setCurrentUser] = useState<UserSession | null>(() =>
    isSupabaseConfigured ? null : loadDemoSession()
  );
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [role, setRoleState] = useState<UserRole>(() => {
    const savedSession = isSupabaseConfigured ? null : loadDemoSession();
    return savedSession?.role ?? loadRole();
  });
  const [activeSection, setActiveSection] = useState<AppSection>('pos');
  const [prefillPlate, setPrefillPlate] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Ignore storage quota errors
    }
  }, [db]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ROLE_STORAGE_KEY, role);
    } catch {
      // Ignore
    }
  }, [role]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      if (currentUser) {
        window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(currentUser));
      } else {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
  }, [currentUser]);

  // Sincronización automática con Supabase Auth cuando las env vars están configuradas
  useEffect(() => {
    const client = supabase;
    if (!client) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    const loadSupabaseProfile = async (userId: string, email: string) => {
      try {
        const { data } = await client
          .from('profiles')
          .select('full_name, role')
          .eq('id', userId)
          .maybeSingle();
        if (!mounted) return;
        const resolvedRole: UserRole =
          data?.role === 'administrador' ? 'administrador' : 'operador';
        const sessionObj: UserSession = {
          email,
          name: data?.full_name || email.split('@')[0] || 'Usuario',
          role: resolvedRole,
          authMode: 'supabase',
        };
        setCurrentUser(sessionObj);
        setRoleState(resolvedRole);
      } finally {
        if (mounted) setAuthLoading(false);
      }
    };

    client.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      if (session?.user) {
        void loadSupabaseProfile(session.user.id, session.user.email ?? '');
      } else {
        setAuthLoading(false);
      }
    });

    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        void loadSupabaseProfile(session.user.id, session.user.email ?? '');
      } else {
        setCurrentUser(null);
        setAuthLoading(false);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (title: string, description?: string, variant: ToastMessage['variant'] = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const login = useCallback(
    async (rawEmail: string, rawPassword: string): Promise<{ ok: boolean; error?: string }> => {
      const email = rawEmail.trim().toLowerCase();
      const password = rawPassword.trim();

      if (!email || !password) {
        return { ok: false, error: 'Ingresa tu correo y contraseña.' };
      }

      // 1) Autenticación real con Supabase Auth si está configurado
      if (supabase) {
        try {
          const { data, error } = await supabase.auth.signInWithPassword({ email, password });
          if (error || !data.user) {
            return {
              ok: false,
              error:
                error?.message === 'Invalid login credentials'
                  ? 'Credenciales inválidas. Verifica tu correo y contraseña.'
                  : error?.message ?? 'No se pudo iniciar sesión.',
            };
          }
          const { data: profile } = await supabase
            .from('profiles')
            .select('full_name, role')
            .eq('id', data.user.id)
            .maybeSingle();

          const resolvedRole: UserRole =
            profile?.role === 'administrador' ? 'administrador' : 'operador';

          setCurrentUser({
            email: data.user.email ?? email,
            name: profile?.full_name || email.split('@')[0] || 'Usuario',
            role: resolvedRole,
            authMode: 'supabase',
          });
          setRoleState(resolvedRole);
          setActiveSection('pos');
          notify(
            `¡Bienvenido, ${profile?.full_name || 'Usuario'}!`,
            `Sesión iniciada como ${resolvedRole === 'administrador' ? 'Administrador' : 'Operador'}.`,
            'success'
          );
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Error de conexión con Supabase Auth.',
          };
        }
      }

      // 2) Modo Demo Local (cuando aún no se han configurado env vars de Supabase)
      const matched = DEMO_ACCOUNTS.find(
        (acc) => acc.email.toLowerCase() === email && acc.password === password
      );
      if (!matched) {
        return {
          ok: false,
          error: 'Correo o contraseña incorrectos. Usa las credenciales de prueba indicadas abajo.',
        };
      }

      const sessionObj: UserSession = {
        email: matched.email,
        name: matched.name,
        role: matched.role,
        authMode: 'demo',
      };
      setCurrentUser(sessionObj);
      setRoleState(matched.role);
      setActiveSection('pos');
      notify(
        `¡Bienvenido, ${matched.name}!`,
        `Ingresaste en modo ${matched.role === 'administrador' ? 'Administrador' : 'Operador'}.`,
        'success'
      );
      return { ok: true };
    },
    [notify]
  );

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setCurrentUser(null);
    setActiveSection('pos');
    notify('Sesión cerrada', 'Ingresa nuevamente para continuar.', 'info');
  }, [notify]);

  const setRole = useCallback(
    (nextRole: UserRole) => {
      setRoleState(nextRole);
      if (nextRole === 'operador') {
        setActiveSection((prev) =>
          prev === 'metricas' || prev === 'config' || prev === 'liquidacion' ? 'pos' : prev
        );
      }
      notify(
        nextRole === 'administrador' ? 'Modo Administrador activado' : 'Modo Operador activado',
        nextRole === 'administrador'
          ? 'Tienes acceso total a métricas, precios y configuración.'
          : 'Solo registro de órdenes, cambio de estados y aplicación de promos.',
        'info'
      );
    },
    [notify]
  );

  const openPosWithPlate = useCallback((plate: string) => {
    setPrefillPlate(normalizePlate(plate));
    setActiveSection('pos');
  }, []);

  const createOrder = useCallback(
    (input: CreateOrderInput): Order => {
      const plate = normalizePlate(input.plate);
      const nowIso = new Date().toISOString();
      const subtotal = input.items.reduce((sum, item) => sum + item.price, 0);
      const total = Math.max(0, subtotal - input.loyaltyDiscount - input.couponDiscount);

      const newOrder: Order = {
        id: generateOrderId(db.orders.length),
        plate,
        customerName: input.customerName.trim(),
        customerPhone: input.customerPhone.trim(),
        vehicleType: input.vehicleType,
        items: input.items,
        subtotal,
        couponCode: input.couponCode,
        couponDiscount: input.couponDiscount,
        loyaltyRedeemed: input.loyaltyRedeemed,
        loyaltyDiscount: input.loyaltyDiscount,
        total,
        paymentMethod: input.paymentMethod,
        status: 'en_espera',
        assignedOperatorId: input.assignedOperatorId,
        assignedOperatorName: input.assignedOperatorName,
        notes: input.notes.trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setDb((prev) => {
        const existingCustomer = prev.customers.find((c) => c.plate === plate);
        const updatedCustomer: CustomerProfile = existingCustomer
          ? {
              ...existingCustomer,
              name: newOrder.customerName || existingCustomer.name,
              phone: newOrder.customerPhone || existingCustomer.phone,
              vehicleType: newOrder.vehicleType,
              paidVisits: existingCustomer.paidVisits + (input.loyaltyRedeemed ? 0 : 1),
              redeemedRewards: existingCustomer.redeemedRewards + (input.loyaltyRedeemed ? 1 : 0),
              totalSpent: existingCustomer.totalSpent + total,
              lastVisitAt: nowIso,
            }
          : {
              plate,
              name: newOrder.customerName,
              phone: newOrder.customerPhone,
              vehicleType: newOrder.vehicleType,
              paidVisits: input.loyaltyRedeemed ? 0 : 1,
              redeemedRewards: input.loyaltyRedeemed ? 1 : 0,
              totalSpent: total,
              lastVisitAt: nowIso,
              createdAt: nowIso,
            };

        const customers = existingCustomer
          ? prev.customers.map((c) => (c.plate === plate ? updatedCustomer : c))
          : [updatedCustomer, ...prev.customers];

        const coupons = input.couponCode
          ? prev.coupons.map((c) =>
              c.code.toUpperCase() === input.couponCode?.toUpperCase()
                ? { ...c, usedCount: c.usedCount + 1 }
                : c
            )
          : prev.coupons;

        return {
          ...prev,
          orders: [newOrder, ...prev.orders],
          customers,
          coupons,
        };
      });

      notify(
        `Orden ${newOrder.id} registrada`,
        `${plate} · ${input.loyaltyRedeemed ? 'Premio de fidelidad aplicado' : 'Añadida al tablero en espera'}`,
        'success'
      );

      return newOrder;
    },
    [db.orders.length, notify]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      const nowIso = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status,
                updatedAt: nowIso,
                deliveredAt: status === 'entregado' ? nowIso : o.deliveredAt,
              }
            : o
        ),
      }));

      if (status === 'listo') {
        notify('Vehículo marcado como LISTO', 'Ya puedes enviar el aviso por WhatsApp.', 'success');
      } else if (status === 'entregado') {
        notify('Orden entregada', 'Registro completado exitosamente.', 'info');
      }
    },
    [notify]
  );

  const assignOrderOperator = useCallback(
    (orderId: string, operatorId: string | null) => {
      const nowIso = new Date().toISOString();
      setDb((prev) => {
        const operator = operatorId ? prev.operators.find((op) => op.id === operatorId) : undefined;
        return {
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  assignedOperatorId: operator?.id,
                  assignedOperatorName: operator?.name,
                  updatedAt: nowIso,
                }
              : o
          ),
        };
      });
      if (operatorId) {
        const opName = db.operators.find((op) => op.id === operatorId)?.name ?? 'operador';
        notify('Operador asignado', `Servicio asignado a ${opName}.`, 'info');
      } else {
        notify('Asignación removida', 'La orden quedó sin operador asignado.', 'info');
      }
    },
    [db.operators, notify]
  );

  const deleteOrder = useCallback(
    (orderId: string) => {
      setDb((prev) => ({
        ...prev,
        orders: prev.orders.filter((o) => o.id !== orderId),
      }));
      notify('Orden eliminada', `Se quitó el registro ${orderId}.`, 'warning');
    },
    [notify]
  );

  const upsertOperator = useCallback(
    (operator: Operator) => {
      setDb((prev) => {
        const exists = prev.operators.some((op) => op.id === operator.id);
        return {
          ...prev,
          operators: exists
            ? prev.operators.map((op) => (op.id === operator.id ? operator : op))
            : [...prev.operators, operator],
          orders: prev.orders.map((o) =>
            o.assignedOperatorId === operator.id
              ? { ...o, assignedOperatorName: operator.name }
              : o
          ),
        };
      });
      notify('Operador guardado', operator.name, 'success');
    },
    [notify]
  );

  const toggleOperatorActive = useCallback((operatorId: string) => {
    setDb((prev) => ({
      ...prev,
      operators: prev.operators.map((op) =>
        op.id === operatorId ? { ...op, active: !op.active } : op
      ),
    }));
  }, []);

  const deleteOperator = useCallback(
    (operatorId: string) => {
      setDb((prev) => ({
        ...prev,
        operators: prev.operators.filter((op) => op.id !== operatorId),
        orders: prev.orders.map((o) =>
          o.assignedOperatorId === operatorId
            ? { ...o, assignedOperatorId: undefined, assignedOperatorName: undefined }
            : o
        ),
      }));
      notify('Operador eliminado', undefined, 'warning');
    },
    [notify]
  );

  const createLoan = useCallback(
    (input: { operatorId: string; amount: number; reason: string; date?: string }) => {
      const operator = db.operators.find((op) => op.id === input.operatorId);
      if (!operator) return;
      const newLoan: OperatorLoan = {
        id: `pre-${Date.now()}`,
        operatorId: operator.id,
        operatorName: operator.name,
        amount: Math.max(0, Math.round(input.amount)),
        paidAmount: 0,
        payments: [],
        reason: input.reason.trim() || 'Préstamo / adelanto',
        date: input.date ? new Date(input.date).toISOString() : new Date().toISOString(),
        status: 'pendiente',
        createdByRole: role,
      };
      setDb((prev) => ({
        ...prev,
        loans: [newLoan, ...prev.loans],
      }));
      notify('Préstamo registrado', `${operator.name} · ${newLoan.reason}`, 'success');
    },
    [db.operators, role, notify]
  );

  const toggleLoanStatus = useCallback((loanId: string) => {
    setDb((prev) => ({
      ...prev,
      loans: prev.loans.map((loan) => {
        if (loan.id !== loanId) return loan;
        const markingSettled = loan.status === 'pendiente';
        return {
          ...loan,
          status: markingSettled ? 'descontado' : 'pendiente',
          paidAmount: markingSettled ? loan.amount : 0,
          settledAt: markingSettled ? new Date().toISOString() : undefined,
        };
      }),
    }));
  }, []);

  const deleteLoan = useCallback(
    (loanId: string) => {
      setDb((prev) => ({
        ...prev,
        loans: prev.loans.filter((loan) => loan.id !== loanId),
      }));
      notify('Préstamo eliminado', undefined, 'warning');
    },
    [notify]
  );

  const updateServiceCommission = useCallback((serviceId: string, percent: number) => {
    const safePct = Math.max(0, Math.min(100, Number(percent) || 0));
    setDb((prev) => ({
      ...prev,
      services: prev.services.map((s) =>
        s.id === serviceId ? { ...s, commissionPercent: safePct } : s
      ),
    }));
  }, []);

  const finalizeSettlement = useCallback(
    (input: Omit<OperatorSettlement, 'id' | 'createdAt'>): OperatorSettlement => {
      const nowIso = new Date().toISOString();
      const settlement: OperatorSettlement = {
        ...input,
        id: `LIQ-${String(101 + db.settlements.length).padStart(3, '0')}`,
        createdAt: nowIso,
      };

      const deductionMap = new Map<string, number>();
      if (Array.isArray(input.loanDeductions) && input.loanDeductions.length > 0) {
        input.loanDeductions.forEach((d) => {
          if (d.amount > 0) deductionMap.set(d.loanId, d.amount);
        });
      }

      let partialCount = 0;
      let fullyPaidCount = 0;

      setDb((prev) => ({
        ...prev,
        settlements: [settlement, ...prev.settlements],
        loans: prev.loans.map((loan) => {
          const deductedNow = deductionMap.get(loan.id);
          if (deductedNow !== undefined && deductedNow > 0) {
            const currentPaid = loan.paidAmount ?? 0;
            const applied = Math.min(Math.max(0, loan.amount - currentPaid), Math.round(deductedNow));
            const nextPaid = Math.min(loan.amount, currentPaid + applied);
            const isFullyPaid = nextPaid >= loan.amount;
            if (isFullyPaid) fullyPaidCount += 1;
            else partialCount += 1;
            return {
              ...loan,
              paidAmount: nextPaid,
              status: isFullyPaid ? 'descontado' : 'pendiente',
              settledAt: isFullyPaid ? nowIso : loan.settledAt,
              settlementId: settlement.id,
              payments: [
                ...(loan.payments ?? []),
                { amount: applied, date: nowIso, settlementId: settlement.id },
              ],
            };
          }
          // Fallback si no se pasaron montos individuales
          if (deductionMap.size === 0 && input.loanIds.includes(loan.id)) {
            fullyPaidCount += 1;
            return {
              ...loan,
              paidAmount: loan.amount,
              status: 'descontado',
              settledAt: nowIso,
              settlementId: settlement.id,
            };
          }
          return loan;
        }),
      }));

      const detailParts: string[] = [];
      if (fullyPaidCount > 0) detailParts.push(`${fullyPaidCount} saldado(s)`);
      if (partialCount > 0) detailParts.push(`${partialCount} abono(s) parcial(es) con saldo pendiente`);
      notify(
        `Liquidación ${settlement.id} registrada`,
        `${settlement.operatorName}${detailParts.length ? ` · ${detailParts.join(', ')}` : ''}.`,
        'success'
      );
      return settlement;
    },
    [db.settlements.length, notify]
  );

  const upsertService = useCallback(
    (service: ServiceItem) => {
      setDb((prev) => {
        const exists = prev.services.some((s) => s.id === service.id);
        return {
          ...prev,
          services: exists
            ? prev.services.map((s) => (s.id === service.id ? service : s))
            : [...prev.services, service],
        };
      });
      notify('Servicio guardado', service.name, 'success');
    },
    [notify]
  );

  const deleteService = useCallback(
    (serviceId: string) => {
      setDb((prev) => ({
        ...prev,
        services: prev.services.filter((s) => s.id !== serviceId),
      }));
      notify('Servicio eliminado', undefined, 'warning');
    },
    [notify]
  );

  const upsertCoupon = useCallback(
    (coupon: Coupon) => {
      setDb((prev) => {
        const exists = prev.coupons.some((c) => c.id === coupon.id);
        return {
          ...prev,
          coupons: exists
            ? prev.coupons.map((c) => (c.id === coupon.id ? coupon : c))
            : [coupon, ...prev.coupons],
        };
      });
      notify('Cupón guardado', `Código: ${coupon.code}`, 'success');
    },
    [notify]
  );

  const toggleCouponActive = useCallback((couponId: string) => {
    setDb((prev) => ({
      ...prev,
      coupons: prev.coupons.map((c) => (c.id === couponId ? { ...c, active: !c.active } : c)),
    }));
  }, []);

  const deleteCoupon = useCallback(
    (couponId: string) => {
      setDb((prev) => ({
        ...prev,
        coupons: prev.coupons.filter((c) => c.id !== couponId),
      }));
      notify('Cupón eliminado', undefined, 'warning');
    },
    [notify]
  );

  const updateSettings = useCallback(
    (settings: AppSettings) => {
      setDb((prev) => ({ ...prev, settings }));
      notify('Configuración actualizada', 'Los cambios ya están activos.', 'success');
    },
    [notify]
  );

  const resetDemoData = useCallback(() => {
    const fresh = buildSeedDatabase();
    setDb(fresh);
    notify('Datos de prueba restaurados', 'Se recargaron órdenes, clientes y cupones de ejemplo.', 'info');
  }, [notify]);

  const value = useMemo<AppContextValue>(
    () => ({
      db,
      currentUser,
      authLoading,
      role,
      isAdmin: role === 'administrador',
      activeSection,
      prefillPlate,
      toasts,
      login,
      logout,
      setRole,
      setActiveSection,
      setPrefillPlate,
      openPosWithPlate,
      dismissToast,
      notify,
      createOrder,
      updateOrderStatus,
      assignOrderOperator,
      deleteOrder,
      upsertOperator,
      toggleOperatorActive,
      deleteOperator,
      createLoan,
      toggleLoanStatus,
      deleteLoan,
      updateServiceCommission,
      finalizeSettlement,
      upsertService,
      deleteService,
      upsertCoupon,
      toggleCouponActive,
      deleteCoupon,
      updateSettings,
      resetDemoData,
    }),
    [
      db,
      currentUser,
      authLoading,
      role,
      activeSection,
      prefillPlate,
      toasts,
      login,
      logout,
      setRole,
      openPosWithPlate,
      dismissToast,
      notify,
      createOrder,
      updateOrderStatus,
      assignOrderOperator,
      deleteOrder,
      upsertOperator,
      toggleOperatorActive,
      deleteOperator,
      createLoan,
      toggleLoanStatus,
      deleteLoan,
      updateServiceCommission,
      finalizeSettlement,
      upsertService,
      deleteService,
      upsertCoupon,
      toggleCouponActive,
      deleteCoupon,
      updateSettings,
      resetDemoData,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp debe usarse dentro de AppProvider');
  return ctx;
}
