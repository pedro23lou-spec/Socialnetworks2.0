import React, { useState, useEffect, useRef } from 'react';
import { PackageItem, InfinitePayConfig, Pedido } from '../types';
import {
  X,
  Check,
  ArrowRight,
  ExternalLink,
  MessageCircle,
  Instagram,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { getSavedPedidos, LOCAL_ORDERS_KEY } from '../services/ordersService';
import { safeParseJsonResponse } from '../utils/safeFetchJson';
import { formatError, safeDisplayText } from '../utils/formatError';
import {
  formatInstagramTarget,
  isValidInfinitePayCheckoutUrl,
  sanitizeInfinitePayHandle,
  sanitizeInfinitePayKey,
  toAmountInCents,
} from '../utils/infinitePayValidator';

interface CheckoutModalProps {
  packageItem: PackageItem | null;
  isOpen: boolean;
  onClose: () => void;
  infinitePayConfig?: InfinitePayConfig;
  whatsappNumber?: string;
}

function cacheOrderLocally(order: Pedido): void {
  try {
    const existing = getSavedPedidos();
    const idx = existing.findIndex((p) => p.id === order.id);
    const updated =
      idx >= 0
        ? existing.map((p, i) => (i === idx ? { ...p, ...order } : p))
        : [order, ...existing];
    localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(updated.slice(0, 50)));
  } catch {
    // Ignore local storage errors
  }
}

