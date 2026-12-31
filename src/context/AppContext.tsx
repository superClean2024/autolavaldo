import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { buildSeedDatabase, buildSeedLoans, DEFAULT_SETTINGS, SEED_OPERATORS } from '../data/seed';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  dbAssignOrderOperator,
  dbDeleteCoupon,
  dbDeleteLoan,
  dbDeleteOperator,
  dbDeleteOrder,
  dbDeleteService,
  dbIncrementCouponUse,
  dbInsertLoan,
  dbInsertOrder,
  dbInsertSettlement,
  dbSeedDatabase,
  dbToggleCouponActive,
  dbToggleOperatorActive,
  dbUpdateLoan,
  dbUpdateOrderPaymentMethod,
  dbUpdateOrderStatus,
  dbUpdateServiceCommission,
  dbUpsertCoupon,
  dbUpsertCustomer,
  dbUpsertOperator,
  dbUpsertService,
  dbUpsertSettings,
  fetchAllFromSupabase,
  subscribeToSupabaseChanges,
} from '../lib/supabaseDb';
import { normalizePlate } from '../lib/utils';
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

export type SyncStatus = 'local' | 'loading' | 'synced' | 'syncing' | 'error';

export const DEMO_ACCOUNTS = [
  {
    email: 'admin@superclean.com',
    password: 'admin123',
    name: 'Administrador Principal',
    role: 'administrador' as UserRole,
  },
  {
    email: 'operador@superclean.com',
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
  paymentMethod?: PaymentMethod;
  assignedOperatorId?: string;
  assignedOperatorName?: string;
  notes: string;
}

interface AppContextValue {
  db: AppDatabase;
  currentUser: UserSession | null;
  authLoading: boolean;
  dbLoading: boolean;
  syncStatus: SyncStatus;
  realtimeConnected: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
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
  syncNow: () => Promise<void>;
  seedSupabase: (includeDemoActivity: boolean) => Promise<void>;
  // Orders
  createOrder: (input: CreateOrderInput) => Order;
  updateOrderStatus: (orderId: string, status: OrderStatus, paymentMethod?: PaymentMethod) => void;
  updateOrderPaymentMethod: (orderId: string, paymentMethod: PaymentMethod) => void;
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

function emptyDatabase(): AppDatabase {
  return {
    services: [],
    operators: [],
    loans: [],
    settlements: [],
    orders: [],
    customers: [],
    coupons: [],
    settings: DEFAULT_SETTINGS,
  };
}

function loadLocalDatabase(): AppDatabase {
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

function nextOrderId(orders: Order[]): string {
  let maxNum = 1000;
  for (const o of orders) {
    const match = /^ORD-(\d+)/.exec(o.id);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `ORD-${String(maxNum + 1).padStart(4, '0')}`;
}

function nextSettlementId(settlements: OperatorSettlement[]): string {
  let maxNum = 100;
  for (const s of settlements) {
    const match = /^LIQ-(\d+)/.exec(s.id);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `LIQ-${String(maxNum + 1).padStart(3, '0')}`;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<AppDatabase>(() =>
    isSupabaseConfigured ? emptyDatabase() : loadLocalDatabase()
  );
  const dbRef = useRef<AppDatabase>(db);
  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  const [currentUser, setCurrentUser] = useState<UserSession | null>(() =>
    isSupabaseConfigured ? null : loadDemoSession()
  );
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [dbLoading, setDbLoading] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    isSupabaseConfigured ? 'loading' : 'local'
  );
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [role, setRoleState] = useState<UserRole>(() => {
    const savedSession = isSupabaseConfigured ? null : loadDemoSession();
    return savedSession?.role ?? loadRole();
  });
  const [activeSection, setActiveSection] = useState<AppSection>('pos');
  const [prefillPlate, setPrefillPlate] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const commissionTimersRef = useRef<Record<string, number>>({});
  const serviceTimersRef = useRef<Record<string, number>>({});
  const realtimeTimerRef = useRef<number | null>(null);

  // LocalStorage persistence ONLY in Demo Mode
  useEffect(() => {
    if (isSupabaseConfigured) return;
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

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (title: string, description?: string, variant: ToastMessage['variant'] = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // Core Supabase full fetch
  const refreshFromSupabase = useCallback(
    async (options?: { silent?: boolean }) => {
      const client = supabase;
      if (!client) return;
      if (!options?.silent) setSyncStatus('syncing');
      try {
        const remote = await fetchAllFromSupabase(client);
        setDb(remote);
        setSyncStatus('synced');
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Error al sincronizar con Supabase.';
        setSyncStatus('error');
        setSyncError(message);
        if (!options?.silent) {
          notify('Error de sincronización', message, 'error');
        }
      }
    },
    [notify]
  );

  const syncNow = useCallback(async () => {
    await refreshFromSupabase({ silent: false });
  }, [refreshFromSupabase]);

  // Helper to run a Supabase mutation with status tracking and rollback on error
  const runSupabaseWrite = useCallback(
    async (label: string, action: () => Promise<void>) => {
      if (!supabase) return;
      setSyncStatus('syncing');
      try {
        await action();
        setSyncStatus('synced');
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        const message = err instanceof Error ? err.message : 'No se pudo guardar en Supabase.';
        setSyncStatus('error');
        setSyncError(message);
        notify(`Error al guardar ${label}`, message, 'error');
        // Resync from DB so local state stays accurate
        void refreshFromSupabase({ silent: true });
      }
    },
    [notify, refreshFromSupabase]
  );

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
        setDb(emptyDatabase());
        setRealtimeConnected(false);
        setAuthLoading(false);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Hydrate all tables + subscribe to Realtime when authenticated in Supabase mode
  useEffect(() => {
    const client = supabase;
    if (!client || !currentUser || currentUser.authMode !== 'supabase') return;

    let cancelled = false;
    setDbLoading(true);
    setSyncStatus('loading');

    fetchAllFromSupabase(client)
      .then((remote) => {
        if (cancelled) return;
        setDb(remote);
        setSyncStatus('synced');
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
      })
      .catch((err) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Error al cargar datos de Supabase.';
        setSyncStatus('error');
        setSyncError(message);
        notify('Error al cargar Supabase', message, 'error');
      })
      .finally(() => {
        if (!cancelled) setDbLoading(false);
      });

    const channel = subscribeToSupabaseChanges(
      client,
      () => {
        if (realtimeTimerRef.current) {
          window.clearTimeout(realtimeTimerRef.current);
        }
        realtimeTimerRef.current = window.setTimeout(() => {
          void refreshFromSupabase({ silent: true });
        }, 350);
      },
      (status) => {
        if (cancelled) return;
        setRealtimeConnected(status === 'SUBSCRIBED');
      }
    );

    return () => {
      cancelled = true;
      if (realtimeTimerRef.current) {
        window.clearTimeout(realtimeTimerRef.current);
      }
      void client.removeChannel(channel);
    };
  }, [currentUser, notify, refreshFromSupabase]);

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

      // 2) Modo Demo Local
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

  const seedSupabase = useCallback(
    async (includeDemoActivity: boolean) => {
      const client = supabase;
      if (!client) return;
      setSyncStatus('syncing');
      try {
        const seed = buildSeedDatabase();
        await dbSeedDatabase(client, seed, { includeDemoActivity });
        await refreshFromSupabase({ silent: true });
        notify(
          includeDemoActivity ? 'Datos de prueba cargados en Supabase' : 'Catálogo inicial creado en Supabase',
          includeDemoActivity
            ? 'Servicios, operadores, cupones, clientes, órdenes y préstamos sincronizados.'
            : 'Servicios base, operadores y configuración guardados en la nube.',
          'success'
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'No se pudo cargar la semilla en Supabase.';
        setSyncStatus('error');
        setSyncError(message);
        notify('Error al cargar datos iniciales', message, 'error');
      }
    },
    [notify, refreshFromSupabase]
  );

  // ---------------------------------------------------------------------------
  // CRUD Actions (Optimistic local update + direct Supabase persistence)
  // ---------------------------------------------------------------------------

  const createOrder = useCallback(
    (input: CreateOrderInput): Order => {
      const currentDb = dbRef.current;
      const plate = normalizePlate(input.plate);
      const nowIso = new Date().toISOString();
      const subtotal = input.items.reduce((sum, item) => sum + item.price, 0);
      const total = Math.max(0, subtotal - input.loyaltyDiscount - input.couponDiscount);

      const newOrder: Order = {
        id: nextOrderId(currentDb.orders),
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
        paymentMethod: input.paymentMethod ?? 'efectivo',
        status: 'lavando',
        assignedOperatorId: input.assignedOperatorId,
        assignedOperatorName: input.assignedOperatorName,
        notes: input.notes.trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const existingCustomer = currentDb.customers.find((c) => c.plate === plate);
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

      setDb((prev) => {
        const hasCustomer = prev.customers.some((c) => c.plate === plate);
        const customers = hasCustomer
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

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('la orden', async () => {
          // 1. Customer must exist/update before order insert (FK orders.plate -> customers.plate)
          await dbUpsertCustomer(client, updatedCustomer);
          // 2. Insert order (retry with short suffix if ID collides across concurrent devices)
          try {
            await dbInsertOrder(client, newOrder);
          } catch (err) {
            const msg = err instanceof Error ? err.message : '';
            if (msg.toLowerCase().includes('duplicate key') || msg.includes('23505')) {
              const suffix = String(Math.floor(10 + Math.random() * 89));
              await dbInsertOrder(client, { ...newOrder, id: `${newOrder.id}-${suffix}` });
              await refreshFromSupabase({ silent: true });
            } else {
              throw err;
            }
          }
          // 3. Increment coupon usage via safe RPC
          if (input.couponCode) {
            await dbIncrementCouponUse(client, input.couponCode);
          }
        });
      }

      notify(
        `Orden ${newOrder.id} registrada`,
        `${plate} · ${input.loyaltyRedeemed ? 'Premio de fidelidad aplicado' : 'Añadida al tablero en Lavando'}`,
        'success'
      );

      return newOrder;
    },
    [notify, refreshFromSupabase, runSupabaseWrite]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus, paymentMethod?: PaymentMethod) => {
      const nowIso = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status,
                paymentMethod: paymentMethod ?? o.paymentMethod,
                updatedAt: nowIso,
                deliveredAt: status === 'entregado' ? nowIso : o.deliveredAt,
              }
            : o
        ),
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el estado', () =>
          dbUpdateOrderStatus(
            client,
            orderId,
            status,
            nowIso,
            status === 'entregado' ? nowIso : undefined,
            paymentMethod
          )
        );
      }

      if (status === 'listo') {
        notify('Vehículo marcado como LISTO', 'Selecciona el método de pago y pulsa Entregar.', 'success');
      } else if (status === 'entregado') {
        notify('Orden entregada', 'Pago y entrega registrados exitosamente.', 'info');
      }
    },
    [notify, runSupabaseWrite]
  );

  const updateOrderPaymentMethod = useCallback(
    (orderId: string, paymentMethod: PaymentMethod) => {
      const nowIso = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                paymentMethod,
                updatedAt: nowIso,
              }
            : o
        ),
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el método de pago', () =>
          dbUpdateOrderPaymentMethod(client, orderId, paymentMethod, nowIso)
        );
      }
    },
    [runSupabaseWrite]
  );

  const assignOrderOperator = useCallback(
    (orderId: string, operatorId: string | null) => {
      const nowIso = new Date().toISOString();
      const operator = operatorId
        ? dbRef.current.operators.find((op) => op.id === operatorId)
        : undefined;

      setDb((prev) => ({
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
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('la asignación', () =>
          dbAssignOrderOperator(client, orderId, operator?.id ?? null, operator?.name ?? null, nowIso)
        );
      }

      if (operator) {
        notify('Operador asignado', `Servicio asignado a ${operator.name}.`, 'info');
      } else {
        notify('Asignación removida', 'La orden quedó sin operador asignado.', 'info');
      }
    },
    [notify, runSupabaseWrite]
  );

  const deleteOrder = useCallback(
    (orderId: string) => {
      setDb((prev) => ({
        ...prev,
        orders: prev.orders.filter((o) => o.id !== orderId),
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('la eliminación', () => dbDeleteOrder(client, orderId));
      }

      notify('Orden eliminada', `Se quitó el registro ${orderId}.`, 'warning');
    },
    [notify, runSupabaseWrite]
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

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el operador', () => dbUpsertOperator(client, operator));
      }

      notify('Operador guardado', operator.name, 'success');
    },
    [notify, runSupabaseWrite]
  );

  const toggleOperatorActive = useCallback(
    (operatorId: string) => {
      const target = dbRef.current.operators.find((op) => op.id === operatorId);
      if (!target) return;
      const nextActive = !target.active;

      setDb((prev) => ({
        ...prev,
        operators: prev.operators.map((op) =>
          op.id === operatorId ? { ...op, active: nextActive } : op
        ),
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el estado del operador', () =>
          dbToggleOperatorActive(client, operatorId, nextActive)
        );
      }
    },
    [runSupabaseWrite]
  );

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

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el operador', () => dbDeleteOperator(client, operatorId));
      }

      notify('Operador eliminado', undefined, 'warning');
    },
    [notify, runSupabaseWrite]
  );

  const createLoan = useCallback(
    (input: { operatorId: string; amount: number; reason: string; date?: string }) => {
      const operator = dbRef.current.operators.find((op) => op.id === input.operatorId);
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

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el préstamo', () => dbInsertLoan(client, newLoan));
      }

      notify('Préstamo registrado', `${operator.name} · ${newLoan.reason}`, 'success');
    },
    [role, notify, runSupabaseWrite]
  );

  const toggleLoanStatus = useCallback(
    (loanId: string) => {
      const target = dbRef.current.loans.find((l) => l.id === loanId);
      if (!target) return;
      const markingSettled = target.status === 'pendiente';
      const updatedLoan: OperatorLoan = {
        ...target,
        status: markingSettled ? 'descontado' : 'pendiente',
        paidAmount: markingSettled ? target.amount : 0,
        settledAt: markingSettled ? new Date().toISOString() : undefined,
      };

      setDb((prev) => ({
        ...prev,
        loans: prev.loans.map((loan) => (loan.id === loanId ? updatedLoan : loan)),
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el préstamo', () => dbUpdateLoan(client, updatedLoan));
      }
    },
    [runSupabaseWrite]
  );

  const deleteLoan = useCallback(
    (loanId: string) => {
      setDb((prev) => ({
        ...prev,
        loans: prev.loans.filter((loan) => loan.id !== loanId),
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el préstamo', () => dbDeleteLoan(client, loanId));
      }

      notify('Préstamo eliminado', undefined, 'warning');
    },
    [notify, runSupabaseWrite]
  );

  const updateServiceCommission = useCallback(
    (serviceId: string, percent: number) => {
      const safePct = Math.max(0, Math.min(100, Number(percent) || 0));
      setDb((prev) => ({
        ...prev,
        services: prev.services.map((s) =>
          s.id === serviceId ? { ...s, commissionPercent: safePct } : s
        ),
      }));

      if (supabase) {
        const client = supabase;
        if (commissionTimersRef.current[serviceId]) {
          window.clearTimeout(commissionTimersRef.current[serviceId]);
        }
        commissionTimersRef.current[serviceId] = window.setTimeout(() => {
          void runSupabaseWrite('el porcentaje', () =>
            dbUpdateServiceCommission(client, serviceId, safePct)
          );
        }, 450);
      }
    },
    [runSupabaseWrite]
  );

  const finalizeSettlement = useCallback(
    (input: Omit<OperatorSettlement, 'id' | 'createdAt'>): OperatorSettlement => {
      const currentDb = dbRef.current;
      const nowIso = new Date().toISOString();
      const settlement: OperatorSettlement = {
        ...input,
        id: nextSettlementId(currentDb.settlements),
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
      const loansToPersist: OperatorLoan[] = [];

      const updatedLoans = currentDb.loans.map((loan) => {
        const deductedNow = deductionMap.get(loan.id);
        if (deductedNow !== undefined && deductedNow > 0) {
          const currentPaid = loan.paidAmount ?? 0;
          const applied = Math.min(Math.max(0, loan.amount - currentPaid), Math.round(deductedNow));
          const nextPaid = Math.min(loan.amount, currentPaid + applied);
          const isFullyPaid = nextPaid >= loan.amount;
          if (isFullyPaid) fullyPaidCount += 1;
          else partialCount += 1;
          const updated: OperatorLoan = {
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
          loansToPersist.push(updated);
          return updated;
        }
        if (deductionMap.size === 0 && input.loanIds.includes(loan.id)) {
          fullyPaidCount += 1;
          const updated: OperatorLoan = {
            ...loan,
            paidAmount: loan.amount,
            status: 'descontado',
            settledAt: nowIso,
            settlementId: settlement.id,
          };
          loansToPersist.push(updated);
          return updated;
        }
        return loan;
      });

      setDb((prev) => ({
        ...prev,
        settlements: [settlement, ...prev.settlements],
        loans: updatedLoans,
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('la liquidación', async () => {
          try {
            await dbInsertSettlement(client, settlement);
          } catch (err) {
            const msg = err instanceof Error ? err.message : '';
            if (msg.toLowerCase().includes('duplicate key') || msg.includes('23505')) {
              const suffix = String(Math.floor(10 + Math.random() * 89));
              await dbInsertSettlement(client, { ...settlement, id: `${settlement.id}-${suffix}` });
            } else {
              throw err;
            }
          }
          await Promise.all(loansToPersist.map((loan) => dbUpdateLoan(client, loan)));
        });
      }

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
    [notify, runSupabaseWrite]
  );

  const upsertService = useCallback(
    (service: ServiceItem) => {
      const existed = dbRef.current.services.some((s) => s.id === service.id);
      setDb((prev) => {
        const exists = prev.services.some((s) => s.id === service.id);
        return {
          ...prev,
          services: exists
            ? prev.services.map((s) => (s.id === service.id ? service : s))
            : [...prev.services, service],
        };
      });

      if (supabase) {
        const client = supabase;
        if (serviceTimersRef.current[service.id]) {
          window.clearTimeout(serviceTimersRef.current[service.id]);
        }
        // Debounce updates while editing prices quickly; insert immediately for new services
        if (existed) {
          serviceTimersRef.current[service.id] = window.setTimeout(() => {
            void runSupabaseWrite('el servicio', () => dbUpsertService(client, service));
          }, 400);
        } else {
          void runSupabaseWrite('el servicio', () => dbUpsertService(client, service));
        }
      }

      if (!existed) {
        notify('Servicio guardado', service.name, 'success');
      }
    },
    [notify, runSupabaseWrite]
  );

  const deleteService = useCallback(
    (serviceId: string) => {
      setDb((prev) => ({
        ...prev,
        services: prev.services.filter((s) => s.id !== serviceId),
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el servicio', () => dbDeleteService(client, serviceId));
      }

      notify('Servicio eliminado', undefined, 'warning');
    },
    [notify, runSupabaseWrite]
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

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el cupón', () => dbUpsertCoupon(client, coupon));
      }

      notify('Cupón guardado', `Código: ${coupon.code}`, 'success');
    },
    [notify, runSupabaseWrite]
  );

  const toggleCouponActive = useCallback(
    (couponId: string) => {
      const target = dbRef.current.coupons.find((c) => c.id === couponId);
      if (!target) return;
      const nextActive = !target.active;

      setDb((prev) => ({
        ...prev,
        coupons: prev.coupons.map((c) =>
          c.id === couponId ? { ...c, active: nextActive } : c
        ),
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el cupón', () =>
          dbToggleCouponActive(client, couponId, nextActive)
        );
      }
    },
    [runSupabaseWrite]
  );

  const deleteCoupon = useCallback(
    (couponId: string) => {
      setDb((prev) => ({
        ...prev,
        coupons: prev.coupons.filter((c) => c.id !== couponId),
      }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('el cupón', () => dbDeleteCoupon(client, couponId));
      }

      notify('Cupón eliminado', undefined, 'warning');
    },
    [notify, runSupabaseWrite]
  );

  const updateSettings = useCallback(
    (settings: AppSettings) => {
      setDb((prev) => ({ ...prev, settings }));

      if (supabase) {
        const client = supabase;
        void runSupabaseWrite('la configuración', () => dbUpsertSettings(client, settings));
      }

      notify('Configuración actualizada', 'Los cambios ya están activos.', 'success');
    },
    [notify, runSupabaseWrite]
  );

  const resetDemoData = useCallback(() => {
    if (supabase) {
      void seedSupabase(true);
      return;
    }
    const fresh = buildSeedDatabase();
    setDb(fresh);
    notify('Datos de prueba restaurados', 'Se recargaron órdenes, clientes y cupones de ejemplo.', 'info');
  }, [notify, seedSupabase]);

  const value = useMemo<AppContextValue>(
    () => ({
      db,
      currentUser,
      authLoading,
      dbLoading,
      syncStatus,
      realtimeConnected,
      lastSyncedAt,
      syncError,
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
      syncNow,
      seedSupabase,
      createOrder,
      updateOrderStatus,
      updateOrderPaymentMethod,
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
      dbLoading,
      syncStatus,
      realtimeConnected,
      lastSyncedAt,
      syncError,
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
      syncNow,
      seedSupabase,
      createOrder,
      updateOrderStatus,
      updateOrderPaymentMethod,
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
