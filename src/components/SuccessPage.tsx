import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Instagram,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Pedido } from '../types';
import { getSavedPedidos } from '../services/ordersService';
import { formatInstagramTarget } from '../utils/infinitePayValidator';
import { safeParseJsonResponse } from '../utils/safeFetchJson';
import { formatError, safeDisplayText } from '../utils/formatError';

interface SuccessPageProps {
  onGoHome: () => void;
  whatsappNumber?: string;
}

type CanonicalPaymentState = 'pending' | 'approved' | 'failed';
type CanonicalSmmState =
  | 'pending'
  | 'sent'
  | 'in_progress'
  | 'completed'
  | 'partial'
  | 'canceled'
  | 'failed';

function resolvePaymentState(order: Pedido | null, paidFlag?: boolean): CanonicalPaymentState {
  if (paidFlag === true) return 'approved';
  const raw = String(order?.payment_status || order?.status_pagamento || '').toLowerCase();
  if (raw === 'approved' || raw === 'aprovado' || raw === 'paid') return 'approved';
  if (raw === 'failed' || raw === 'recusado' || raw === 'canceled' || raw === 'cancelado') {
    return 'failed';
  }
  return 'pending';
}

function resolveSmmState(order: Pedido | null): CanonicalSmmState {
  const raw = String(order?.smm_status || order?.status_smm || '').toLowerCase();
  if (raw === 'completed' || raw === 'concluído' || raw === 'concluido') return 'completed';
  if (raw === 'in_progress' || raw === 'em progresso') return 'in_progress';
  if (raw === 'sent' || raw === 'enviado') return 'sent';
  if (raw === 'partial' || raw === 'parcial') return 'partial';
  if (raw === 'canceled' || raw === 'cancelado') return 'canceled';
  if (raw === 'failed' || raw === 'erro' || raw === 'error') return 'failed';
  return 'pending';
}

