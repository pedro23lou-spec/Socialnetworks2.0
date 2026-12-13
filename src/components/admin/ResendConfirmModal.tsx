import React from 'react';
import { AlertTriangle, Send, X } from 'lucide-react';
import { Pedido } from '../../types';
import { getSmmStatusMeta } from '../../utils/orderStatusHelper';
import { safeDisplayText } from '../../utils/formatError';

interface ResendConfirmModalProps {
  order: Pedido | null;
  targetServiceId?: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const ResendConfirmModal: React.FC<ResendConfirmModalProps> = ({
  order,
  targetServiceId,
  isSubmitting = false,
  onClose,
  onConfirm,
}) => {
  if (!order) return null;

  const existingOrderId = safeDisplayText(
    order.order_id_fornecedor || order.smm_order_id || order.bump_smm_order_id,
    'anterior'
  );
  const smmMeta = getSmmStatusMeta(order.status_smm, order.mensagem_erro);
  const statusDetail = order.smm_order_status
    ? `${safeDisplayText(smmMeta.label, 'Pendente')} (${safeDisplayText(order.smm_order_status)})`
    : safeDisplayText(smmMeta.label, 'Pendente');

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resend-confirm-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
        onClick={isSubmitting ? undefined : onClose}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-md rounded-2xl bg-[#0E1322] border border-amber-500/40 p-6 shadow-2xl shadow-purple-950/50 text-slate-100 z-10 animate-in fade-in zoom-in-95 duration-150">
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          aria-label="Fechar"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3.5 mb-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 id="resend-confirm-title" className="text-lg font-bold text-white tracking-tight">
              Confirmar Reenvio Manual
            </h3>
            <p className="text-xs text-slate-400">
              Pedido #{safeDisplayText(order.id)} · {safeDisplayText(order.cliente_instagram, '@cliente')}
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-200 leading-relaxed mb-4">
          A ordem <span className="font-mono font-bold text-amber-300">#{existingOrderId}</span> já foi enviada
          anteriormente (status atual:{' '}
          <span className="font-semibold text-white">{statusDetail}</span>). Tem certeza que deseja
          reenviar um novo pedido para o fornecedor?
        </p>

        <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 text-xs text-slate-300 space-y-1 mb-6">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Pacote:</span>
            <span className="font-semibold text-white truncate">
              {safeDisplayText(order.pacote_nome, 'Pacote')}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">ID Serviço que será enviado:</span>
            <span className="font-mono font-bold text-purple-300">
              #{safeDisplayText(targetServiceId || order.service_id, '101')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700/80 transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-500 border border-purple-400/40 shadow-lg shadow-purple-950/50 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Send className={`w-4 h-4 ${isSubmitting ? 'animate-spin' : ''}`} />
            <span>{isSubmitting ? 'Reenviando...' : 'Sim, Reenviar Pedido'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
