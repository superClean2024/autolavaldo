import React from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { LoginView } from './components/auth/LoginView';
import { DailyClosingView } from './components/closing/DailyClosingView';
import { DashboardView } from './components/dashboard/DashboardView';
import { AppShell } from './components/layout/AppShell';
import { LoansView } from './components/loans/LoansView';
import { LoyaltyView } from './components/loyalty/LoyaltyView';
import { PosView } from './components/pos/PosView';
import { SettingsView } from './components/settings/SettingsView';
import { SettlementView } from './components/settlement/SettlementView';
import { ToastContainer } from './components/ui/ToastContainer';
import { AppProvider, useApp } from './context/AppContext';
import { TRANSITION_FAST } from './lib/motion';

const AppContent: React.FC = () => {
  const { currentUser, authLoading, dbLoading, isAdmin, activeSection } = useApp();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex flex-col items-center justify-center gap-3 p-6">
        <img
          src="/logo-super-clean.jpg"
          alt="Super Clean Autolavado"
          className="w-16 h-16 rounded-2xl object-cover bg-[#0c1033] shadow-md animate-pulse"
        />
        <p className="text-xs font-semibold text-slate-500">Verificando sesión...</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginView />
        <ToastContainer />
      </>
    );
  }

  if (dbLoading) {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex flex-col items-center justify-center gap-3 p-6">
        <img
          src="/logo-super-clean.jpg"
          alt="Super Clean Autolavado"
          className="w-16 h-16 rounded-2xl object-cover bg-[#0c1033] shadow-md animate-pulse"
        />
        <p className="text-sm font-bold text-slate-700">Sincronizando datos con Supabase...</p>
        <p className="text-xs text-slate-400">Órdenes, clientes, operadores, préstamos y liquidaciones</p>
      </div>
    );
  }

  return (
    <AppShell>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeSection}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={TRANSITION_FAST}
        >
          {activeSection === 'pos' && <PosView />}
          {activeSection === 'fidelidad' && <LoyaltyView />}
          {activeSection === 'prestamos' && <LoansView />}
          {activeSection === 'cierre' && <DailyClosingView />}
          {activeSection === 'liquidacion' && (isAdmin ? <SettlementView /> : <PosView />)}
          {activeSection === 'metricas' && (isAdmin ? <DashboardView /> : <PosView />)}
          {activeSection === 'config' && (isAdmin ? <SettingsView /> : <PosView />)}
        </motion.div>
      </AnimatePresence>
      <ToastContainer />
    </AppShell>
  );
};

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <AppContent />
      </AppProvider>
    </MotionConfig>
  );
}

export default App;
