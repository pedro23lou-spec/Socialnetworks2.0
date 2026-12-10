import React from 'react';
import { Pedido, PackageItem, SmmConfig } from '../../types';
import {
  DollarSign,
  TrendingUp,
  Package,
  ShoppingCart,
  PlusCircle,
  ExternalLink,
  RefreshCw,
  Zap,
  ArrowRight,
  Clock,
  Instagram,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
  CreditCard,
  Sliders
} from 'lucide-react';
import { AdminTab } from './AdminSidebar';
import {
  getPaymentStatusMeta,
  getSmmStatusMeta,
  isSmmFailureStatus,
} from '../../utils/orderStatusHelper';
import { formatInstagramTarget } from '../../utils/infinitePayValidator';
import { safeDisplayText } from '../../utils/formatError';

interface DashboardSectionProps {
  pedidos: Pedido[];
  packages: PackageItem[];
  smmConfig: SmmConfig;
  isCheckingSmmBalance: boolean;
  onCheckSmmBalance: () => void;
  onNavigateToTab: (tab: AdminTab) => void;
  onNavigateToCreatePackage: () => void;
  onNavigateToSettingsSubTab: (subTab: 'smm' | 'pix' | 'supabase') => void;
  onOpenOrderDetails: (order: Pedido) => void;
}

