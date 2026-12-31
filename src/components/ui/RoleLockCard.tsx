import React from 'react';
import { Lock, LogOut, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface RoleLockCardProps {
  title: string;
  description: string;
}

export const RoleLockCard: React.FC<RoleLockCardProps> = ({ title, description }) => {
  const { currentUser, setRole, logout } = useApp();
  const isRealAdmin = currentUser?.role === 'administrador';

  return (
    <div className="max-w-md mx-auto my-8 bg-white rounded-2xl border border-slate-200 shadow-card p-6 sm:p-8 text-center animate-fade-in">
      <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-4">
        <Lock className="w-7 h-7" />
      </div>
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">{description}</p>
      <div className="mt-6 flex flex-col gap-2">
        {isRealAdmin ? (
          <button
            type="button"
            onClick={() => setRole('administrador')}
            className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition shadow-sm"
          >
            <ShieldCheck className="w-4 h-4" />
            Volver a vista de Administrador
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition shadow-sm"
          >
            <LogOut className="w-4 h-4" />
            Cerrar sesión e ingresar como Admin
          </button>
        )}
        <p className="text-[11px] text-slate-400">
          {isRealAdmin
            ? 'Estás previsualizando el sistema como Operador.'
            : 'Inicia sesión con una cuenta de Administrador para acceder a esta sección.'}
        </p>
      </div>
    </div>
  );
};
