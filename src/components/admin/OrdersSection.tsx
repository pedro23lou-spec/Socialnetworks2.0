import React, { useState } from 'react';
import { Pedido } from '../../types';
import {
  ShoppingCart,
  Search,
  RefreshCw,
  Zap,
  Send,
  ExternalLink,
  Instagram,
  Phone,
  Clock,
  Eye,
  CheckCircle,
  AlertCircle,
  Copy,
  Check,
  RotateCcw,
  Sparkles,
  DollarSign,
  Package
} from 'lucide-react';
import { useToast } from '../Toast';
import {
  getPaymentStatusMeta,
  getSmmStatusMeta,
  isSmmFailureStatus,
} from '../../utils/orderStatusHelper';
import { formatInstagramTarget } from '../../utils/infinitePayValidator';
import { safeDisplayText } from '../../utils/formatError';

interface OrdersSectionProps {
  pedidos: Pedido[];
  isLoading: boolean;
  onReload: () => void;
  onOpenDetails: (order: Pedido) => void;
  onCheckSmmStatus: (order: Pedido) => void;
  onResendSmm: (order: Pedido) => void;
  onSimulatePaid: (order: Pedido) => void;
  onSyncAllSmm: () => void;
  isCheckingSmmId?: string | null;
  isResendingSmmId?: string | null;
  isSimulatingPaidId?: string | null;
  isSyncingAll?: boolean;
}