export const DashboardSection: React.FC<DashboardSectionProps> = ({
  pedidos,
  packages,
  smmConfig,
  isCheckingSmmBalance,
  onCheckSmmBalance,
  onNavigateToTab,
  onNavigateToCreatePackage,
  onNavigateToSettingsSubTab,
  onOpenOrderDetails,
}) => {
  // 1. KPI: Faturamento Total em R$ (pedidos com status_pagamento === 'Aprovado')
  const pedidosAprovados = pedidos.filter((p) => p.status_pagamento === 'Aprovado');
  const faturamentoTotal = pedidosAprovados.reduce((sum, p) => sum + (Number(p.valor) || 0), 0);

  // 2. KPI: Volume de Pedidos
  const pedidosConcluidos = pedidos.filter((p) => p.status_smm === 'Concluído').length;
  const pedidosEmAndamento = pedidos.filter(
    (p) => p.status_smm === 'Em progresso' || p.status_smm === 'Enviado'
  ).length;
  const pedidosFalhaSmm = pedidos.filter((p) => isSmmFailureStatus(p.status_smm)).length;

  // 3. KPI: Pacotes Ativos
  const activePackages = packages.filter((p) => p.active);
  const activePackagesCount = activePackages.length;
  const totalPackagesCount = packages.length;

  // 4. Últimos 5 Pedidos Recebidos
  const recentOrders = [...pedidos].slice(0, 5);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Banner / Welcome */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-purple-950/40 via-indigo-950/30 to-[#0B0F1D] border border-purple-500/20 shadow-lg">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
              Painel de Controle em Tempo Real
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Visão Geral da Operação
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Métricas de vendas Pix, saldo no fornecedor Up Mídias e fluxo de entrega automatizada.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={onCheckSmmBalance}
            disabled={isCheckingSmmBalance}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-md shadow-purple-950/40 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isCheckingSmmBalance ? 'animate-spin' : ''}`} />
            <span>Consultar Saldo Up Mídias</span>
          </button>
        </div>
      </div>

      {/* ==========================================
          CARDS DE KPI (4 CARDS)
          ========================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Faturamento Total em R$ */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 hover:border-slate-700 transition-colors shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Faturamento Pix
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums tracking-tight">
            R$ {faturamentoTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center gap-1.5">
            <span className="font-semibold text-emerald-400">{pedidosAprovados.length} pedidos</span>
            <span>aprovados via Pix</span>
          </div>
        </div>

        {/* KPI 2: Saldo Up Mídias (SMM) com consulta em 1 clique */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[#0B0F1E] border border-purple-500/30 hover:border-purple-500/50 transition-colors shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-purple-300 uppercase tracking-wider flex items-center gap-1.5">
              <span>Saldo Up Mídias</span>
            </span>
            <button
              type="button"
              onClick={onCheckSmmBalance}
              disabled={isCheckingSmmBalance}
              title="Consultar saldo agora (1 clique)"
              className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-500/40 hover:bg-purple-500/30 flex items-center justify-center text-purple-300 hover:text-white transition-all cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isCheckingSmmBalance ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums tracking-tight">
            {smmConfig?.currency === 'USD' ? '$' : 'R$'}{' '}
            {(Number.isFinite(parseFloat(smmConfig?.balance || '0'))
              ? parseFloat(smmConfig?.balance || '0')
              : 0
            ).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-slate-400 text-[11px]">API v2 Up Mídias</span>
            <button
              onClick={() => onNavigateToSettingsSubTab('smm')}
              className="text-purple-400 hover:text-purple-300 font-semibold text-[11px] underline cursor-pointer"
            >
              Ver Chave
            </button>
          </div>
        </div>

        {/* KPI 3: Volume de Pedidos (Concluídos vs Em Andamento) */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 hover:border-slate-700 transition-colors shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Volume de Pedidos
            </span>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <ShoppingCart className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums tracking-tight">
            {pedidos.length} <span className="text-sm font-normal text-slate-400">totais</span>
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center gap-1.5 flex-wrap">
            <span className="text-emerald-400 font-semibold">{pedidosConcluidos} concluídos</span>
            <span>·</span>
            <span className="text-cyan-400 font-semibold">{pedidosEmAndamento} em andamento</span>
            {pedidosFalhaSmm > 0 && (
              <>
                <span>·</span>
                <span className="text-rose-400 font-semibold">{pedidosFalhaSmm} falha SMM</span>
              </>
            )}
          </div>
        </div>

        {/* KPI 4: Total de Pacotes Ativos */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 hover:border-slate-700 transition-colors shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Pacotes Ativos
            </span>
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Package className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums tracking-tight">
            {activePackagesCount}{' '}
            <span className="text-sm font-normal text-slate-400">de {totalPackagesCount}</span>
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Exibidos na vitrine da loja</span>
          </div>
        </div>
      </div>

      {/* ==========================================
          ATALHOS RÁPIDOS (ACTION BUTTONS)
          ========================================== */}
      <div className="p-5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90">
        <h2 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
          Atalhos Rápidos
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* 1. Criar Pacote */}
          <button
            type="button"
            onClick={onNavigateToCreatePackage}
            className="flex flex-col items-center justify-center p-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-purple-500/40 transition-all text-center group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 mb-2 group-hover:scale-110 transition-transform">
              <PlusCircle className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-white tracking-tight">Criar Pacote</span>
            <span className="text-[10px] text-slate-400 mt-0.5">Novo preço ou plano</span>
          </button>

          {/* 2. Consultar Pedidos */}
          <button
            type="button"
            onClick={() => onNavigateToTab('orders')}
            className="flex flex-col items-center justify-center p-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/40 transition-all text-center group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 mb-2 group-hover:scale-110 transition-transform">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-white tracking-tight">Consultar Pedidos</span>
            <span className="text-[10px] text-slate-400 mt-0.5">{pedidos.length} no histórico</span>
          </button>

          {/* 3. Configurar Up Mídias */}
          <button
            type="button"
            onClick={() => onNavigateToSettingsSubTab('smm')}
            className="flex flex-col items-center justify-center p-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 transition-all text-center group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mb-2 group-hover:scale-110 transition-transform">
              <Zap className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-white tracking-tight">Configurar Up Mídias</span>
            <span className="text-[10px] text-slate-400 mt-0.5">API v2 & Saldo</span>
          </button>

          {/* 4. Configurar Pix */}
          <button
            type="button"
            onClick={() => onNavigateToSettingsSubTab('pix')}
            className="flex flex-col items-center justify-center p-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 transition-all text-center group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-2 group-hover:scale-110 transition-transform">
              <CreditCard className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-white tracking-tight">Configurar Pix</span>
            <span className="text-[10px] text-slate-400 mt-0.5">InfinitePay & Bacen</span>
          </button>
        </div>
      </div>

      {/* ==========================================
          ÚLTIMOS PEDIDOS RECEBIDOS (TOP 5)
          ========================================== */}
      <div className="p-5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Últimos Pedidos Recebidos
            </h2>
            <p className="text-xs text-slate-400">
              Visualização dos 5 pedidos mais recentes no sistema.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToTab('orders')}
            className="flex items-center gap-1.5 text-xs font-bold text-purple-400 hover:text-purple-300 transition-colors cursor-pointer"
          >
            <span>Ver todos ({pedidos.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentOrders.length === 0 ? (
          <div className="p-8 text-center rounded-xl bg-slate-900/50 border border-slate-800">
            <ShoppingCart className="w-8 h-8 text-slate-500 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-300">Nenhum pedido recebido ainda</p>
            <p className="text-xs text-slate-500 mt-1">
              Os pedidos realizados na loja aparecerão aqui instantaneamente.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentOrders.map((order) => {
              const instaTarget = formatInstagramTarget(order.cliente_instagram);
              const paymentMeta = getPaymentStatusMeta(order.status_pagamento);
              const smmMeta = getSmmStatusMeta(order.status_smm, order.mensagem_erro);
              return (
                <div
                  key={order.id}
                  className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800/90 hover:border-slate-700 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  {/* Left: Customer & Package */}
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-white">
                        #{safeDisplayText(order.id)}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="flex items-center gap-1 text-xs font-semibold text-pink-300 max-w-[200px] truncate">
                        <Instagram className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                        <span className="truncate">{safeDisplayText(instaTarget.display, '@cliente')}</span>
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-xs text-slate-300 font-medium">
                        {safeDisplayText(order.pacote_nome, 'Pacote')}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-400 flex items-center gap-2">
                      <Clock className="w-3 h-3" />
                      <span>{safeDisplayText(order.data_hora, 'Agora')}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums font-bold text-white">
                        R$ {(Number(order.valor) || 0).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Right: Independent Badges & View Details Button */}
                  <div className="flex items-center gap-2 flex-wrap justify-end self-end sm:self-auto shrink-0">
                    {/* Status Pagamento Badge */}
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg ${paymentMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${paymentMeta.dotClass}`} />
                      <span>{safeDisplayText(paymentMeta.label, 'Pendente')}</span>
                    </span>

                    {/* SMM Status Badge */}
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg ${smmMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${smmMeta.dotClass}`} />
                      <span>{safeDisplayText(smmMeta.shortLabel, 'Pendente')}</span>
                    </span>

                    {/* View Details Shortcut */}
                    <button
                      type="button"
                      onClick={() => onOpenOrderDetails(order)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Detalhes
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
