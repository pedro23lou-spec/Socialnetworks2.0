import React from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Settings,
  Store,
  LogOut,
  RefreshCw,
  Zap,
  TrendingUp,
  Activity,
  ArrowUpRight,
  ShieldCheck
} from 'lucide-react';

export type AdminTab = 'dashboard' | 'packages' | 'orders' | 'settings';

interface AdminSidebarProps {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  activePackagesCount: number;
  totalPackagesCount: number;
  pendingOrdersCount: number;
  smmBalance: string;
  smmCurrency?: string;
  isCheckingBalance: boolean;
  onRefreshBalance: () => void;
  onGoToStore: () => void;
  onOpenLogoutModal: () => void;
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  activeTab,
  onSelectTab,
  activePackagesCount,
  totalPackagesCount,
  pendingOrdersCount,
  smmBalance,
  smmCurrency = 'BRL',
  isCheckingBalance,
  onRefreshBalance,
  onGoToStore,
  onOpenLogoutModal,
}) => {
  const navItems = [
    {
      id: 'dashboard' as AdminTab,
      label: 'Visão Geral',
      shortLabel: 'Dashboard',
      icon: LayoutDashboard,
      badge: null,
      badgeColor: '',
    },
    {
      id: 'packages' as AdminTab,
      label: 'Gerenciar Pacotes',
      shortLabel: 'Pacotes',
      icon: Package,
      badge: `${activePackagesCount} ativos`,
      badgeColor: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    },
    {
      id: 'orders' as AdminTab,
      label: 'Histórico de Pedidos',
      shortLabel: 'Pedidos',
      icon: ShoppingCart,
      badge: pendingOrdersCount > 0 ? `${pendingOrdersCount} pendentes` : '0 pendentes',
      badgeColor: pendingOrdersCount > 0 ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-slate-800 text-slate-400 border-slate-700',
    },
    {
      id: 'settings' as AdminTab,
      label: 'Configurações & Chaves',
      shortLabel: 'Configurações',
      icon: Settings,
      badge: 'API & Pix',
      badgeColor: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    },
  ];

  return (
    <aside className="hidden lg:flex fixed inset-y-0 left-0 w-72 bg-[#090D17] border-r border-slate-800/80 flex-col z-30 select-none">
      {/* Top Brand & System Status */}
      <div className="p-5 border-b border-slate-800/80">
        <div className="flex items-center gap-3 mb-3">
          <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-cyan-400 p-[1.5px] shadow-lg shadow-purple-950/40">
            <div className="w-full h-full bg-[#0B0F1D] rounded-[10px] flex items-center justify-center">
              <Zap className="w-5 h-5 text-purple-400 fill-purple-400/20" />
            </div>
          </div>
          <div>
            <div className="text-base font-extrabold tracking-tight text-white flex items-center gap-1.5">
              <span>Social ADM</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 font-bold border border-purple-500/30">
                PRO
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">Painel Administrativo</p>
          </div>
        </div>

        {/* System Online Status Badge */}
        <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800/80 text-xs">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[11px] font-semibold text-emerald-400">Sistema Online</span>
          </div>
          <span className="text-[10px] text-slate-500">24/7 Ativo</span>
        </div>
      </div>

      {/* Up Mídias Real-Time SMM Balance Shortcut Card */}
      <div className="p-4 border-b border-slate-800/80">
        <div className="p-3.5 rounded-xl bg-gradient-to-br from-purple-950/40 to-slate-900 border border-purple-500/20 shadow-inner">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-purple-400" />
              <span>Saldo Up Mídias (SMM)</span>
            </span>
            <button
              type="button"
              onClick={onRefreshBalance}
              disabled={isCheckingBalance}
              title="Consultar saldo agora"
              className="p-1 rounded-md text-purple-300 hover:text-white hover:bg-purple-800/40 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingBalance ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex items-baseline justify-between">
            <div className="text-xl font-extrabold text-white font-mono tabular-nums tracking-tight">
              {smmCurrency === 'USD' ? '$' : 'R$'}{' '}
              {(Number.isFinite(parseFloat(smmBalance || '0'))
                ? parseFloat(smmBalance || '0')
                : 0
              ).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <button
              onClick={() => onSelectTab('settings')}
              className="text-[10px] text-purple-400 hover:text-purple-300 font-semibold underline underline-offset-2 cursor-pointer"
            >
              Configurar
            </button>
          </div>

          <div className="mt-1 text-[10px] text-slate-400 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>API v2 Conectada</span>
          </div>
        </div>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Menu Principal
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-xs font-semibold transition-all cursor-pointer group ${
                isActive
                  ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-lg shadow-purple-950/50'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 transition-transform group-hover:scale-110 ${
                    isActive ? 'text-white' : 'text-slate-400 group-hover:text-purple-400'
                  }`}
                />
                <span className="tracking-tight">{item.label}</span>
              </div>

              {item.badge && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    isActive ? 'bg-white/20 text-white border-white/30' : item.badgeColor
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Footer Section: Ver Loja + Sair */}
      <div className="p-4 border-t border-slate-800/80 space-y-2 bg-[#080B14]">
        {/* Ver Loja do Cliente */}
        <button
          type="button"
          onClick={onGoToStore}
          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-700 text-xs font-bold transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-2.5">
            <Store className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
            <span>Ver Loja do Cliente</span>
          </div>
          <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-white transition-colors" />
        </button>

        {/* Botão Destacado: Sair / Encerrar Sessão */}
        <button
          type="button"
          onClick={onOpenLogoutModal}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-white border border-rose-800/50 hover:border-rose-600/70 text-xs font-bold transition-all cursor-pointer shadow-sm active:scale-[0.98]"
        >
          <LogOut className="w-4 h-4 text-rose-400" />
          <span>🚪 Sair / Encerrar Sessão</span>
        </button>
      </div>
    </aside>
  );
};