export const SuccessPage: React.FC<SuccessPageProps> = ({ onGoHome, whatsappNumber }) => {
  const [order, setOrder] = useState<Pedido | null>(null);
  const [paymentState, setPaymentState] = useState<CanonicalPaymentState>('pending');
  const [smmState, setSmmState] = useState<CanonicalSmmState>('pending');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);

  const confettiFiredRef = useRef(false);
  const stopPollingRef = useRef(false);

  const queryParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const orderIdFromUrl =
    queryParams?.get('order_id') ||
    queryParams?.get('orderId') ||
    queryParams?.get('order_nsu') ||
    '';
  const transactionNsuFromUrl = queryParams?.get('transaction_nsu') || '';
  const slugFromUrl = queryParams?.get('slug') || queryParams?.get('invoice_slug') || '';

  const triggerCelebrationOnce = useCallback(() => {
    if (confettiFiredRef.current) return;
    confettiFiredRef.current = true;
    try {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#10B981', '#34D399', '#6EE7B7', '#8B5CF6'],
      });
    } catch {
      // safe fallback
    }
  }, []);

  const loadOrderStatus = useCallback(
    async (manual = false) => {
      if (manual) setIsRefreshing(true);

      let matchedOrder: Pedido | null = null;
      let paidFromServer = false;

      if (orderIdFromUrl) {
        try {
          const qs = new URLSearchParams({ order_id: orderIdFromUrl });
          if (transactionNsuFromUrl) qs.set('transaction_nsu', transactionNsuFromUrl);
          if (slugFromUrl) qs.set('slug', slugFromUrl);

          const res = await fetch(`/api/orders/status?${qs.toString()}`, {
            headers: { Accept: 'application/json' },
            cache: 'no-store',
          });
          const parsed = await safeParseJsonResponse(res);

          if (parsed.ok && parsed.data?.success && (parsed.data.order || parsed.data.pedido)) {
            matchedOrder = (parsed.data.order || parsed.data.pedido) as Pedido;
            paidFromServer = Boolean(parsed.data.paid);
            setNotFoundError(null);
          } else if (parsed.status === 404) {
            setNotFoundError(
              formatError(
                parsed.data?.error ?? parsed.errorMessage,
                `Pedido #${orderIdFromUrl} ainda não foi localizado.`
              )
            );
          }
        } catch {
          // Keep polling / try local fallback below
        }
      }

      if (!matchedOrder) {
        const savedOrders = getSavedPedidos();
        if (orderIdFromUrl) {
          matchedOrder =
            savedOrders.find(
              (p: Pedido) => p.id === orderIdFromUrl || p.chave_pedido === orderIdFromUrl
            ) || null;
        } else if (savedOrders.length > 0) {
          matchedOrder = savedOrders[0];
        }
      }

      if (matchedOrder) {
        setOrder(matchedOrder);
        setNotFoundError(null);
        const nextPay = resolvePaymentState(matchedOrder, paidFromServer);
        const nextSmm = resolveSmmState(matchedOrder);
        setPaymentState(nextPay);
        setSmmState(nextSmm);

        if (nextPay === 'approved') {
          triggerCelebrationOnce();
          const isTerminalSmm =
            nextSmm === 'sent' ||
            nextSmm === 'in_progress' ||
            nextSmm === 'completed' ||
            nextSmm === 'partial' ||
            nextSmm === 'canceled' ||
            nextSmm === 'failed';
          if (isTerminalSmm) {
            stopPollingRef.current = true;
          }
        } else if (nextPay === 'failed') {
          stopPollingRef.current = true;
        }
      }

      setIsLoading(false);
      if (manual) setIsRefreshing(false);
    },
    [orderIdFromUrl, slugFromUrl, transactionNsuFromUrl, triggerCelebrationOnce]
  );

  useEffect(() => {
    stopPollingRef.current = false;
    void loadOrderStatus(false);

    if (!orderIdFromUrl) return;

    const interval = window.setInterval(() => {
      if (!stopPollingRef.current) {
        void loadOrderStatus(false);
      }
    }, 3500);

    return () => window.clearInterval(interval);
  }, [orderIdFromUrl, loadOrderStatus]);

  const activeOrderId = order?.id || orderIdFromUrl || '';
  const supplierOrderId = order?.smm_order_id || order?.order_id_fornecedor || '';
  const formattedTarget = formatInstagramTarget(order?.cliente_instagram || '');
  const targetInstagramUrl = formattedTarget.link || 'https://instagram.com';

  const sanitizedWa = String(whatsappNumber || '').replace(/\D/g, '');
  const activeWa = sanitizedWa.length >= 10 && sanitizedWa.length <= 15 ? sanitizedWa : '5541991945636';
  const whatsappHelpText =
    paymentState === 'approved'
      ? `Olá! Meu Pix foi confirmado para o pedido #${activeOrderId} (${order?.pacote_nome || 'Social Networks'}). Gostaria de acompanhar a entrega.`
      : `Olá! Preciso acompanhar o status do pedido #${activeOrderId} (${order?.pacote_nome || 'Social Networks'}).`;
  const whatsappHelpUrl = `https://wa.me/${activeWa}?text=${encodeURIComponent(whatsappHelpText)}`;

  const isApproved = paymentState === 'approved';
  const isFailed = paymentState === 'failed';
  const isPending = paymentState === 'pending';

  const smmStepLabel =
    smmState === 'completed'
      ? 'Concluído'
      : smmState === 'in_progress'
      ? 'Em andamento'
      : smmState === 'sent'
      ? supplierOrderId
        ? `Ordem #${supplierOrderId}`
        : 'Enviado'
      : smmState === 'partial'
      ? 'Parcial'
      : smmState === 'failed'
      ? 'Em análise'
      : smmState === 'canceled'
      ? 'Cancelado'
      : isApproved
      ? 'Na fila'
      : 'Aguardando Pix';

  const deliverySubtext =
    smmState === 'completed'
      ? 'Pedido entregue'
      : smmState === 'in_progress' || smmState === 'sent'
      ? 'Entrega iniciada'
      : smmState === 'failed'
      ? 'Equipe notificada'
      : isApproved
      ? 'Iniciando envio'
      : 'Após confirmação';

  const cardBorderClass = isApproved
    ? 'border-emerald-500/40'
    : isFailed
    ? 'border-rose-500/40'
    : 'border-amber-500/40';

  const glowClass = isApproved
    ? 'bg-emerald-500/10'
    : isFailed
    ? 'bg-rose-500/10'
    : 'bg-amber-500/10';

  return (
    <div className="min-h-screen bg-[#070A12] text-slate-100 flex flex-col justify-between py-10 px-4 sm:px-6 relative overflow-hidden">
      {/* Background Glow */}
      <div
        className={`absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-80 ${glowClass} blur-3xl pointer-events-none transition-colors duration-500`}
      />

      <main className="max-w-xl mx-auto w-full relative z-10 space-y-6 my-auto">
        {/* Minimal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
          <span className="text-xl font-black bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent">
            Social Networks
          </span>
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Pagamento Seguro Pix</span>
          </div>
        </div>

        {/* Hero Status Card */}
        <div
          className={`rounded-3xl bg-[#0D1322] border ${cardBorderClass} p-6 sm:p-8 text-center shadow-2xl space-y-6 transition-colors duration-300`}
        >
          {/* Status Icon Ring */}
          {isLoading ? (
            <div className="w-20 h-20 sm:w-24 sm:h-24 mx-auto rounded-full bg-slate-800/60 border border-slate-700 flex items-center justify-center">
              <RefreshCw className="w-9 h-9 text-purple-400 animate-spin" />
            </div>
          ) : isApproved ? (
            <div className="w-20 h-20 sm:w-24 sm:h-24 mx-auto rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shadow-xl shadow-emerald-500/20">
              <Check className="w-10 h-10 sm:w-12 sm:h-12 stroke-[3]" />
            </div>
          ) : isFailed ? (
            <div className="w-20 h-20 sm:w-24 sm:h-24 mx-auto rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center shadow-xl shadow-rose-500/20">
              <AlertCircle className="w-10 h-10 sm:w-12 sm:h-12" />
            </div>
          ) : (
            <div className="w-20 h-20 sm:w-24 sm:h-24 mx-auto rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/40 flex items-center justify-center shadow-xl shadow-amber-500/15">
              <Clock className="w-10 h-10 sm:w-12 sm:h-12 animate-pulse" />
            </div>
          )}

          {/* Heading reflecting real database state */}
          <div className="space-y-2">
            {isLoading ? (
              <>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  Consultando pedido...
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                  Verificando a confirmação do seu Pix em tempo real.
                </p>
              </>
            ) : isApproved ? (
              <>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  Pagamento Confirmado!
                </h1>
                <p className="text-base sm:text-lg font-bold text-emerald-400">
                  {smmState === 'completed'
                    ? 'Seu pedido foi concluído com sucesso.'
                    : smmState === 'sent' || smmState === 'in_progress'
                    ? 'Seu pedido já está sendo entregue.'
                    : smmState === 'failed'
                    ? 'Pix aprovado! Nossa equipe está finalizando o envio.'
                    : 'Pix aprovado! Iniciando o envio automático.'}
                </p>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                  {smmState === 'failed'
                    ? 'Seu pagamento está 100% confirmado e garantido. Caso precise de agilidade, chame nosso suporte no WhatsApp.'
                    : 'Recebemos seu Pix com sucesso. Mantenha seu perfil do Instagram em modo público durante toda a entrega.'}
                </p>
              </>
            ) : isFailed ? (
              <>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  Pagamento não confirmado
                </h1>
                <p className="text-base sm:text-lg font-bold text-rose-400">
                  Este pedido foi cancelado ou recusado.
                </p>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                  Se o valor chegou a ser debitado da sua conta, fale com nosso suporte no WhatsApp informando o número do pedido.
                </p>
              </>
            ) : (
              <>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  Aguardando confirmação do Pix...
                </h1>
                <p className="text-sm sm:text-base font-semibold text-amber-300">
                  Esta tela atualiza automaticamente assim que o pagamento for aprovado.
                </p>
                <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
                  {notFoundError
                    ? safeDisplayText(notFoundError)
                    : 'Assim que a InfinitePay confirmar seu Pix, o envio para o seu Instagram começa de forma automática.'}
                </p>
              </>
            )}
          </div>

          {/* Order Breakdown */}
          {!isLoading && (order || activeOrderId) && (
            <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/90 border border-slate-800 text-left text-xs sm:text-sm space-y-3">
              {activeOrderId && (
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <span className="text-slate-400">Pedido:</span>
                  <span className="font-bold text-purple-300 font-mono">
                    #{safeDisplayText(activeOrderId)}
                  </span>
                </div>
              )}

              {order && (
                <>
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800 gap-3">
                    <span className="text-slate-400 shrink-0">Pacote:</span>
                    <span className="font-bold text-white text-right">
                      {safeDisplayText(order.pacote_nome, 'Pacote de Engajamento')} (
                      {Number(order.quantidade || 0).toLocaleString('pt-BR')} itens)
                    </span>
                  </div>

                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <span className="text-slate-400">
                      {isApproved ? 'Valor Pago:' : 'Valor do Pedido:'}
                    </span>
                    <span className="font-extrabold text-emerald-400 font-mono tabular-nums">
                      R$ {Number(order.valor || 0).toFixed(2).replace('.', ',')}
                    </span>
                  </div>

                  {supplierOrderId && (
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                      <span className="text-slate-400">Ordem de Entrega:</span>
                      <span className="font-bold text-cyan-300 font-mono">
                        #{safeDisplayText(supplierOrderId)}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-400 flex items-center gap-1.5 shrink-0">
                      <Instagram className="w-3.5 h-3.5 text-pink-400" />
                      <span>Destino:</span>
                    </span>
                    <a
                      href={targetInstagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-pink-400 hover:text-pink-300 flex items-center gap-1 transition-colors font-mono truncate"
                    >
                      <span className="truncate">
                        {formattedTarget.display || safeDisplayText(order.cliente_instagram, '@cliente')}
                      </span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Real Independent Steps Timeline */}
          <div className="grid grid-cols-3 gap-2 text-center text-xs pt-1">
            <div
              className={`p-2.5 rounded-xl border space-y-1 ${
                isApproved
                  ? 'bg-emerald-950/30 border-emerald-500/30'
                  : isFailed
                  ? 'bg-rose-950/30 border-rose-500/30'
                  : 'bg-amber-950/30 border-amber-500/30'
              }`}
            >
              <div
                className={`font-bold flex items-center justify-center gap-1 text-[11px] ${
                  isApproved
                    ? 'text-emerald-400'
                    : isFailed
                    ? 'text-rose-400'
                    : 'text-amber-300'
                }`}
              >
                {isApproved ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : isFailed ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Pagamento</span>
              </div>
              <p className="text-[10px] text-slate-300">
                {isApproved ? 'Pix Aprovado' : isFailed ? 'Cancelado' : 'Aguardando Pix'}
              </p>
            </div>

            <div
              className={`p-2.5 rounded-xl border space-y-1 ${
                smmState === 'sent' || smmState === 'in_progress' || smmState === 'completed'
                  ? 'bg-emerald-950/30 border-emerald-500/30'
                  : smmState === 'failed'
                  ? 'bg-amber-950/30 border-amber-500/30'
                  : 'bg-slate-900/70 border-slate-800'
              }`}
            >
              <div
                className={`font-bold flex items-center justify-center gap-1 text-[11px] ${
                  smmState === 'sent' || smmState === 'in_progress' || smmState === 'completed'
                    ? 'text-emerald-400'
                    : smmState === 'failed'
                    ? 'text-amber-300'
                    : 'text-slate-400'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Envio</span>
              </div>
              <p className="text-[10px] text-slate-300 truncate">{smmStepLabel}</p>
            </div>

            <div
              className={`p-2.5 rounded-xl border space-y-1 ${
                smmState === 'completed'
                  ? 'bg-emerald-950/30 border-emerald-500/30'
                  : smmState === 'sent' || smmState === 'in_progress'
                  ? 'bg-cyan-950/30 border-cyan-500/30'
                  : 'bg-slate-900/70 border-slate-800'
              }`}
            >
              <div
                className={`font-bold flex items-center justify-center gap-1 text-[11px] ${
                  smmState === 'completed'
                    ? 'text-emerald-400'
                    : smmState === 'sent' || smmState === 'in_progress'
                    ? 'text-cyan-400'
                    : 'text-slate-400'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Entrega</span>
              </div>
              <p className="text-[10px] text-slate-300 truncate">{deliverySubtext}</p>
            </div>
          </div>

          {/* Manual Refresh Button when pending or awaiting SMM dispatch */}
          {(isPending || (isApproved && smmState === 'pending')) && orderIdFromUrl && (
            <div>
              <button
                type="button"
                onClick={() => void loadOrderStatus(true)}
                disabled={isRefreshing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Atualizando...' : 'Atualizar status'}</span>
              </button>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGoHome}
              className="w-full sm:flex-1 py-3 px-5 rounded-xl font-extrabold text-slate-950 bg-gradient-to-r from-emerald-400 via-teal-300 to-green-400 hover:from-emerald-300 hover:to-green-300 shadow-lg shadow-emerald-500/25 active:scale-[0.98] transition-all cursor-pointer text-sm"
            >
              Fazer Novo Pedido
            </button>

            <a
              href={whatsappHelpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto py-3 px-4 rounded-xl font-bold text-white bg-[#25D366] hover:bg-[#20ba59] flex items-center justify-center gap-2 transition-colors cursor-pointer text-sm shadow-md"
            >
              <MessageCircle className="w-4 h-4 fill-white" />
              <span>Acompanhar no WhatsApp</span>
            </a>
          </div>
        </div>
      </main>

      {/* Clean Footer */}
      <footer className="text-center text-xs text-slate-500 pt-6">
        <p>© {new Date().getFullYear()} Social Networks · Todos os direitos reservados.</p>
      </footer>
    </div>
  );
};
