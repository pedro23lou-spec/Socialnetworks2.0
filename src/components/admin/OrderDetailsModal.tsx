import React, { useState } from 'react';
import { Pedido } from '../../types';
import {
  X,
  ExternalLink,
  Copy,
  Check,
  RotateCcw,
  RefreshCw,
  Send,
  Zap,
  Instagram,
  Phone,
  Clock,
  ShieldCheck,
  AlertCircle,
  FileText,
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

interface OrderDetailsModalProps {
  order: Pedido | null;
  onClose: () => void;
  onResendSmm: (order: Pedido) => void;
  onCheckSmmStatus: (order: Pedido) => void;
  onSimulatePaid: (order: Pedido) => void;
  isResending?: boolean;
  isCheckingStatus?: boolean;
  isSimulatingPaid?: boolean;
}

export const OrderDetailsModal: React.FC<OrderDetailsModalProps> = ({
  order,
  onClose,
  onResendSmm,
  onCheckSmmStatus,
  onSimulatePaid,
  isResending = false,
  isCheckingStatus = false,
  isSimulatingPaid = false,
}) => {
  const { showToast } = useToast();
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  if (!order) return null;

  const handleCopy = (text: string, type: 'key' | 'id') => {
    navigator.clipboard.writeText(text);
    if (type === 'key') {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } else {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
    showToast('Copiado para a área de transferência!', 'success');
  };

  const instaTarget = formatInstagramTarget(order.cliente_instagram);
  const paymentMeta = getPaymentStatusMeta(order.status_pagamento);
  const smmMeta = getSmmStatusMeta(order.status_smm, order.mensagem_erro);
  const isSmmFailed = isSmmFailureStatus(order.status_smm);
  const cleanPhoneDigits = order.cliente_whatsapp?.replace(/\D/g, '') || '';
  const waUrl = cleanPhoneDigits
    ? `https://wa.me/55${cleanPhoneDigits.startsWith('55') ? cleanPhoneDigits.slice(2) : cleanPhoneDigits}?text=${encodeURIComponent(`Olá! Referente ao seu pedido #${order.id} no Social Networks:`)}`
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/85 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-2xl rounded-2xl bg-[#0D1220] border border-slate-800 p-5 sm:p-7 shadow-2xl shadow-purple-950/50 text-slate-100 z-10 max-h-[90vh] flex flex-col my-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Pedido #{safeDisplayText(order.id)}
                </h3>
                <button
                  onClick={() => handleCopy(safeDisplayText(order.id), 'id')}
                  className="text-slate-400 hover:text-white p-1 rounded transition-colors"
                  title="Copiar ID"
                >
                  {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <p className="text-xs text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>{safeDisplayText(order.data_hora, 'Agora')}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg bg-slate-800/60 hover:bg-slate-700/80 transition-colors cursor-pointer"
            aria-label="Fechar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto py-4 space-y-4 pr-1">
          {/* Status Bar (Independentes) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Pagamento Status */}
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                Status do Pagamento (Pix)
              </div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg ${paymentMeta.badgeClass}`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${paymentMeta.dotClass}`} />
                  <span>{safeDisplayText(paymentMeta.label, 'Pendente')}</span>
                </span>
                <span className="font-mono tabular-nums text-sm font-bold text-white">
                  R$ {(Number(order.valor) || 0).toFixed(2)}
                </span>
              </div>
            </div>

            {/* SMM Status */}
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                Status do Fornecedor (Up Mídias)
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg ${smmMeta.badgeClass}`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${smmMeta.dotClass}`} />
                  <span>{safeDisplayText(smmMeta.label, 'Pendente')}</span>
                </span>
                <span className="text-xs font-mono text-slate-400">
                  {order.order_id_fornecedor ? `Ordem #${safeDisplayText(order.order_id_fornecedor)}` : 'Sem ordem'}
                </span>
              </div>
            </div>
          </div>

          {/* Dados do Cliente */}
          <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-3">
            <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <span>Dados do Cliente</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-800/60 min-w-0">
                <div className="flex items-center gap-2 text-slate-300 min-w-0">
                  <Instagram className="w-4 h-4 text-pink-400 shrink-0" />
                  <span className="font-semibold text-white truncate" title={safeDisplayText(instaTarget.display, 'cliente')}>
                    {safeDisplayText(instaTarget.display, '@cliente')}
                  </span>
                </div>
                {instaTarget.link && (
                  <a
                    href={instaTarget.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-pink-400 hover:text-pink-300 transition-colors shrink-0"
                  >
                    <span>Abrir</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-800/60">
                <div className="flex items-center gap-2 text-slate-300">
                  <Phone className="w-4 h-4 text-emerald-400" />
                  <span className="font-mono text-white">{safeDisplayText(order.cliente_whatsapp, 'Não informado')}</span>
                </div>
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    <span>WhatsApp</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Pacote & Quantidade */}
          <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2 text-xs">
            <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              Detalhes do Pacote Adquirido
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-slate-300">
              <div className="p-2.5 rounded-lg bg-slate-800/50">
                <span className="text-[10px] text-slate-400 block">Pacote:</span>
                <span className="font-bold text-white text-xs truncate block">{safeDisplayText(order.pacote_nome, 'Pacote')}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-800/50">
                <span className="text-[10px] text-slate-400 block">Quantidade:</span>
                <span className="font-bold text-white text-xs font-mono tabular-nums">{(Number(order.quantidade) || 0).toLocaleString('pt-BR')} un.</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-800/50">
                <span className="text-[10px] text-slate-400 block">Categoria:</span>
                <span className="font-bold text-white text-xs capitalize">{safeDisplayText(order.pacote_categoria, 'seguidores')}</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-800/50">
                <span className="text-[10px] text-slate-400 block">ID Serviço Up Mídias:</span>
                <span className="font-bold text-purple-300 text-xs font-mono">#{safeDisplayText(order.service_id, '101')}</span>
              </div>
            </div>

            {typeof order.initial_followers === 'number' &&
              Number.isFinite(order.initial_followers) && (
                <div className="p-2.5 rounded-lg bg-slate-800/70 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-300">
                    Contagem de Seguidores na Compra:
                  </span>
                  {order.pacote_categoria === 'seguidores' ? (
                    <span className="text-xs font-mono font-bold text-emerald-300">
                      Início: {order.initial_followers.toLocaleString('pt-BR')} → Meta:{' '}
                      {(
                        order.initial_followers + (Number(order.quantidade) || 0)
                      ).toLocaleString('pt-BR')}
                    </span>
                  ) : (
                    <span className="text-xs font-mono font-bold text-slate-200">
                      Início: {order.initial_followers.toLocaleString('pt-BR')} seguidores
                    </span>
                  )}
                </div>
              )}

            {Array.isArray(order.selected_posts) && order.selected_posts.length > 0 && (
              <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                <div className="text-[11px] font-bold text-cyan-300 uppercase tracking-wider">
                  Publicações Selecionadas ({order.selected_posts.length})
                </div>
                <div className="space-y-1.5">
                  {order.selected_posts.map((post, idx) => {
                    const safeHref = /^https:\/\//i.test(String(post.url || '').trim())
                      ? String(post.url).trim()
                      : '#';
                    return (
                      <div
                        key={`${safeDisplayText(post.url)}-${idx}`}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-800/60"
                      >
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-mono text-slate-200 hover:text-cyan-300 truncate flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0 text-cyan-400" />
                          <span className="truncate">{safeDisplayText(post.url)}</span>
                        </a>
                        <span className="text-[11px] font-bold font-mono text-emerald-300 shrink-0">
                          {(Number(post.quantity) || 0).toLocaleString('pt-BR')} un.
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {order.bump_enabled && (
              <div className="pt-2.5 border-t border-emerald-500/30 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
                    Extra / Order Bump Adquirido
                  </span>
                  <span className="text-[11px] font-mono font-bold text-emerald-200 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded">
                    +{(Number(order.bump_quantity) || 0).toLocaleString('pt-BR')}{' '}
                    {order.bump_type === 'views' ? 'Views' : 'Curtidas'} · +R${' '}
                    {(Number(order.bump_price) || 0).toFixed(2).replace('.', ',')}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="p-2 rounded-lg bg-slate-800/60">
                    <span className="text-[10px] text-slate-400 block">Tipo Extra:</span>
                    <span className="font-bold text-white text-xs capitalize">
                      {order.bump_type === 'views' ? 'Views' : 'Curtidas'}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-800/60">
                    <span className="text-[10px] text-slate-400 block">ID Serviço Extra:</span>
                    <span className="font-bold text-emerald-300 text-xs font-mono">
                      {order.bump_service_id ? `#${safeDisplayText(order.bump_service_id)}` : 'Não definido'}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-800/60 col-span-2 sm:col-span-1">
                    <span className="text-[10px] text-slate-400 block">Ordem SMM Extra:</span>
                    <span className="font-bold text-cyan-300 text-xs font-mono">
                      {order.bump_smm_order_id ? `#${safeDisplayText(order.bump_smm_order_id)}` : 'Pendente'}
                    </span>
                  </div>
                </div>

                {Array.isArray(order.bump_targets) && order.bump_targets.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold text-emerald-300/90 uppercase tracking-wider">
                      Publicações do Extra ({order.bump_targets.length})
                    </div>
                    {order.bump_targets.map((post, idx) => {
                      const safeHref = /^https:\/\//i.test(String(post.url || '').trim())
                        ? String(post.url).trim()
                        : '#';
                      return (
                        <div
                          key={`bump-${safeDisplayText(post.url)}-${idx}`}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-emerald-950/30 border border-emerald-500/20"
                        >
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-mono text-slate-200 hover:text-emerald-300 truncate flex items-center gap-1.5"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0 text-emerald-400" />
                            <span className="truncate">{safeDisplayText(post.url)}</span>
                          </a>
                          <span className="text-[11px] font-bold font-mono text-emerald-300 shrink-0">
                            +{(Number(post.quantity) || 0).toLocaleString('pt-BR')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Chaves e Identificadores Técnicos */}
          <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-3 text-xs">
            <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              Chave de Segurança & Identificadores
            </div>

            {/* Chave do Pedido */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Chave Única do Pedido (chave_pedido):</span>
                <button
                  type="button"
                  onClick={() => handleCopy(safeDisplayText(order.chave_pedido), 'key')}
                  className="flex items-center gap-1 text-purple-400 hover:text-purple-300 transition-colors"
                >
                  {copiedKey ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey ? 'Copiada' : 'Copiar Chave'}</span>
                </button>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-950/80 font-mono text-purple-300 text-xs break-all border border-slate-800">
                {safeDisplayText(order.chave_pedido, 'N/A')}
              </div>
            </div>

            {/* Pix End-to-End & Transaction ID */}
            {order.pix_end_to_end_id && (
              <div className="space-y-1">
                <span className="text-[11px] text-slate-400 block">Pix End-to-End ID (BACEN):</span>
                <div className="p-2 rounded-lg bg-slate-950 font-mono text-[11px] text-emerald-300 break-all border border-slate-800">
                  {safeDisplayText(order.pix_end_to_end_id)}
                </div>
              </div>
            )}

            {/* SMM Technical Status / Remains */}
            {(order.smm_order_status || order.smm_remains !== undefined || order.smm_start_count !== undefined) && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="p-2 rounded-lg bg-slate-800/60">
                  <span className="text-[10px] text-slate-400 block">Status Provedor:</span>
                  <span className="font-mono text-cyan-300 text-xs">{safeDisplayText(order.smm_order_status, 'N/A')}</span>
                </div>
                <div className="p-2 rounded-lg bg-slate-800/60">
                  <span className="text-[10px] text-slate-400 block">Início Contagem:</span>
                  <span className="font-mono text-slate-200 text-xs">{safeDisplayText(order.smm_start_count, 'N/A')}</span>
                </div>
                <div className="p-2 rounded-lg bg-slate-800/60">
                  <span className="text-[10px] text-slate-400 block">Restantes:</span>
                  <span className="font-mono text-amber-300 text-xs">{safeDisplayText(order.smm_remains, 'N/A')}</span>
                </div>
              </div>
            )}

            {/* Error Message if any */}
            {(isSmmFailed || order.mensagem_erro) && (
              <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/50 text-rose-200 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <span className="font-bold text-rose-300 block">
                    Retorno do Fornecedor (Up Mídias){smmMeta.reason ? ` · ${safeDisplayText(smmMeta.reason)}` : ''}:
                  </span>
                  <span className="font-mono text-[11px] break-words block leading-relaxed">
                    {safeDisplayText(order.mensagem_erro, 'Ordem recusada ou cancelada pelo fornecedor.')}
                  </span>
                  {order.status_pagamento === 'Aprovado' && (
                    <span className="text-[11px] text-emerald-300 block pt-0.5">
                      O pagamento Pix permanece salvo como Aprovado. Corrija o saldo/ID e clique em Reenviar Ordem.
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Technical provider response log */}
            {order.smm_response_log && (
              <div className="space-y-1">
                <span className="text-[11px] text-slate-400 block">Log bruto da API Up Mídias:</span>
                <pre className="p-2.5 rounded-lg bg-slate-950/90 font-mono text-[11px] text-slate-300 whitespace-pre-wrap break-all border border-slate-800 max-h-32 overflow-y-auto">
                  {safeDisplayText(order.smm_response_log)}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {/* Consultar Status SMM */}
            <button
              type="button"
              disabled={isCheckingStatus}
              onClick={() => onCheckSmmStatus(order)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-cyan-300 hover:text-white bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-800/60 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`} />
              <span>Consultar Up Mídias</span>
            </button>

            {/* Reenviar para SMM */}
            <button
              type="button"
              disabled={isResending}
              onClick={() => onResendSmm(order)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer ${
                order.status_pagamento === 'Aprovado' && (isSmmFailed || order.status_smm === 'Pendente')
                  ? 'text-white bg-purple-600 hover:bg-purple-500 border border-purple-400/50'
                  : 'text-indigo-300 hover:text-white bg-indigo-950/60 hover:bg-indigo-900/60 border border-indigo-800/60 font-semibold'
              }`}
            >
              <Send className={`w-3.5 h-3.5 ${isResending ? 'animate-spin' : ''}`} />
              <span>{isResending ? 'Enviando...' : 'Reenviar Ordem'}</span>
            </button>

            {/* DEV Aprovar Pix */}
            {order.status_pagamento !== 'Aprovado' && (
              <button
                type="button"
                disabled={isSimulatingPaid}
                onClick={() => onSimulatePaid(order)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-emerald-300 hover:text-white bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-700/60 transition-colors disabled:opacity-50 cursor-pointer"
                title="Aprovação instantânea de teste"
              >
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
                <span>[DEV] Aprovar Pix</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700/80 transition-colors cursor-pointer ml-auto"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
