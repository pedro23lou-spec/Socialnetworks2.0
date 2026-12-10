import { StatusPagamento, StatusSmm } from '../types';

export interface StatusDisplayMeta {
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
  isFailure: boolean;
  reason?: string;
}

/**
 * Classifies an Up Mídias / SMM provider error message into a concise Portuguese cause tag.
 */
export function classifySmmErrorReason(mensagemErro?: string): string {
  const msg = String(mensagemErro || '').toLowerCase();
  if (!msg.trim()) return 'Recusado';

  if (
    msg.includes('fund') ||
    msg.includes('balance') ||
    msg.includes('saldo') ||
    msg.includes('insufic') ||
    msg.includes('not enough') ||
    msg.includes('credit')
  ) {
    return 'Sem Saldo';
  }

  if (
    msg.includes('api key') ||
    msg.includes('chave api') ||
    msg.includes('invalid key') ||
    msg.includes('incorrect key') ||
    msg.includes('unauthorized') ||
    msg.includes('forbidden') ||
    msg.includes('autentic')
  ) {
    return 'Chave API';
  }

  if (
    msg.includes('service') ||
    msg.includes('serviço') ||
    msg.includes('servico') ||
    msg.includes('disabled') ||
    msg.includes('maintenance') ||
    msg.includes('manutenção') ||
    msg.includes('indisponível') ||
    msg.includes('indisponivel')
  ) {
    return 'ID Inválido';
  }

  if (
    msg.includes('link') ||
    msg.includes('url') ||
    msg.includes('private') ||
    msg.includes('privad') ||
    msg.includes('bloquead') ||
    msg.includes('username') ||
    msg.includes('perfil')
  ) {
    return 'Link Inválido';
  }

  if (
    msg.includes('quantity') ||
    msg.includes('quantidade') ||
    msg.includes('minimum') ||
    msg.includes('maximum')
  ) {
    return 'Qtd. Inválida';
  }

  return 'Recusado';
}

/**
 * Independent display metadata for Payment Status (Pix / InfinitePay).
 */
export function getPaymentStatusMeta(status: StatusPagamento): StatusDisplayMeta {
  switch (status) {
    case 'Aprovado':
      return {
        label: 'Pix Aprovado',
        shortLabel: 'Pix Aprovado',
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40',
        dotClass: 'bg-emerald-400',
        isFailure: false,
      };
    case 'Recusado':
      return {
        label: 'Falha / Cancelado',
        shortLabel: 'Falha / Cancelado',
        badgeClass: 'bg-rose-500/15 text-rose-300 border border-rose-500/40',
        dotClass: 'bg-rose-400',
        isFailure: true,
      };
    case 'Pendente':
    default:
      return {
        label: 'Aguardando Pix',
        shortLabel: 'Aguardando Pix',
        badgeClass: 'bg-amber-500/15 text-amber-300 border border-amber-500/40',
        dotClass: 'bg-amber-400',
        isFailure: false,
      };
  }
}

/**
 * Independent display metadata for Supplier Status (Up Mídias / SMM).
 */
export function getSmmStatusMeta(
  status: StatusSmm,
  mensagemErro?: string
): StatusDisplayMeta {
  switch (status) {
    case 'Concluído':
      return {
        label: 'Concluído',
        shortLabel: 'Concluído',
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35',
        dotClass: 'bg-emerald-400',
        isFailure: false,
      };
    case 'Enviado':
    case 'Em progresso':
      return {
        label: 'Enviado / Em Andamento',
        shortLabel: 'Enviado / Em Andamento',
        badgeClass: 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35',
        dotClass: 'bg-cyan-400',
        isFailure: false,
      };
    case 'Parcial':
      return {
        label: 'Parcial',
        shortLabel: 'Parcial',
        badgeClass: 'bg-orange-500/15 text-orange-300 border border-orange-500/35',
        dotClass: 'bg-orange-400',
        isFailure: false,
      };
    case 'Erro':
    case 'Cancelado': {
      const reason = classifySmmErrorReason(mensagemErro);
      return {
        label: `Falha no Fornecedor (${reason})`,
        shortLabel: `Falha · ${reason}`,
        reason,
        badgeClass: 'bg-rose-500/15 text-rose-300 border border-rose-500/40',
        dotClass: 'bg-rose-400',
        isFailure: true,
      };
    }
    case 'Pendente':
    default:
      return {
        label: 'SMM Pendente',
        shortLabel: 'SMM Pendente',
        badgeClass: 'bg-slate-800/90 text-slate-300 border border-slate-700',
        dotClass: 'bg-slate-400',
        isFailure: false,
      };
  }
}

export function isSmmFailureStatus(status: StatusSmm): boolean {
  return status === 'Erro' || status === 'Cancelado';
}