function openExternalCheckoutLink(url: string): void {
  if (typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  packageItem,
  isOpen,
  onClose,
  infinitePayConfig,
  whatsappNumber,
}) => {
  const [step, setStep] = useState<'form' | 'redirecting' | 'success'>('form');
  const [hostedCheckoutUrl, setHostedCheckoutUrl] = useState('');
  const [profileOrUrl, setProfileOrUrl] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');

  const [formValidationError, setFormValidationError] = useState<string | null>(null);
  const [checkoutErrorDetail, setCheckoutErrorDetail] = useState<string | null>(null);

  // Order Identifiers
  const [orderId, setOrderId] = useState('');
  const [orderKey, setOrderKey] = useState('');
  const [isCreatingCharge, setIsCreatingCharge] = useState(false);
  const verifiedRef = useRef(false);

  // Reset state on open
  useEffect(() => {
    if (isOpen) {
      setStep('form');
      setProfileOrUrl('');
      setWhatsapp('');
      setEmail('');
      setHostedCheckoutUrl('');
      setIsCreatingCharge(false);
      verifiedRef.current = false;

      setFormValidationError(null);
      setCheckoutErrorDetail(null);

      const randomNum = Math.floor(100000 + Math.random() * 900000);
      const generatedOrderId = `INF-${randomNum}`;
      const generatedKey = `KEY-INF-${randomNum}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

      setOrderId(generatedOrderId);
      setOrderKey(generatedKey);
    }
  }, [isOpen]);

  // Silent real-time payment status polling (runs every 3s in background without toasts)
  useEffect(() => {
    if (step !== 'redirecting' || !orderId || verifiedRef.current) return;

    let isPolling = true;

    const pollPaymentStatus = async () => {
      if (!isPolling || verifiedRef.current) return;

      try {
        const queryParams = new URLSearchParams({
          order_id: orderId,
        });

        const res = await fetch(`/api/orders/status?${queryParams.toString()}`, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        const parsed = await safeParseJsonResponse(res);
        if (!parsed.ok || !parsed.data) return;

        const data = parsed.data;
        const isPaid =
          data.paid === true ||
          data.payment_status === 'approved' ||
          data.status === 'PAID' ||
          data.status === 'APPROVED' ||
          data.status_pagamento === 'Aprovado';

        if (isPaid && !verifiedRef.current) {
          verifiedRef.current = true;
          triggerPaymentSuccess(data.order || data.pedido);
        }
      } catch {
        // Silent background polling
      }
    };

    const pollInterval = setInterval(pollPaymentStatus, 3000);
    return () => {
      isPolling = false;
      clearInterval(pollInterval);
    };
  }, [step, orderId, infinitePayConfig]);

  const handleTargetInputChange = (val: string) => {
    setProfileOrUrl(val);
    setFormValidationError(null);
    setCheckoutErrorDetail(null);
  };

  if (!isOpen || !packageItem) return null;

  const handleWhatsappChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 11) value = value.slice(0, 11);

    if (value.length > 6) {
      value = `(${value.slice(0, 2)}) ${value.slice(2, 7)}-${value.slice(7)}`;
    } else if (value.length > 2) {
      value = `(${value.slice(0, 2)}) ${value.slice(2)}`;
    } else if (value.length > 0) {
      value = `(${value}`;
    }
    setWhatsapp(value);
    setFormValidationError(null);
    setCheckoutErrorDetail(null);
  };

  const isFollowers = packageItem.category === 'seguidores';
  const trimmedTarget = profileOrUrl.trim();
  const formattedTarget = formatInstagramTarget(trimmedTarget);
  const targetHandleDisplay = formattedTarget.display;
  const canProceedToBuy = Boolean(trimmedTarget.length > 0);
  const formattedPrice = packageItem.price.toFixed(2).replace('.', ',');

  // Form Submit: Persists pending order first, generates exact-amount InfinitePay checkout link,
  // and NEVER falls back to the bare https://link.infinitepay.io/<handle> (R$ 0,00) page.
  const handleGeneratePix = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormValidationError(null);
    setCheckoutErrorDetail(null);

    if (!trimmedTarget) {
      setFormValidationError('Por favor, informe seu @perfil ou o link da publicação.');
      return;
    }

    if (whatsapp.length < 14) {
      setFormValidationError('Por favor, informe um WhatsApp válido com DDD.');
      return;
    }

    const amountCents = toAmountInCents(packageItem.price);
    if (!amountCents) {
      setFormValidationError(
        'O valor deste pacote é inválido. Recarregue a página ou escolha outro pacote.'
      );
      return;
    }

    setIsCreatingCharge(true);

    const cleanHandle = sanitizeInfinitePayHandle(infinitePayConfig?.handle, 'socialnetworks');
    const cleanApiKey = sanitizeInfinitePayKey(infinitePayConfig?.apiKey);
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const returnRedirectUrl = `${origin}/sucesso?order_id=${encodeURIComponent(orderId)}`;
    const serviceId = packageItem.serviceId || '101';

    // 1. Cache pending order locally so the return page can display summary even if offline;
    //    the serverless handler /api/checkout/create persists it atomically in the DB first.
    const initialPedido: Pedido = {
      id: orderId,
      chave_pedido: orderKey,
      cliente_whatsapp: whatsapp,
      cliente_instagram: targetHandleDisplay,
      pacote_id: packageItem.id,
      pacote_nome: packageItem.name,
      pacote_categoria: packageItem.category,
      quantidade: packageItem.quantity,
      valor: Number((amountCents / 100).toFixed(2)),
      payment_status: 'pending',
      smm_status: 'pending',
      status_pagamento: 'Pendente',
      status_smm: 'Pendente',
      checkout_id: orderId,
      transaction_id: orderId,
      service_id: serviceId,
      data_hora: new Date().toLocaleString('pt-BR'),
    };
    cacheOrderLocally(initialPedido);

    try {
      const requestHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (cleanApiKey) {
        requestHeaders['X-Api-Key'] = cleanApiKey;
      }

      const chargeRes = await fetch('/api/checkout/create', {
        method: 'POST',
        headers: requestHeaders,
        body: JSON.stringify({
          handle: cleanHandle,
          amount: Number((amountCents / 100).toFixed(2)),
          amount_cents: amountCents,
          order_id: orderId,
          order_nsu: orderId,
          order_key: orderKey,
          external_id: orderId,
          redirect_url: returnRedirectUrl,
          service_id: serviceId,
          package_id: packageItem.id,
          package_name: packageItem.name,
          pacote_categoria: packageItem.category,
          quantity: packageItem.quantity,
          customer: {
            name: targetHandleDisplay,
            whatsapp: whatsapp.replace(/\D/g, ''),
            whatsappFormatted: whatsapp,
            instagram: targetHandleDisplay,
            email,
          },
        }),
      });

      const parsed = await safeParseJsonResponse(chargeRes);
      if (!parsed.isJson || !parsed.data) {
        setFormValidationError(
          `Não foi possível gerar o link de pagamento de R$ ${formattedPrice}. O serviço de checkout está indisponível no momento.`
        );
        setCheckoutErrorDetail(
          'Tente novamente em alguns segundos. Não abrimos o link genérico para evitar erro no valor do pagamento.'
        );
        return;
      }

      const chargeData = parsed.data;
      const candidateUrl =
        chargeData?.checkout_url || chargeData?.url || chargeData?.payment_url || '';

      if (
        !parsed.ok ||
        !chargeData?.success ||
        !isValidInfinitePayCheckoutUrl(candidateUrl, cleanHandle)
      ) {
        setFormValidationError(
          formatError(
            chargeData?.error ?? parsed.errorMessage,
            `Não foi possível gerar a cobrança de R$ ${formattedPrice} na InfinitePay. Tente novamente.`
          )
        );
        setCheckoutErrorDetail(
          'Por segurança, o redirecionamento foi bloqueado para que você não precise digitar o valor manualmente.'
        );
        return;
      }

      // 2. Update local browser cache with the checkout link already persisted in the DB by the server
      cacheOrderLocally({
        ...initialPedido,
        checkout_id: String(chargeData.checkout_id || orderId),
        transaction_id: String(chargeData.transaction_id || orderId),
        checkout_url: candidateUrl,
      });

      setHostedCheckoutUrl(candidateUrl);
      setStep('redirecting');

      // 3. Open the exact-amount hosted checkout URL in a new tab (with visible fallback link in modal)
      openExternalCheckoutLink(candidateUrl);
    } catch {
      setFormValidationError(
        `Falha de conexão ao gerar o link de pagamento de R$ ${formattedPrice}. Verifique sua internet e tente novamente.`
      );
      setCheckoutErrorDetail(
        'Por segurança, não abrimos o link genérico sem valor definido.'
      );
    } finally {
      setIsCreatingCharge(false);
    }
  };

  // Payment Success Handler (approval & Up Mídias dispatch run strictly server-side)
  const triggerPaymentSuccess = (serverOrder?: Partial<Pedido>) => {
    setStep('success');

    try {
      confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
    } catch {
      // safe fallback
    }

    cacheOrderLocally({
      id: orderId,
      chave_pedido: orderKey,
      cliente_whatsapp: whatsapp,
      cliente_instagram: targetHandleDisplay,
      pacote_id: packageItem.id,
      pacote_nome: packageItem.name,
      pacote_categoria: packageItem.category,
      quantidade: packageItem.quantity,
      valor: packageItem.price,
      payment_status: 'approved',
      status_pagamento: 'Aprovado',
      smm_status: serverOrder?.smm_status || 'pending',
      status_smm: serverOrder?.status_smm || 'Pendente',
      order_id_fornecedor: serverOrder?.order_id_fornecedor,
      smm_order_id: serverOrder?.smm_order_id,
      data_hora: new Date().toLocaleString('pt-BR'),
    });
  };

  const sanitizedWa = String(whatsappNumber || '').replace(/\D/g, '');
  const activeWa =
    sanitizedWa.length >= 10 && sanitizedWa.length <= 15 ? sanitizedWa : '5541991945636';

  const whatsappSupportUrl = `https://wa.me/${activeWa}?text=${encodeURIComponent(
    `Olá! Preciso de ajuda com o pedido #${orderId} (${packageItem.name} - R$ ${formattedPrice}) para ${targetHandleDisplay || 'meu perfil'}.`
  )}`;

  const whatsappConfirmedUrl = `https://wa.me/${activeWa}?text=${encodeURIComponent(
    `Olá! Meu Pix foi confirmado. Meu pedido é #${orderId} (${packageItem.name}) para ${targetHandleDisplay}.`
  )}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      {/* Modal Dialog Container */}
      <div className="relative w-full max-w-lg rounded-2xl bg-[#0A0E17] border border-slate-800 shadow-2xl overflow-hidden my-6">
        {/* Clean Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80 bg-slate-900/90">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h3 className="text-sm sm:text-base font-bold text-white leading-tight">
              {step === 'form' && 'Finalizar Pedido'}
              {step === 'redirecting' && 'Pagamento em Andamento'}
              {step === 'success' && 'Pagamento Confirmado'}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 max-h-[82vh] overflow-y-auto">
          {/* ================= STEP 1: FORM (TARGET + WHATSAPP) ================= */}
          {step === 'form' && (
            <>
              {/* Package Summary Card */}
              <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 mb-5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-purple-400 font-semibold uppercase">
                    {packageItem.category} · {packageItem.quantity.toLocaleString('pt-BR')} itens
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">{packageItem.name}</div>
                  <div className="text-xs text-slate-400">
                    Pedido <span className="font-mono text-slate-300">#{orderId}</span> · Entrega automática
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-[11px] text-slate-400">Total exato</div>
                  <div className="text-lg sm:text-xl font-extrabold text-emerald-400 font-mono tabular-nums">
                    R$ {formattedPrice}
                  </div>
                </div>
              </div>

              <form onSubmit={handleGeneratePix} className="space-y-4">
                {/* Field 1: Instagram Target (Direct input, no verification) */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider">
                    {isFollowers ? 'Seu @Perfil no Instagram' : 'Link da Publicação / Post / Reel'}{' '}
                    <span className="text-emerald-400">*</span>
                  </label>

                  <div className="relative">
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 flex items-center pointer-events-none">
                      <Instagram className="w-4 h-4 text-pink-500" />
                    </div>
                    <input
                      type="text"
                      required
                      value={profileOrUrl}
                      onChange={(e) => handleTargetInputChange(e.target.value)}
                      placeholder={
                        isFollowers
                          ? '@seu_perfil (ex: @anaclara.oficial)'
                          : 'https://www.instagram.com/p/...'
                      }
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-colors"
                    />
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed">
                    Certifique-se de que o perfil esteja em modo público antes de finalizar o pedido.
                  </p>
                </div>

                {/* Field 2: WhatsApp */}
                <div>
                  <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-1.5">
                    WhatsApp para Acompanhamento <span className="text-emerald-400">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={whatsapp}
                    onChange={handleWhatsappChange}
                    placeholder="(11) 98765-4321"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-sm font-mono focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
                  />
                </div>

                {/* Inline Validation / Checkout Generation Error */}
                {formValidationError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-semibold leading-snug">{safeDisplayText(formValidationError)}</p>
                        {checkoutErrorDetail && (
                          <p className="text-rose-200/80 leading-snug">{safeDisplayText(checkoutErrorDetail)}</p>
                        )}
                      </div>
                    </div>
                    {checkoutErrorDetail && (
                      <div className="pl-6 pt-0.5">
                        <a
                          href={whatsappSupportUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-emerald-300 hover:text-emerald-200 font-semibold underline"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Falar com o suporte no WhatsApp</span>
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={!canProceedToBuy || isCreatingCharge}
                  className={`w-full mt-3 flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl font-extrabold text-sm transition-all ${
                    !canProceedToBuy || isCreatingCharge
                      ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-80'
                      : 'text-slate-950 bg-gradient-to-r from-emerald-400 via-teal-300 to-green-400 hover:from-emerald-300 hover:to-green-300 shadow-lg shadow-emerald-500/25 active:scale-[0.98] cursor-pointer'
                  }`}
                >
                  {isCreatingCharge ? (
                    <>
                      <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                      <span>Gerando cobrança de R$ {formattedPrice}...</span>
                    </>
                  ) : checkoutErrorDetail ? (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      <span>Tentar novamente · R$ {formattedPrice}</span>
                    </>
                  ) : (
                    <>
                      <span>{`Ir para o Pagamento · R$ ${formattedPrice}`}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </>
          )}

          {/* ================= STEP 2: MODAL DE ACOMPANHAMENTO ULTRALIMPO ================= */}
          {step === 'redirecting' && (
            <div className="space-y-6 text-center py-4 px-2">
              {/* Resumo Direto do Pacote */}
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-3">
                <div className="text-left min-w-0">
                  <div className="text-xs text-slate-400 font-medium">
                    Pedido <span className="font-mono text-purple-300">#{orderId}</span>
                  </div>
                  <div className="text-base font-bold text-white mt-0.5 truncate">
                    {packageItem.name}
                  </div>
                  <div className="text-xs text-slate-400 truncate font-mono">
                    {targetHandleDisplay}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs text-slate-400 font-medium">Valor</div>
                  <div className="text-xl font-extrabold text-emerald-400 font-mono tabular-nums">
                    R$ {formattedPrice}
                  </div>
                </div>
              </div>

              {/* Animated Spinner Icon */}
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/15 flex items-center justify-center">
                <div className="w-7 h-7 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
              </div>

              {/* Aviso Simples e Direto */}
              <div className="space-y-1.5 max-w-sm mx-auto">
                <h4 className="text-base font-bold text-white">
                  Link de pagamento gerado com valor exato!
                </h4>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Se a aba da InfinitePay não abriu automaticamente, clique no botão abaixo. Assim que o Pix for aprovado, seu pedido será enviado automaticamente.
                </p>
              </div>

              {/* Único Botão Limpo e Destacado */}
              <div className="pt-2 space-y-3">
                <a
                  href={hostedCheckoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-5 rounded-xl font-bold text-sm sm:text-base text-slate-950 bg-gradient-to-r from-emerald-400 via-teal-300 to-green-400 hover:from-emerald-300 hover:to-green-300 shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <span>Pagar R$ {formattedPrice} na InfinitePay</span>
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </a>

                <button
                  type="button"
                  onClick={() => setStep('form')}
                  className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer transition-colors"
                >
                  Voltar ou alterar dados
                </button>
              </div>
            </div>
          )}

          {/* ================= STEP 3: TELA DE SUCESSO MINIMALISTA ================= */}
          {step === 'success' && (
            <div className="space-y-6 text-center py-6 px-2">
              {/* Ícone de Check Verde */}
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
                <Check className="w-8 h-8 stroke-[3]" />
              </div>

              {/* Mensagem Limpa e Comemorativa */}
              <div className="space-y-2">
                <h4 className="text-2xl font-extrabold text-white">Pagamento Confirmado!</h4>
                <p className="text-sm font-semibold text-emerald-400">
                  Seu pedido #{orderId} já está sendo entregue.
                </p>
              </div>

              {/* Resumo Direto */}
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 text-left text-xs sm:text-sm space-y-2.5">
                <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                  <span className="text-slate-400">Pedido:</span>
                  <span className="font-bold text-white font-mono">#{orderId}</span>
                </div>
                <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                  <span className="text-slate-400">Pacote:</span>
                  <span className="font-bold text-white">{packageItem.name}</span>
                </div>
                <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                  <span className="text-slate-400">Valor Pago:</span>
                  <span className="font-extrabold text-emerald-400 font-mono tabular-nums">
                    R$ {formattedPrice}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Destino:</span>
                  <span className="font-bold text-purple-300 font-mono truncate max-w-[210px]">
                    {targetHandleDisplay}
                  </span>
                </div>
              </div>

              {/* Botões Limpos */}
              <div className="pt-2 space-y-2.5">
                <a
                  href={whatsappConfirmedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-xs sm:text-sm text-white bg-[#25D366] hover:bg-[#20ba59] shadow-md transition-all cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4 fill-white" />
                  <span>Acompanhar no WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2.5 text-xs font-semibold text-slate-400 hover:text-white rounded-xl bg-slate-900 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Concluir e Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