export const OrdersSection: React.FC<OrdersSectionProps> = ({
  pedidos,
  isLoading,
  onReload,
  onOpenDetails,
  onCheckSmmStatus,
  onResendSmm,
  onSimulatePaid,
  onSyncAllSmm,
  isCheckingSmmId,
  isResendingSmmId,
  isSimulatingPaidId,
  isSyncingAll = false,
}) => {
  const { showToast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pagos' | 'pendentes' | 'falha_pix' | 'em_progresso' | 'concluidos' | 'erro_smm'
  >('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
    showToast('ID do pedido copiado!', 'info');
  };

  // Filtered orders
  const filteredOrders = pedidos.filter((order) => {
    // 1. Status Filter
    let matchesStatus = true;
    if (statusFilter === 'pagos') {
      matchesStatus = order.status_pagamento === 'Aprovado';
    } else if (statusFilter === 'pendentes') {
      matchesStatus = order.status_pagamento === 'Pendente';
    } else if (statusFilter === 'falha_pix') {
      matchesStatus = order.status_pagamento === 'Recusado';
    } else if (statusFilter === 'em_progresso') {
      matchesStatus = order.status_smm === 'Em progresso' || order.status_smm === 'Enviado';
    } else if (statusFilter === 'concluidos') {
      matchesStatus = order.status_smm === 'Concluído';
    } else if (statusFilter === 'erro_smm') {
      matchesStatus = isSmmFailureStatus(order.status_smm);
    }

    // 2. Search Term
    const term = searchTerm.toLowerCase().trim();
    const matchesSearch =
      term === '' ||
      safeDisplayText(order.id).toLowerCase().includes(term) ||
      safeDisplayText(order.cliente_instagram).toLowerCase().includes(term) ||
      safeDisplayText(order.cliente_whatsapp).toLowerCase().includes(term) ||
      safeDisplayText(order.pacote_nome).toLowerCase().includes(term) ||
      safeDisplayText(order.chave_pedido).toLowerCase().includes(term) ||
      safeDisplayText(order.order_id_fornecedor).toLowerCase().includes(term);

    return matchesStatus && matchesSearch;
  });

  const countPagos = pedidos.filter((p) => p.status_pagamento === 'Aprovado').length;
  const countPendentes = pedidos.filter((p) => p.status_pagamento === 'Pendente').length;
  const countFalhaPix = pedidos.filter((p) => p.status_pagamento === 'Recusado').length;
  const countProgresso = pedidos.filter(
    (p) => p.status_smm === 'Em progresso' || p.status_smm === 'Enviado'
  ).length;
  const countConcluidos = pedidos.filter((p) => p.status_smm === 'Concluído').length;
  const countErroSmm = pedidos.filter((p) => isSmmFailureStatus(p.status_smm)).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header & Bulk Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-purple-400" />
            <span>Histórico de Pedidos</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Gerenciamento vertical em cartões empilhados 100% otimizado para celulares e computadores.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Sincronizar Tudo */}
          <button
            type="button"
            onClick={onSyncAllSmm}
            disabled={isSyncingAll}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-cyan-300 hover:text-white bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-800/60 transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
            title="Consultar status de todas as ordens na Up Mídias"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingAll ? 'animate-spin' : ''}`} />
            <span>{isSyncingAll ? 'Sincronizando...' : 'Sincronizar Up Mídias'}</span>
          </button>

          {/* Recarregar Lista */}
          <button
            type="button"
            onClick={onReload}
            disabled={isLoading}
            className="p-2 rounded-xl text-slate-400 hover:text-white bg-slate-900 border border-slate-800 hover:border-slate-700 transition-colors disabled:opacity-50 cursor-pointer"
            title="Recarregar Pedidos"
            aria-label="Recarregar"
          >
            <RotateCcw className={`w-4 h-4 ${isLoading ? 'animate-spin text-purple-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* ==========================================
          BARRA DE FILTROS E BUSCA
          ========================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#0B0F1E] border border-slate-800/90">
        {/* Status Filters (Badges de Alto Contraste) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Todos ({pedidos.length})
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('pagos')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === 'pagos'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-900 text-emerald-400/90 hover:text-emerald-300 border border-slate-800'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Pix Aprovado ({countPagos})</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('pendentes')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === 'pendentes'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-slate-900 text-amber-400/90 hover:text-amber-300 border border-slate-800'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span>Aguardando Pix ({countPendentes})</span>
          </button>

          {countFalhaPix > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('falha_pix')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                statusFilter === 'falha_pix'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-slate-900 text-rose-400 hover:text-rose-300 border border-slate-800'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              <span>Falha Pix ({countFalhaPix})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setStatusFilter('em_progresso')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === 'em_progresso'
                ? 'bg-cyan-600 text-white shadow-sm'
                : 'bg-slate-900 text-cyan-400/90 hover:text-cyan-300 border border-slate-800'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-cyan-400" />
            <span>Em Andamento ({countProgresso})</span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('concluidos')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === 'concluidos'
                ? 'bg-slate-700 text-white shadow-sm'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Concluídos ({countConcluidos})
          </button>

          {countErroSmm > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('erro_smm')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                statusFilter === 'erro_smm'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-slate-900 text-rose-400 hover:text-rose-300 border border-slate-800'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              <span>Falha Fornecedor ({countErroSmm})</span>
            </button>
          )}
        </div>

        {/* Live Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por @insta, ID ou tel..."
            className="w-full pl-9 pr-3.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white text-xs"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* =========================================================================
          GRADE DE CARTÕES EMPILHADOS (STACKED CARDS) - 100% OTIMIZADO PARA MOBILE
          Chega de tabelas largas com scroll quebrado!
          ========================================================================= */}
      {filteredOrders.length === 0 ? (
        <div className="p-8 text-center rounded-2xl bg-[#0B0F1E] border border-slate-800">
          <ShoppingCart className="w-8 h-8 text-slate-500 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-300">Nenhum pedido encontrado</p>
          <p className="text-xs text-slate-500 mt-1">
            Nenhum pedido corresponde ao filtro ou busca selecionada.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredOrders.map((order) => {
            const instaTarget = formatInstagramTarget(order.cliente_instagram);
            const cleanPhoneDigits = order.cliente_whatsapp?.replace(/\D/g, '') || '';
            const waUrl = cleanPhoneDigits
              ? `https://wa.me/55${cleanPhoneDigits.startsWith('55') ? cleanPhoneDigits.slice(2) : cleanPhoneDigits}?text=${encodeURIComponent(`Olá! Seu pedido #${order.id} no Social Networks foi recebido com sucesso.`)}`
              : null;

            const paymentMeta = getPaymentStatusMeta(order.status_pagamento);
            const smmMeta = getSmmStatusMeta(order.status_smm, order.mensagem_erro);
            const isSmmFailed = isSmmFailureStatus(order.status_smm);
            const needsManualDispatch =
              order.status_pagamento === 'Aprovado' &&
              (isSmmFailed || order.status_smm === 'Pendente');

            const isThisResending = isResendingSmmId === order.id;
            const isThisChecking = isCheckingSmmId === order.id;
            const isThisSimulating = isSimulatingPaidId === order.id;

            return (
              <div
                key={order.id}
                className="p-4 sm:p-5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 hover:border-slate-700 transition-all shadow-sm space-y-3.5"
              >
                {/* 1. Card Header: ID, Date/Time & Value */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-white tracking-tight">
                      #{safeDisplayText(order.id)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyId(safeDisplayText(order.id))}
                      className="p-1 rounded text-slate-400 hover:text-white transition-colors cursor-pointer"
                      title="Copiar ID do Pedido"
                    >
                      {copiedId === order.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <span className="text-slate-600">·</span>
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{safeDisplayText(order.data_hora, 'Agora')}</span>
                    </span>
                  </div>

                  <div className="text-base sm:text-lg font-extrabold text-white font-mono tabular-nums tracking-tight">
                    R$ {(Number(order.valor) || 0).toFixed(2)}
                  </div>
                </div>

                {/* 2. Status Independentes: Pagamento (Pix) vs. Fornecedor (Up Mídias) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {/* Bloco 1: Status do Pagamento */}
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/75 border border-slate-800/90">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                      Pagamento
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-lg ${paymentMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${paymentMeta.dotClass}`} />
                      <span>{safeDisplayText(paymentMeta.label, 'Pendente')}</span>
                    </span>
                  </div>

                  {/* Bloco 2: Status do Fornecedor (Up Mídias) */}
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/75 border border-slate-800/90 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                      Up Mídias
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-lg ${smmMeta.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${smmMeta.dotClass}`} />
                        <span>{safeDisplayText(smmMeta.label, 'Pendente')}</span>
                      </span>
                      {order.order_id_fornecedor && (
                        <span className="text-[10px] font-mono font-semibold text-purple-300 bg-purple-950/60 px-2 py-0.5 rounded-md border border-purple-800/40">
                          #{safeDisplayText(order.order_id_fornecedor)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 3. Dados do Cliente (1-Touch Instagram & WhatsApp) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-900/90 border border-slate-800/80">
                  {/* Instagram com link direto */}
                  <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-800/50 min-w-0">
                    <div className="flex items-center gap-2 text-xs min-w-0">
                      <Instagram className="w-4 h-4 text-pink-400 shrink-0" />
                      <span
                        className="font-semibold text-white truncate"
                        title={safeDisplayText(instaTarget.display, 'cliente')}
                      >
                        {safeDisplayText(instaTarget.display, '@cliente')}
                      </span>
                    </div>

                    {instaTarget.link && (
                      <a
                        href={instaTarget.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-[11px] font-bold text-pink-400 hover:text-pink-300 px-2 py-1 rounded bg-pink-500/10 hover:bg-pink-500/20 transition-colors shrink-0"
                      >
                        <span>Abrir Insta</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  {/* WhatsApp com atendimento direto wa.me/55 */}
                  <div className="flex items-center justify-between p-2 rounded-lg bg-slate-800/50">
                    <div className="flex items-center gap-2 text-xs">
                      <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="font-mono text-white text-xs truncate">
                        {safeDisplayText(order.cliente_whatsapp, 'Não informado')}
                      </span>
                    </div>

                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-[11px] font-bold text-emerald-400 hover:text-emerald-300 px-2 py-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors"
                      >
                        <span>WhatsApp</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                {/* 4. Pacote & Detalhes */}
                <div className="flex items-center justify-between text-xs text-slate-400 flex-wrap gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <Package className="w-3.5 h-3.5 text-purple-400" />
                    <span className="font-semibold text-slate-200">{safeDisplayText(order.pacote_nome, 'Pacote')}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums text-slate-300 font-bold">
                      {(Number(order.quantidade) || 0).toLocaleString('pt-BR')} un.
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-mono text-slate-400">
                      ID SMM: #{safeDisplayText(order.service_id, '101')}
                    </span>
                    {order.bump_enabled && (
                      <span className="text-[11px] font-mono font-semibold text-emerald-300 bg-emerald-950/60 border border-emerald-500/40 px-2 py-0.5 rounded-md">
                        +Extra: {(Number(order.bump_quantity) || 0).toLocaleString('pt-BR')}{' '}
                        {order.bump_type === 'views' ? 'Views' : 'Curtidas'}
                        {order.bump_smm_order_id ? ` · #${safeDisplayText(order.bump_smm_order_id)}` : ''}
                      </span>
                    )}
                    {typeof order.initial_followers === 'number' &&
                      Number.isFinite(order.initial_followers) && (
                        <span className="text-[11px] font-mono font-semibold text-emerald-300 bg-emerald-950/50 border border-emerald-700/40 px-2 py-0.5 rounded-md">
                          {order.pacote_categoria === 'seguidores'
                            ? `Início: ${order.initial_followers.toLocaleString('pt-BR')} → Meta: ${(
                                order.initial_followers + (Number(order.quantidade) || 0)
                              ).toLocaleString('pt-BR')}`
                            : `Início: ${order.initial_followers.toLocaleString('pt-BR')} seg.`}
                        </span>
                      )}
                  </div>
                </div>

                {/* Mensagem de Erro do Fornecedor (legível, sem corte) */}
                {(isSmmFailed || order.mensagem_erro) && (
                  <div className="p-3 rounded-xl bg-rose-950/35 border border-rose-800/50 text-rose-200 text-xs flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-rose-300">
                        Retorno Up Mídias{smmMeta.reason ? ` · ${safeDisplayText(smmMeta.reason)}` : ''}:
                      </p>
                      <p className="text-[11px] text-rose-200/95 break-words leading-relaxed">
                        {safeDisplayText(order.mensagem_erro, 'Ordem recusada ou cancelada pelo fornecedor.')}
                      </p>
                      {order.status_pagamento === 'Aprovado' && (
                        <p className="text-[10px] text-emerald-300/90 pt-0.5 font-medium">
                          Pix mantido como Aprovado — ajuste saldo/ID do serviço e clique em Reenviar.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* 5. AÇÕES RÁPIDAS NO CARTÃO (Touch-friendly Buttons) */}
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Consultar Status SMM */}
                    <button
                      type="button"
                      disabled={isThisChecking}
                      onClick={() => onCheckSmmStatus(order)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-cyan-300 hover:text-white bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-800/60 transition-colors disabled:opacity-50 cursor-pointer"
                      title="Consultar status em tempo real na Up Mídias"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isThisChecking ? 'animate-spin' : ''}`} />
                      <span>Status SMM</span>
                    </button>

                    {/* Reenviar para Up Mídias */}
                    <button
                      type="button"
                      disabled={isThisResending}
                      onClick={() => onResendSmm(order)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer ${
                        needsManualDispatch
                          ? 'text-white bg-purple-600 hover:bg-purple-500 border border-purple-400/50 shadow-sm shadow-purple-950/50'
                          : 'text-indigo-300 hover:text-white bg-indigo-950/60 hover:bg-indigo-900/60 border border-indigo-800/60 font-semibold'
                      }`}
                      title="Disparo manual imediato para Up Mídias (não altera status do Pix)"
                    >
                      <Send className={`w-3.5 h-3.5 ${isThisResending ? 'animate-spin' : ''}`} />
                      <span>{isThisResending ? 'Enviando...' : 'Reenviar'}</span>
                    </button>

                    {/* ⚡ [DEV] Aprovar Pix */}
                    {order.status_pagamento !== 'Aprovado' && (
                      <button
                        type="button"
                        disabled={isThisSimulating}
                        onClick={() => onSimulatePaid(order)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-emerald-300 hover:text-white bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-700/60 transition-colors disabled:opacity-50 cursor-pointer"
                        title="Simulação instantânea de aprovação Pix"
                      >
                        <Zap className="w-3.5 h-3.5 text-emerald-400" />
                        <span>[DEV] Aprovar Pix</span>
                      </button>
                    )}
                  </div>

                  {/* 🔍 Ver Detalhes (Modal) */}
                  <button
                    type="button"
                    onClick={() => onOpenDetails(order)}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-slate-300 hover:text-white bg-slate-800/90 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer ml-auto"
                  >
                    <Eye className="w-3.5 h-3.5 text-purple-400" />
                    <span>Ver Detalhes</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
