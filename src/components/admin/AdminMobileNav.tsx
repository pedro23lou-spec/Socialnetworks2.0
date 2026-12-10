import React, { useState } from 'react';
import {
  Menu,
  X,
  RefreshCw,
  LogOut,
  LayoutDashboard,
  Package,
  ShoppingCart,
  Settings,
  Store,
  TrendingUp,
  Zap,
  ArrowUpRight
} from 'lucide-react';
import { AdminTab } from './AdminSidebar';

interface AdminMobileNavProps {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  activePackagesCount: number;
  totalPackagesCount: number;
  pendingOrdersCount: number;
  smmBalance: string;
  smmCurrency?: string;
  isCheckingBalance: boolean;
  onRefreshAll: () => void;
  onGoToStore: () => void;
  onOpenLogoutModal: () => void;
}

export const AdminMobileNav: React.FC<AdminMobileNavProps> = ({
  activeTab,
  onSelectTab,
  activePackagesCount,
  totalPackagesCount,
  pendingOrdersCount,
  smmBalance,
  smmCurrency = 'BRL',
  isCheckingBalance,
  onRefreshAll,
  onGoToStore,
  onOpenLogoutModal,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const getSectionTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return '📊 Dashboard';
      case 'packages':
        return '📦 Pacotes';
      case 'orders':
        return '🛒 Pedidos';
      case 'settings':
        return '⚙️ Configurações';
      default:
        return 'Painel';
    }
  };

  const handleSelectTab = (tab: AdminTab) => {
    onSelectTab(tab);
    setDrawerOpen(false);
  };

  return (
    <div className="lg:hidden sticky top-0 z-40 bg-[#090D17] border-b border-slate-800/90 shadow-md">
      {/* 1. Header Superior Fixo Compacto */}
      <div className="flex items-center justify-between h-14 px-3 sm:px-4">
        {/* Left: Hamburger & Brand */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="p-2 -ml-1 rounded-xl text-slate-300 hover:text-white bg-slate-900/80 border border-slate-800 active:scale-95 transition-all cursor-pointer"
            aria-label="Abrir menu de navegação"
          >
            <Menu className="w-5 h-5 text-purple-400" />
          </button>

          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center p-[1px]">
              <div className="w-full h-full bg-[#0B0F1D] rounded-[7px] flex items-center justify-center">
                <Zap className="w-4 h-4 text-purple-400" />
              </div>
            </div>
            <span className="font-extrabold text-white text-sm tracking-tight">Social ADM</span>
          </div>
        </div>

        {/* Center: Indicação da Seção Ativa */}
        <div className="text-xs font-bold text-slate-200 tracking-tight px-2 py-1 rounded-md bg-slate-900 border border-slate-800 truncate max-w-[140px]">
          {getSectionTitle()}
        </div>

        {/* Right: Recarregar + Logout Rápido */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRefreshAll}
            disabled={isCheckingBalance}
            className="p-2 rounded-xl text-slate-300 hover:text-white bg-slate-900/80 border border-slate-800 hover:border-slate-700 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            title="Recarregar dados e saldo"
            aria-label="Recarregar dados"
          >
            <RefreshCw className={`w-4 h-4 text-cyan-400 ${isCheckingBalance ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onOpenLogoutModal}
            className="p-2 rounded-xl text-rose-300 hover:text-white bg-rose-950/40 border border-rose-800/60 active:scale-95 transition-all cursor-pointer"
            title="Encerrar Sessão"
            aria-label="Sair"
          >
            <LogOut className="w-4 h-4 text-rose-400" />
          </button>
        </div>
      </div>

      {/* 2. Barra de Abas Rápidas no Polegar (Horizontal Quick Tabs) */}
      <div className="px-2.5 py-2 overflow-x-auto no-scrollbar flex items-center gap-1.5 border-t border-slate-800/60 bg-[#070A12]">
        <button
          type="button"
          onClick={() => handleSelectTab('dashboard')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
            activeTab === 'dashboard'
              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <LayoutDashboard className="w-3.5 h-3.5" />
          <span>Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('packages')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
            activeTab === 'packages'
              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>Pacotes</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/30 text-purple-200">
            {activePackagesCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('orders')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
            activeTab === 'orders'
              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <ShoppingCart className="w-3.5 h-3.5" />
          <span>Pedidos</span>
          {pendingOrdersCount > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/30 text-amber-300 font-bold">
              {pendingOrdersCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('settings')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Config</span>
        </button>
      </div>

      {/* 3. Gaveta / Drawer Lateral Deslizante com Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          {/* Dark Backdrop Overlay */}
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
            onClick={() => setDrawerOpen(false)}
          />

          {/* Drawer Content */}
          <div className="relative w-4/5 max-w-xs bg-[#090D17] border-r border-slate-800 h-full flex flex-col p-5 shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            {/* Drawer Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center p-[1px]">
                  <div className="w-full h-full bg-[#0B0F1D] rounded-[10px] flex items-center justify-center">
                    <Zap className="w-4 h-4 text-purple-400" />
                  </div>
                </div>
                <div>
                  <h3 className="font-extrabold text-white text-sm">Social ADM</h3>
                  <p className="text-[10px] text-emerald-400 font-medium">● Sistema Online</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-slate-900 border border-slate-800 cursor-pointer"
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* SMM Real-Time Balance inside Drawer */}
            <div className="my-4 p-3.5 rounded-xl bg-gradient-to-br from-purple-950/40 to-slate-900 border border-purple-500/20">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 mb-1">
                <span className="flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-purple-400" />
                  <span>Saldo Up Mídias</span>
                </span>
                <button
                  type="button"
                  onClick={onRefreshAll}
                  disabled={isCheckingBalance}
                  className="p-1 rounded text-purple-300 hover:text-white cursor-pointer"
                  title="Atualizar Saldo"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isCheckingBalance ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="text-lg font-extrabold text-white font-mono tabular-nums">
                {smmCurrency === 'USD' ? '$' : 'R$'}{' '}
                {(Number.isFinite(parseFloat(smmBalance || '0'))
                  ? parseFloat(smmBalance || '0')
                  : 0
                ).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">Disponível para despachos SMM</p>
            </div>

            {/* Navigation items */}
            <nav className="flex-1 space-y-1.5 overflow-y-auto">
              <button
                type="button"
                onClick={() => handleSelectTab('dashboard')}
                className={`w-full flex items-center justify-between p-3 rounded-xl text-xs font-semibold cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Visão Geral</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('packages')}
                className={`w-full flex items-center justify-between p-3 rounded-xl text-xs font-semibold cursor-pointer ${
                  activeTab === 'packages'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Package className="w-4 h-4" />
                  <span>Gerenciar Pacotes</span>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-purple-300">
                  {activePackagesCount} ativos
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('orders')}
                className={`w-full flex items-center justify-between p-3 rounded-xl text-xs font-semibold cursor-pointer ${
                  activeTab === 'orders'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <ShoppingCart className="w-4 h-4" />
                  <span>Histórico de Pedidos</span>
                </div>
                {pendingOrdersCount > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300">
                    {pendingOrdersCount} pendentes
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('settings')}
                className={`w-full flex items-center justify-between p-3 rounded-xl text-xs font-semibold cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Settings className="w-4 h-4" />
                  <span>Configurações & Chaves</span>
                </div>
              </button>
            </nav>

            {/* Bottom Actions inside Drawer */}
            <div className="pt-4 border-t border-slate-800 space-y-2 mt-auto">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onGoToStore();
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-900 text-slate-200 border border-slate-800 text-xs font-bold cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-emerald-400" />
                  <span>Ver Loja do Cliente</span>
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenLogoutModal();
                }}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-950/50 text-rose-300 border border-rose-800/60 text-xs font-bold cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>🚪 Sair / Encerrar Sessão</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
