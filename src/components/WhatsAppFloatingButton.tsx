import React, { useEffect, useRef, useState } from 'react';

// ============================================================================
// CONFIGURAÇÃO DO WHATSAPP DE SUPORTE
// Altere o número abaixo (formato internacional: DDI + DDD + número, só dígitos)
// Exemplo: 55 (Brasil) + 11 (DDD) + 999999999 -> '5511999999999'
// ============================================================================
export const WHATSAPP_NUMBER = '5541991945636';
export const WHATSAPP_MESSAGE = 'Olá! Vim pelo site Social Networks e preciso de suporte.';

const SHOW_DELAY_MS = 400;
const AUTO_HIDE_AFTER_MS = 5500;
const TOUCH_PEEK_MS = 4000;
const HOVER_CLOSE_DELAY_MS = 180;

export interface WhatsAppFloatingButtonProps {
  phoneNumber?: string;
  defaultMessage?: string;
}

export const WhatsAppFloatingButton: React.FC<WhatsAppFloatingButtonProps> = ({
  phoneNumber,
  defaultMessage,
}) => {
  const [showInitialBubble, setShowInitialBubble] = useState(false);
  const [isHoveredOrFocused, setIsHoveredOrFocused] = useState(false);
  const [showTouchPeek, setShowTouchPeek] = useState(false);

  const hoverCloseTimerRef = useRef<number | null>(null);
  const touchPeekTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const showTimer = window.setTimeout(() => {
      setShowInitialBubble(true);
    }, SHOW_DELAY_MS);

    const hideTimer = window.setTimeout(() => {
      setShowInitialBubble(false);
    }, SHOW_DELAY_MS + AUTO_HIDE_AFTER_MS);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
      if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
      if (touchPeekTimerRef.current) window.clearTimeout(touchPeekTimerRef.current);
    };
  }, []);

  const handleOpenHover = () => {
    if (hoverCloseTimerRef.current) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setIsHoveredOrFocused(true);
  };

  const handleScheduleCloseHover = () => {
    if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setIsHoveredOrFocused(false);
    }, HOVER_CLOSE_DELAY_MS);
  };

  const handleNearTouch = (e: React.TouchEvent<HTMLDivElement>) => {
    // Se o toque foi na borda próxima (não direto no link), exibe o balão temporariamente
    if (e.target === e.currentTarget) {
      setShowTouchPeek(true);
      if (touchPeekTimerRef.current) window.clearTimeout(touchPeekTimerRef.current);
      touchPeekTimerRef.current = window.setTimeout(() => {
        setShowTouchPeek(false);
      }, TOUCH_PEEK_MS);
    }
  };

  const sanitizedDigits = String(phoneNumber || '').replace(/\D/g, '');
  const activeNumber = sanitizedDigits.length >= 10 && sanitizedDigits.length <= 15
    ? sanitizedDigits
    : WHATSAPP_NUMBER;
  const activeMessage =
    typeof defaultMessage === 'string' && defaultMessage.trim()
      ? defaultMessage.trim()
      : WHATSAPP_MESSAGE;

  const isBubbleVisible = showInitialBubble || isHoveredOrFocused || showTouchPeek;
  const whatsappUrl = `https://wa.me/${activeNumber}?text=${encodeURIComponent(activeMessage)}`;

  return (
    <div
      className="fixed bottom-5 right-5 z-40 flex items-center gap-3 pointer-events-none"
      onFocus={handleOpenHover}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsHoveredOrFocused(false);
        }
      }}
    >
      {/* Balão temporário de boas-vindas ao lado esquerdo do botão */}
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={isBubbleVisible ? 0 : -1}
        aria-hidden={!isBubbleVisible}
        onMouseEnter={handleOpenHover}
        onMouseLeave={handleScheduleCloseHover}
        className={`relative px-3.5 py-2 rounded-xl bg-white text-slate-900 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 shadow-xl shadow-black/40 border border-slate-200 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090D16] ${
          isBubbleVisible
            ? 'opacity-100 translate-x-0 scale-100 pointer-events-auto'
            : 'opacity-0 translate-x-4 scale-95 pointer-events-none select-none'
        }`}
      >
        <span>Chamar suporte</span>
        <span
          aria-hidden="true"
          className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-3 bg-white rotate-45 rounded-[2px] border-t border-r border-slate-200"
        />
      </a>

      {/* Área de proximidade suave (hover/toque) ao redor do botão */}
      <div
        className="p-2 -m-2 pointer-events-auto"
        onMouseEnter={handleOpenHover}
        onMouseLeave={handleScheduleCloseHover}
        onTouchStart={handleNearTouch}
      >
        {/* Botão flutuante com logo oficial do WhatsApp */}
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chamar suporte no WhatsApp"
          title="Chamar suporte no WhatsApp"
          className="w-14 h-14 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] active:scale-95 text-white flex items-center justify-center shadow-lg shadow-[#25D366]/35 ring-1 ring-white/20 transition-[transform,background-color] duration-200 ease-out motion-reduce:transition-none hover:scale-105 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#090D16]"
        >
          <svg
            viewBox="0 0 32 32"
            width="28"
            height="28"
            fill="currentColor"
            aria-hidden="true"
            className="w-7 h-7"
          >
            <path d="M16.002 2.667C8.64 2.667 2.667 8.64 2.667 16c0 2.356.615 4.654 1.783 6.678L2.56 29.59l7.074-1.855A13.28 13.28 0 0 0 16.002 29.333c7.36 0 13.331-5.973 13.331-13.333S23.362 2.667 16.002 2.667zm0 24.412a11.05 11.05 0 0 1-5.636-1.544l-.404-.24-4.198 1.101 1.121-4.093-.263-.42A11.045 11.045 0 0 1 4.92 16c0-6.11 4.971-11.08 11.082-11.08 6.109 0 11.078 4.97 11.078 11.08 0 6.109-4.969 11.079-11.078 11.079zm6.077-8.299c-.333-.167-1.97-.972-2.275-1.083-.305-.111-.528-.167-.75.167-.222.333-.86 1.083-1.055 1.305-.194.222-.389.25-.722.083-.333-.167-1.406-.518-2.679-1.653-.99-.883-1.659-1.974-1.853-2.307-.194-.333-.021-.513.146-.68.15-.149.333-.389.5-.583.167-.194.222-.333.333-.555.111-.222.056-.417-.028-.583-.083-.167-.75-1.805-1.028-2.472-.27-.65-.546-.562-.75-.572a12.84 12.84 0 0 0-.639-.011c-.222 0-.583.083-.888.417-.305.333-1.166 1.139-1.166 2.777 0 1.639 1.194 3.222 1.36 3.444.167.222 2.35 3.588 5.693 5.032.795.343 1.416.548 1.9.701.798.254 1.525.218 2.099.132.64-.096 1.97-.805 2.248-1.583.278-.778.278-1.444.194-1.583-.083-.139-.305-.222-.638-.389z" />
          </svg>
        </a>
      </div>
    </div>
  );
};
