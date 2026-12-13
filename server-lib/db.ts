import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_INFINITEPAY_HANDLE,
  DEFAULT_RAPIDAPI_HOST,
  DEFAULT_UPMIDIAS_API_URL,
  DEFAULT_WHATSAPP_MESSAGE,
  DEFAULT_WHATSAPP_NUMBER,
  formatServerError,
  normalizeRapidApiHostInput,
  sanitizeInfinitePayHandle,
  sanitizeInfinitePayKey,
  sanitizeWhatsappNumber,
} from './http.js';

export type CanonicalPaymentStatus = 'pending' | 'approved' | 'failed';
export type CanonicalSmmStatus =
  | 'pending'
  | 'sent'
  | 'in_progress'
  | 'completed'
  | 'partial'
  | 'canceled'
  | 'failed';

export type LegacyStatusPagamento = 'Pendente' | 'Aprovado' | 'Recusado';
export type LegacyStatusSmm =
  | 'Pendente'
  | 'Enviado'
  | 'Em progresso'
  | 'Concluído'
  | 'Parcial'
  | 'Cancelado'
  | 'Erro';

export type StorageDriver = 'postgres' | 'supabase' | 'local' | 'ephemeral';
export type SmmServiceIdType = 'internal' | 'provider';

export function normalizeSmmServiceIdType(raw: unknown): SmmServiceIdType | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().toLowerCase();
  if (clean === 'provider') return 'provider';
  if (clean === 'internal') return 'internal';
  return undefined;
}

export interface OrderRecord {
  id: string;
  chave_pedido: string;
  cliente_whatsapp: string;
  cliente_instagram: string;
  pacote_id: string;
  pacote_nome: string;
  pacote_categoria: 'seguidores' | 'curtidas' | 'views';
  quantidade: number;
  valor: number;
  service_id?: string;
  service_id_type?: SmmServiceIdType;
  // Canonical DB fields
  payment_status: CanonicalPaymentStatus;
  smm_status: CanonicalSmmStatus;
  smm_order_id?: string;
  smm_error?: string;
  // Legacy / UI-compatible Portuguese fields (always kept in sync)
  status_pagamento: LegacyStatusPagamento;
  status_smm: LegacyStatusSmm;
  order_id_fornecedor?: string;
  mensagem_erro?: string;
  // Provider telemetry & payment IDs
  smm_order_status?: string;
  smm_start_count?: string | number;
  smm_remains?: string | number;
  smm_last_checked?: string;
  smm_response_log?: string;
  pix_end_to_end_id?: string;
  checkout_id?: string;
  transaction_id?: string;
  checkout_url?: string;
  selected_posts?: Array<{
    url: string;
    quantity: number;
    thumbnail?: string;
    is_video?: boolean;
  }>;
  initial_followers?: number;
  bump_enabled?: boolean;
  bump_type?: 'curtidas' | 'views';
  bump_quantity?: number;
  bump_price?: number;
  bump_service_id?: string;
  bump_targets?: Array<{
    url: string;
    quantity: number;
    thumbnail?: string;
    is_video?: boolean;
  }>;
  bump_smm_order_id?: string;
  data_hora: string;
  updated_at?: string;
}

export interface PersistedPackageBump {
  enabled: boolean;
  type: 'curtidas' | 'views';
  quantity: number;
  price: number;
  serviceId?: string;
  serviceIdType?: SmmServiceIdType;
}

export interface PersistedPackageItem {
  id: string;
  category: 'seguidores' | 'curtidas' | 'views';
  name: string;
  quantity: number;
  price: number;
  originalPrice?: number;
  highlightTag?: string;
  deliveryTime: string;
  features: string[];
  serviceId?: string;
  serviceIdType?: SmmServiceIdType;
  minPerPost?: number;
  bump?: PersistedPackageBump;
  sortOrder?: number;
  active: boolean;
  createdAt: number;
}

export interface PersistedSettings {
  smm: {
    apiUrl: string;
    apiKey: string;
    serviceIdType: SmmServiceIdType;
    enabled: boolean;
    balance: string;
    currency: string;
    lastTestedAt?: number;
  };
  infinitepay: {
    merchantName: string;
    handle: string;
    pixKey: string;
    pixKeyType: 'cnpj' | 'cpf' | 'email' | 'phone' | 'random';
    apiKey: string;
    webhookSecret: string;
    paymentLinkUrl: string;
    checkoutMode: 'modal_qr' | 'payment_link';
    autoVerifyEnabled: boolean;
    autoVerifySeconds: number;
    enabled: boolean;
  };
  whatsapp: {
    number: string;
    message: string;
  };
  instagramCheck: {
    enabled: boolean;
    apiHost: string;
    apiKey: string;
    lastTestedAt?: number;
  };
  packages?: PersistedPackageItem[];
  updatedAt: string;
}

export interface StoredAdminCredRow {
  username: string;
  salt: string;
  hash: string;
  algorithm: 'scrypt' | 'PBKDF2-SHA256';
  iterations?: number;
  updatedAt: string;
}

// ==========================================
// STATUS MAPPERS (Dual Format Sync)
// ==========================================

export function toCanonicalPaymentStatus(raw: unknown): CanonicalPaymentStatus {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'approved' || s === 'aprovado' || s === 'paid' || s === 'completed') {
    return 'approved';
  }
  if (
    s === 'failed' ||
    s === 'recusado' ||
    s === 'canceled' ||
    s === 'cancelled' ||
    s === 'refused' ||
    s === 'expired'
  ) {
    return 'failed';
  }
  return 'pending';
}

export function toLegacyPaymentStatus(status: CanonicalPaymentStatus): LegacyStatusPagamento {
  if (status === 'approved') return 'Aprovado';
  if (status === 'failed') return 'Recusado';
  return 'Pendente';
}

export function toCanonicalSmmStatus(raw: unknown): CanonicalSmmStatus {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'completed' || s === 'concluído' || s === 'concluido') return 'completed';
  if (s === 'in_progress' || s === 'in progress' || s === 'em progresso' || s === 'processing') {
    return 'in_progress';
  }
  if (s === 'sent' || s === 'enviado') return 'sent';
  if (s === 'partial' || s === 'parcial') return 'partial';
  if (s === 'canceled' || s === 'cancelled' || s === 'cancelado' || s === 'refunded') {
    return 'canceled';
  }
  if (s === 'failed' || s === 'erro' || s === 'error') return 'failed';
  return 'pending';
}

export function toLegacySmmStatus(status: CanonicalSmmStatus): LegacyStatusSmm {
  switch (status) {
    case 'completed':
      return 'Concluído';
    case 'in_progress':
      return 'Em progresso';
    case 'sent':
      return 'Enviado';
    case 'partial':
      return 'Parcial';
    case 'canceled':
      return 'Cancelado';
    case 'failed':
      return 'Erro';
    case 'pending':
    default:
      return 'Pendente';
  }
}

export function normalizeOrderRecord(input: any): OrderRecord {
  const id = String(input?.id || `INF-${Math.floor(100000 + Math.random() * 900000)}`)
    .trim()
    .slice(0, 80);

  const paymentStatus = toCanonicalPaymentStatus(
    input?.payment_status !== undefined ? input.payment_status : input?.status_pagamento
  );
  const smmStatus = toCanonicalSmmStatus(
    input?.smm_status !== undefined ? input.smm_status : input?.status_smm
  );

  const rawSmmOrderId =
    input?.smm_order_id !== undefined && input.smm_order_id !== null
      ? input.smm_order_id
      : input?.order_id_fornecedor;
  const smmOrderId =
    rawSmmOrderId !== undefined && rawSmmOrderId !== null && String(rawSmmOrderId).trim() !== ''
      ? String(rawSmmOrderId).trim().slice(0, 500)
      : undefined;

  const rawError =
    input?.smm_error !== undefined ? input.smm_error : input?.mensagem_erro;
  const formattedRawError =
    rawError !== undefined && rawError !== null && rawError !== ''
      ? formatServerError(rawError, '')
      : '';
  const smmError =
    formattedRawError.length > 0 ? formattedRawError.slice(0, 1000) : undefined;

  const categoria =
    input?.pacote_categoria === 'curtidas' || input?.pacote_categoria === 'views'
      ? input.pacote_categoria
      : 'seguidores';

  const serviceIdRaw = input?.service_id ?? input?.serviceId;
  const serviceId =
    serviceIdRaw !== undefined && serviceIdRaw !== null && String(serviceIdRaw).trim() !== ''
      ? String(serviceIdRaw).trim().slice(0, 32)
      : undefined;
  const serviceIdType = normalizeSmmServiceIdType(input?.service_id_type ?? input?.serviceIdType);

  const sanitizePostSplitArray = (rawArr: unknown) =>
    Array.isArray(rawArr)
      ? rawArr
          .filter((item): item is Record<string, any> => Boolean(item && typeof item === 'object'))
          .map((item) => {
            const url = typeof item.url === 'string' ? item.url.trim().slice(0, 500) : '';
            const qty = Math.round(Number(item.quantity));
            if (!url || !Number.isFinite(qty) || qty <= 0) return null;
            return {
              url,
              quantity: qty,
              ...(typeof item.thumbnail === 'string' && item.thumbnail.trim()
                ? { thumbnail: item.thumbnail.trim().slice(0, 1000) }
                : {}),
              ...(item.is_video !== undefined ? { is_video: Boolean(item.is_video) } : {}),
            };
          })
          .filter(
            (
              item
            ): item is { url: string; quantity: number; thumbnail?: string; is_video?: boolean } =>
              item !== null
          )
          .slice(0, 50)
      : undefined;

  const selectedPosts = sanitizePostSplitArray(input?.selected_posts);
  const bumpTargets = sanitizePostSplitArray(input?.bump_targets);
  const bumpEnabled = input?.bump_enabled === true;
  const bumpType: 'curtidas' | 'views' | undefined =
    input?.bump_type === 'views'
      ? 'views'
      : input?.bump_type === 'curtidas'
      ? 'curtidas'
      : bumpEnabled
      ? 'curtidas'
      : undefined;
  const parsedBumpQty = Math.round(Number(input?.bump_quantity));
  const bumpQuantity =
    Number.isFinite(parsedBumpQty) && parsedBumpQty > 0 && parsedBumpQty <= 10_000_000
      ? parsedBumpQty
      : undefined;
  const parsedBumpPrice = Number(input?.bump_price);
  const bumpPrice =
    Number.isFinite(parsedBumpPrice) && parsedBumpPrice >= 0 && parsedBumpPrice <= 100_000
      ? Number(parsedBumpPrice.toFixed(2))
      : undefined;
  const bumpServiceRaw = input?.bump_service_id;
  const bumpServiceId =
    bumpServiceRaw !== undefined && bumpServiceRaw !== null && String(bumpServiceRaw).trim() !== ''
      ? String(bumpServiceRaw).trim().slice(0, 32)
      : undefined;
  const bumpSmmOrderRaw = input?.bump_smm_order_id;
  const bumpSmmOrderId =
    bumpSmmOrderRaw !== undefined &&
    bumpSmmOrderRaw !== null &&
    String(bumpSmmOrderRaw).trim() !== ''
      ? String(bumpSmmOrderRaw).trim().slice(0, 500)
      : undefined;

  const rawInitialFollowers = input?.initial_followers;
  const parsedInitialFollowers =
    rawInitialFollowers !== undefined && rawInitialFollowers !== null && rawInitialFollowers !== ''
      ? Math.round(Number(rawInitialFollowers))
      : NaN;
  const initialFollowers =
    Number.isFinite(parsedInitialFollowers) &&
    parsedInitialFollowers >= 0 &&
    parsedInitialFollowers <= 2_000_000_000
      ? parsedInitialFollowers
      : undefined;

  const record: OrderRecord = {
    id,
    chave_pedido: String(input?.chave_pedido || `KEY-${id}-AUTO`).trim().slice(0, 128),
    cliente_whatsapp: String(input?.cliente_whatsapp || 'Não informado').trim().slice(0, 48),
    cliente_instagram: String(input?.cliente_instagram || '@cliente').trim().slice(0, 500),
    pacote_id: String(input?.pacote_id || 'pkg-default').trim().slice(0, 64),
    pacote_nome: String(input?.pacote_nome || 'Pacote de Engajamento').trim().slice(0, 200),
    pacote_categoria: categoria,
    quantidade: Math.max(0, Math.round(Number(input?.quantidade) || 0)),
    valor: Math.max(0, Number((Number(input?.valor) || 0).toFixed(2))),
    service_id: serviceId,
    ...(serviceIdType ? { service_id_type: serviceIdType } : {}),
    payment_status: paymentStatus,
    smm_status: smmStatus,
    smm_order_id: smmOrderId,
    smm_error: smmError,
    status_pagamento: toLegacyPaymentStatus(paymentStatus),
    status_smm: toLegacySmmStatus(smmStatus),
    order_id_fornecedor: smmOrderId,
    mensagem_erro: smmError,
    smm_order_status: input?.smm_order_status ? String(input.smm_order_status).slice(0, 64) : undefined,
    smm_start_count:
      input?.smm_start_count !== undefined && input?.smm_start_count !== null && input?.smm_start_count !== ''
        ? input.smm_start_count
        : undefined,
    smm_remains:
      input?.smm_remains !== undefined && input?.smm_remains !== null && input?.smm_remains !== ''
        ? input.smm_remains
        : undefined,
    smm_last_checked: input?.smm_last_checked ? String(input.smm_last_checked).slice(0, 64) : undefined,
    smm_response_log: input?.smm_response_log ? String(input.smm_response_log).slice(0, 4000) : undefined,
    pix_end_to_end_id: input?.pix_end_to_end_id ? String(input.pix_end_to_end_id).slice(0, 128) : undefined,
    checkout_id: input?.checkout_id ? String(input.checkout_id).slice(0, 128) : undefined,
    transaction_id: input?.transaction_id ? String(input.transaction_id).slice(0, 128) : undefined,
    checkout_url: input?.checkout_url ? String(input.checkout_url).slice(0, 2048) : undefined,
    ...(selectedPosts && selectedPosts.length > 0 ? { selected_posts: selectedPosts } : {}),
    ...(initialFollowers !== undefined ? { initial_followers: initialFollowers } : {}),
    ...(bumpEnabled ? { bump_enabled: true } : {}),
    ...(bumpType ? { bump_type: bumpType } : {}),
    ...(bumpQuantity !== undefined ? { bump_quantity: bumpQuantity } : {}),
    ...(bumpPrice !== undefined ? { bump_price: bumpPrice } : {}),
    ...(bumpServiceId ? { bump_service_id: bumpServiceId } : {}),
    ...(bumpTargets && bumpTargets.length > 0 ? { bump_targets: bumpTargets } : {}),
    ...(bumpSmmOrderId ? { bump_smm_order_id: bumpSmmOrderId } : {}),
    data_hora: String(input?.data_hora || new Date().toLocaleString('pt-BR')).slice(0, 64),
    updated_at: String(input?.updated_at || new Date().toISOString()),
  };

  return record;
}

export function getDefaultSettings(): PersistedSettings {
  return {
    smm: {
      apiUrl: String(process.env.UPMIDIAS_API_URL || DEFAULT_UPMIDIAS_API_URL).trim() || DEFAULT_UPMIDIAS_API_URL,
      apiKey: String(process.env.UPMIDIAS_API_KEY || '').trim(),
      serviceIdType: normalizeSmmServiceIdType(process.env.UPMIDIAS_SERVICE_ID_TYPE) || 'internal',
      enabled: true,
      balance: '0.00',
      currency: 'BRL',
    },
    infinitepay: {
      merchantName: 'Social Networks',
      handle: sanitizeInfinitePayHandle(process.env.INFINITEPAY_HANDLE, DEFAULT_INFINITEPAY_HANDLE),
      pixKey: '45.123.456/0001-90',
      pixKeyType: 'cnpj',
      apiKey: sanitizeInfinitePayKey(process.env.INFINITEPAY_API_KEY || ''),
      webhookSecret: sanitizeInfinitePayKey(process.env.INFINITEPAY_WEBHOOK_SECRET || ''),
      paymentLinkUrl: '',
      checkoutMode: 'payment_link',
      autoVerifyEnabled: true,
      autoVerifySeconds: 12,
      enabled: true,
    },
    whatsapp: {
      number: sanitizeWhatsappNumber(process.env.WHATSAPP_SUPPORT_NUMBER, DEFAULT_WHATSAPP_NUMBER),
      message:
        String(process.env.WHATSAPP_SUPPORT_MESSAGE || DEFAULT_WHATSAPP_MESSAGE).trim() ||
        DEFAULT_WHATSAPP_MESSAGE,
    },
    instagramCheck: {
      enabled: true,
      apiHost:
        normalizeRapidApiHostInput(process.env.RAPIDAPI_HOST) || DEFAULT_RAPIDAPI_HOST,
      apiKey: String(process.env.RAPIDAPI_KEY || '').trim(),
    },
    updatedAt: new Date().toISOString(),
  };
}

const DEFAULT_SEED_PACKAGES: PersistedPackageItem[] = [
  {
    id: 'seg-500',
    name: '500 Seguidores Brasileiros',
    category: 'seguidores',
    quantity: 500,
    price: 19.9,
    originalPrice: 34.9,
    highlightTag: 'Mais Vendido',
    deliveryTime: '5 a 15 minutos',
    active: true,
    serviceId: '101',
    features: [
      'Perfis Reais & Brasileiros',
      'Início Automático em Minutos',
      'Sem necessidade de senha',
      'Garantia de reposição 30 dias',
    ],
    createdAt: 1710000000000,
  },
  {
    id: 'seg-1000',
    name: '1.000 Seguidores VIP',
    category: 'seguidores',
    quantity: 1000,
    price: 34.9,
    originalPrice: 59.9,
    highlightTag: 'Promoção',
    deliveryTime: '10 a 25 minutos',
    active: true,
    serviceId: '102',
    features: [
      'Alta retenção e qualidade VIP',
      'Não precisa informar senha',
      'Reposição automática 30 dias',
      'Suporte prioritário via WhatsApp',
    ],
    createdAt: 1710000001000,
  },
  {
    id: 'seg-2500',
    name: '2.500 Seguidores Premium',
    category: 'seguidores',
    quantity: 2500,
    price: 79.9,
    originalPrice: 129.9,
    highlightTag: 'Super Desconto',
    deliveryTime: '20 a 45 minutos',
    active: true,
    serviceId: '103',
    features: [
      'Perfis brasileiros ativos',
      'Entrega segura e gradual',
      'Gera autoridade instantânea',
      'Garantia blindada 30 dias',
    ],
    createdAt: 1710000002000,
  },
  {
    id: 'seg-5000',
    name: '5.000 Seguidores Turbo',
    category: 'seguidores',
    quantity: 5000,
    price: 149.9,
    originalPrice: 249.9,
    highlightTag: 'Mais Popular',
    deliveryTime: '1 a 3 horas',
    active: true,
    serviceId: '104',
    features: [
      'Impulso massivo de credibilidade',
      'Entrega cadenciada e natural',
      'Reposição garantida',
      'Atendimento VIP exclusivo',
    ],
    createdAt: 1710000003000,
  },
  {
    id: 'curt-500',
    name: '500 Curtidas Reais',
    category: 'curtidas',
    quantity: 500,
    price: 9.9,
    originalPrice: 16.9,
    highlightTag: 'Entrega Rápida',
    deliveryTime: '3 a 8 minutos',
    active: true,
    serviceId: '201',
    minPerPost: 50,
    features: [
      'Válido para fotos ou Reels',
      'Perfis reais com fotos',
      'Início imediato após Pix',
      'Pode dividir em até 2 posts',
    ],
    createdAt: 1710000004000,
  },
  {
    id: 'curt-1000',
    name: '1.000 Curtidas Reais',
    category: 'curtidas',
    quantity: 1000,
    price: 14.9,
    originalPrice: 24.9,
    highlightTag: 'Mais Vendido',
    deliveryTime: '5 a 12 minutos',
    active: true,
    serviceId: '202',
    minPerPost: 50,
    features: [
      'Impulsiona engajamento no algoritmo',
      'Perfis brasileiros autênticos',
      'Início automático 24h',
      'Pode dividir em até 3 posts',
    ],
    createdAt: 1710000005000,
  },
  {
    id: 'curt-2500',
    name: '2.500 Curtidas VIP',
    category: 'curtidas',
    quantity: 2500,
    price: 29.9,
    originalPrice: 49.9,
    highlightTag: 'Promoção',
    deliveryTime: '10 a 20 minutos',
    active: true,
    serviceId: '203',
    minPerPost: 50,
    features: [
      'Perfeito para fotos de lançamentos',
      'Alta visibilidade na aba Explorar',
      'Não precisa de senha',
      'Divisão em até 5 posts',
    ],
    createdAt: 1710000006000,
  },
  {
    id: 'curt-5000',
    name: '5.000 Curtidas Bombásticas',
    category: 'curtidas',
    quantity: 5000,
    price: 49.9,
    originalPrice: 89.9,
    highlightTag: 'Super Desconto',
    deliveryTime: '15 a 35 minutos',
    active: true,
    serviceId: '204',
    minPerPost: 50,
    features: [
      'Gera efeito manada no seu perfil',
      'Entrega segura e acelerada',
      'Garantia e reposição total',
      'Divisão em até 10 publicações',
    ],
    createdAt: 1710000007000,
  },
  {
    id: 'views-1000',
    name: '1.000 Views em Reels',
    category: 'views',
    quantity: 1000,
    price: 4.9,
    originalPrice: 9.9,
    highlightTag: 'Super Econômico',
    deliveryTime: '2 a 5 minutos',
    active: true,
    serviceId: '301',
    minPerPost: 100,
    features: [
      'Entrega ultra rápida em minutos',
      'Basta colar o link do Reel/Vídeo',
      'Ajuda a impulsionar para o feed',
      '100% seguro sem senha',
    ],
    createdAt: 1710000008000,
  },
  {
    id: 'views-5000',
    name: '5.000 Views em Reels',
    category: 'views',
    quantity: 5000,
    price: 12.9,
    originalPrice: 22.9,
    highlightTag: 'Mais Vendido',
    deliveryTime: '3 a 8 minutos',
    active: true,
    serviceId: '302',
    minPerPost: 100,
    features: [
      'Aumenta o alcance orgânico',
      'Entrega 100% natural',
      'Basta enviar o link do Reel',
      'Melhora métrica de engajamento',
    ],
    createdAt: 1710000009000,
  },
  {
    id: 'views-10000',
    name: '10.000 Views Virais',
    category: 'views',
    quantity: 10000,
    price: 19.9,
    originalPrice: 34.9,
    highlightTag: 'Viralize Agora',
    deliveryTime: '5 a 15 minutos',
    active: true,
    serviceId: '303',
    minPerPost: 100,
    features: [
      'Ativa o algoritmo de recomendação',
      'Visualizações de alta retenção',
      'Ideal para vídeos comerciais e trends',
      'Início imediato pós-Pix',
    ],
    createdAt: 1710000010000,
  },
  {
    id: 'views-25000',
    name: '25.000 Views Turbo',
    category: 'views',
    quantity: 25000,
    price: 39.9,
    originalPrice: 69.9,
    highlightTag: 'Promoção',
    deliveryTime: '10 a 25 minutos',
    active: true,
    serviceId: '304',
    minPerPost: 100,
    features: [
      'Efeito viral imediato no seu vídeo',
      'Alta retenção e visualização completa',
      'Perfeito para influenciadores',
      'Garantia de entrega 100%',
    ],
    createdAt: 1710000011000,
  },
];

function mapDbPackageRow(row: any): PersistedPackageItem | null {
  if (!row || typeof row !== 'object') return null;
  const orig = row.original_price ?? row.originalPrice;
  const minPerPost = row.min_per_post ?? row.minPerPost;
  const created = row.created_at ?? row.createdAt;
  const rawBump = row.bump_config ?? row.bump;
  const rawSortOrder = row.sort_order ?? row.sortOrder;
  const sanitized = sanitizePackagesList([
    {
      id: row.id,
      category: row.category,
      name: row.name,
      quantity: row.quantity,
      price: row.price,
      ...(orig !== undefined && orig !== null ? { originalPrice: Number(orig) } : {}),
      ...(row.highlight_tag ?? row.highlightTag
        ? { highlightTag: row.highlight_tag ?? row.highlightTag }
        : {}),
      deliveryTime: row.delivery_time ?? row.deliveryTime,
      features: Array.isArray(row.features) ? row.features : [],
      ...(row.service_id ?? row.serviceId
        ? { serviceId: row.service_id ?? row.serviceId }
        : {}),
      ...(normalizeSmmServiceIdType(row.service_id_type ?? row.serviceIdType)
        ? { serviceIdType: normalizeSmmServiceIdType(row.service_id_type ?? row.serviceIdType) }
        : {}),
      ...(minPerPost !== undefined && minPerPost !== null
        ? { minPerPost: Number(minPerPost) }
        : {}),
      ...(rawBump && typeof rawBump === 'object' ? { bump: rawBump } : {}),
      ...(rawSortOrder !== undefined && rawSortOrder !== null
        ? { sortOrder: Number(rawSortOrder) }
        : {}),
      active: row.active !== false,
      createdAt: created !== undefined && created !== null ? Number(created) : Date.now(),
    },
  ]);
  return sanitized?.[0] ?? null;
}

async function seedPackagesIfEmpty(pool: Pool): Promise<void> {
  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM packages`);
  const existingCount = Number(countRes.rows[0]?.total ?? 0);
  if (existingCount !== 0) {
    return;
  }

  let initialList: PersistedPackageItem[] = DEFAULT_SEED_PACKAGES;
  try {
    const legacySettings = await pool.query(
      `SELECT packages_config FROM app_settings WHERE id = 'primary' LIMIT 1`
    );
    const savedCustom = sanitizePackagesList(legacySettings.rows[0]?.packages_config);
    if (savedCustom && savedCustom.length > 0) {
      initialList = savedCustom;
    }
  } catch {
    // Use default seed if app_settings has no legacy packages
  }

  for (let idx = 0; idx < initialList.length; idx += 1) {
    const pkg = initialList[idx];
    const resolvedSort =
      typeof pkg.sortOrder === 'number' && Number.isFinite(pkg.sortOrder)
        ? Math.round(pkg.sortOrder)
        : idx + 1;
    await pool.query(
      `INSERT INTO packages (
         id, category, name, quantity, price, original_price, highlight_tag,
         delivery_time, features, service_id, min_per_post, active, created_at, sort_order
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14)
       ON CONFLICT (id) DO NOTHING`,
      [
        pkg.id,
        pkg.category,
        pkg.name,
        pkg.quantity,
        pkg.price,
        pkg.originalPrice ?? null,
        pkg.highlightTag ?? null,
        pkg.deliveryTime,
        JSON.stringify(pkg.features || []),
        pkg.serviceId ?? null,
        pkg.minPerPost ?? null,
        pkg.active !== false,
        pkg.createdAt,
        resolvedSort,
      ]
    );
  }
}

// ==========================================
// DRIVER DETECTION & CONNECTION POOLING
// ==========================================

function getPostgresConnectionString(): string {
  return String(
    process.env.POSTGRES_URL ||
      process.env.DATABASE_URL ||
      process.env.POSTGRES_PRISMA_URL ||
      process.env.POSTGRES_URL_NON_POOLING ||
      process.env.NEON_DATABASE_URL ||
      ''
  ).trim();
}

function getSupabaseServerConfig(): { url: string; key: string } | null {
  const url = String(
    process.env.SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      ''
  ).trim();
  const key = String(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      ''
  ).trim();
  if (!url || !key) return null;
  return { url, key };
}

export function getActiveStorageDriver(): StorageDriver {
  if (getPostgresConnectionString()) return 'postgres';
  if (getSupabaseServerConfig()) return 'supabase';
  return process.env.VERCEL ? 'ephemeral' : 'local';
}

const globalForDb = globalThis as unknown as {
  __snPgPool?: Pool;
  __snPgSchemaReady?: Promise<void>;
  __snSupabaseClient?: SupabaseClient;
};

function sanitizePostgresConnectionString(rawConnStr: string): {
  connectionString: string;
  isLocalOrDisabled: boolean;
} {
  const lower = rawConnStr.toLowerCase();
  const isLocalOrDisabled =
    lower.includes('localhost') ||
    lower.includes('127.0.0.1') ||
    lower.includes('sslmode=disable');

  const sslParamsToStrip = [
    'sslmode',
    'ssl',
    'uselibpqcompat',
    'sslcert',
    'sslkey',
    'sslrootcert',
  ];

  try {
    const parsed = new URL(rawConnStr);
    for (const key of sslParamsToStrip) {
      parsed.searchParams.delete(key);
    }
    return {
      connectionString: parsed.toString(),
      isLocalOrDisabled,
    };
  } catch {
    const [base, query = ''] = rawConnStr.split('?');
    if (!query) {
      return { connectionString: rawConnStr, isLocalOrDisabled };
    }
    const kept = query.split('&').filter((pair) => {
      const paramKey = pair.split('=')[0].trim().toLowerCase();
      return Boolean(paramKey) && !sslParamsToStrip.includes(paramKey);
    });
    return {
      connectionString: kept.length > 0 ? `${base}?${kept.join('&')}` : base,
      isLocalOrDisabled,
    };
  }
}

export function getPgPool(): Pool | null {
  const connStr = getPostgresConnectionString();
  if (!connStr) return null;
  if (!globalForDb.__snPgPool) {
    try {
      const { connectionString, isLocalOrDisabled } = sanitizePostgresConnectionString(connStr);
      const pool = new Pool({
        connectionString,
        max: 5,
        idleTimeoutMillis: 15_000,
        connectionTimeoutMillis: 4_500,
        query_timeout: 5_000,
        ssl: isLocalOrDisabled ? false : { rejectUnauthorized: false },
      });
      pool.on('error', (err) => {
        console.warn('[Storage] PG pool idle client error:', formatServerError(err));
      });
      globalForDb.__snPgPool = pool;
    } catch (err) {
      console.warn('[Storage] Invalid Postgres config, falling back:', formatServerError(err));
      return null;
    }
  }
  return globalForDb.__snPgPool;
}

async function ensurePgSchema(pool: Pool): Promise<void> {
  if (!globalForDb.__snPgSchemaReady) {
    globalForDb.__snPgSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS orders (
          id VARCHAR(80) PRIMARY KEY,
          chave_pedido VARCHAR(128) NOT NULL,
          cliente_whatsapp VARCHAR(48) NOT NULL DEFAULT 'Não informado',
          cliente_instagram TEXT NOT NULL,
          pacote_id VARCHAR(64) NOT NULL DEFAULT 'pkg-default',
          pacote_nome VARCHAR(200) NOT NULL,
          pacote_categoria VARCHAR(32) NOT NULL DEFAULT 'seguidores',
          quantidade INTEGER NOT NULL DEFAULT 0,
          valor NUMERIC(10, 2) NOT NULL DEFAULT 0,
          service_id VARCHAR(32),
          payment_status VARCHAR(24) NOT NULL DEFAULT 'pending',
          smm_status VARCHAR(24) NOT NULL DEFAULT 'pending',
          smm_order_id TEXT,
          smm_order_status VARCHAR(64),
          smm_start_count VARCHAR(64),
          smm_remains VARCHAR(64),
          smm_last_checked VARCHAR(64),
          smm_error TEXT,
          smm_response_log TEXT,
          pix_end_to_end_id VARCHAR(128),
          checkout_id VARCHAR(128),
          transaction_id VARCHAR(128),
          checkout_url TEXT,
          selected_posts JSONB DEFAULT NULL,
          initial_followers INTEGER DEFAULT NULL,
          bump_enabled BOOLEAN NOT NULL DEFAULT FALSE,
          bump_type VARCHAR(32),
          bump_quantity INTEGER,
          bump_price NUMERIC(10, 2),
          bump_service_id VARCHAR(32),
          bump_targets JSONB DEFAULT NULL,
          bump_smm_order_id TEXT,
          data_hora VARCHAR(64) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS selected_posts JSONB DEFAULT NULL;
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS initial_followers INTEGER DEFAULT NULL;
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS bump_enabled BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS bump_type VARCHAR(32);
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS bump_quantity INTEGER;
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS bump_price NUMERIC(10, 2);
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS bump_service_id VARCHAR(32);
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS bump_targets JSONB DEFAULT NULL;
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS bump_smm_order_id TEXT;
      `);
      await pool.query(`
        ALTER TABLE orders
        ALTER COLUMN smm_order_id TYPE TEXT;
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_orders_statuses ON orders (payment_status, smm_status);
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS app_settings (
          id VARCHAR(32) PRIMARY KEY DEFAULT 'primary',
          smm_api_url VARCHAR(300) NOT NULL DEFAULT 'https://upmidiass.net/api/v2',
          smm_api_key TEXT NOT NULL DEFAULT '',
          smm_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          smm_balance VARCHAR(40) NOT NULL DEFAULT '0.00',
          smm_currency VARCHAR(12) NOT NULL DEFAULT 'BRL',
          smm_last_tested_at BIGINT,
          infinitepay_config JSONB NOT NULL DEFAULT '{}'::jsonb,
          whatsapp_number VARCHAR(24) NOT NULL DEFAULT '5541991945636',
          whatsapp_message TEXT NOT NULL DEFAULT 'Olá! Vim pelo site Social Networks e preciso de suporte.',
          admin_config JSONB NOT NULL DEFAULT '{}'::jsonb,
          instagram_check_config JSONB NOT NULL DEFAULT '{}'::jsonb,
          packages_config JSONB DEFAULT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        ALTER TABLE app_settings
        ADD COLUMN IF NOT EXISTS admin_config JSONB NOT NULL DEFAULT '{}'::jsonb;
      `);
      await pool.query(`
        ALTER TABLE app_settings
        ADD COLUMN IF NOT EXISTS instagram_check_config JSONB NOT NULL DEFAULT '{}'::jsonb;
      `);
      await pool.query(`
        ALTER TABLE app_settings
        ADD COLUMN IF NOT EXISTS packages_config JSONB DEFAULT NULL;
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS packages (
          id VARCHAR(120) PRIMARY KEY,
          category VARCHAR(32) NOT NULL DEFAULT 'seguidores',
          name VARCHAR(160) NOT NULL,
          quantity INTEGER NOT NULL,
          price NUMERIC(10, 2) NOT NULL,
          original_price NUMERIC(10, 2),
          highlight_tag VARCHAR(60),
          delivery_time VARCHAR(80) NOT NULL DEFAULT '5 a 15 minutos',
          features JSONB NOT NULL DEFAULT '[]'::jsonb,
          service_id VARCHAR(32),
          min_per_post INTEGER,
          bump_config JSONB DEFAULT NULL,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at BIGINT NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 100,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS service_id_type VARCHAR(16) DEFAULT NULL;
      `);
      await pool.query(`
        ALTER TABLE app_settings
        ADD COLUMN IF NOT EXISTS smm_service_id_type VARCHAR(16) DEFAULT 'internal';
      `);
      await pool.query(`
        ALTER TABLE packages
        ADD COLUMN IF NOT EXISTS bump_config JSONB DEFAULT NULL;
      `);
      await pool.query(`
        ALTER TABLE packages
        ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 100;
      `);
      await pool.query(`
        ALTER TABLE packages
        ADD COLUMN IF NOT EXISTS service_id_type VARCHAR(16) DEFAULT NULL;
      `);
      await seedPackagesIfEmpty(pool);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS admin_credentials (
          id VARCHAR(32) PRIMARY KEY DEFAULT 'primary',
          username VARCHAR(64) NOT NULL,
          password_salt VARCHAR(128) NOT NULL,
          password_hash VARCHAR(256) NOT NULL,
          algorithm VARCHAR(32) NOT NULL DEFAULT 'scrypt',
          iterations INTEGER,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    })().catch((err) => {
      globalForDb.__snPgSchemaReady = undefined;
      throw err;
    });
  }
  await globalForDb.__snPgSchemaReady;
}

function getSupabaseServerClient(): SupabaseClient | null {
  const cfg = getSupabaseServerConfig();
  if (!cfg) return null;
  if (!globalForDb.__snSupabaseClient) {
    try {
      globalForDb.__snSupabaseClient = createClient(cfg.url, cfg.key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    } catch (err) {
      console.warn('[Storage] Invalid Supabase config, falling back:', formatServerError(err));
      return null;
    }
  }
  return globalForDb.__snSupabaseClient;
}

// ==========================================
// LOCAL / EPHEMERAL JSON FALLBACK HELPERS
// ==========================================

function resolveJsonFilePath(filename: string): string {
  const baseDir = process.env.VERCEL ? '/tmp' : process.cwd();
  const safeName = path.basename(filename);
  const fullPath = path.resolve(baseDir, safeName);
  const normalizedBase = path.resolve(baseDir);
  if (!fullPath.startsWith(normalizedBase + path.sep) && fullPath !== normalizedBase) {
    throw new Error('Invalid storage file path');
  }
  return fullPath;
}

function readLocalJson<T>(filename: string, fallback: T): T {
  try {
    const filePath = resolveJsonFilePath(filename);
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson(filename: string, data: unknown): void {
  try {
    const filePath = resolveJsonFilePath(filename);
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.warn(`[Storage] Could not write ${filename}:`, (err as Error)?.message);
  }
}

const ORDERS_FILE = 'orders_storage.json';
const SETTINGS_FILE = 'settings_storage.json';
const ADMIN_CRED_FILE = 'admin_credentials.json';

// ==========================================
// ORDERS CRUD
// ==========================================

const NO_EXTERNAL_DB_WARNING =
  'Banco de dados externo ainda não conectado. Operando com fallback inicial.';

export async function dbListOrders(): Promise<{
  orders: OrderRecord[];
  driver: StorageDriver;
  dbConnected: boolean;
  dbWarning?: string;
}> {
  let dbWarning: string | undefined;
  const pool = getPgPool();
  if (pool) {
    try {
      await ensurePgSchema(pool);
      const result = await pool.query(
        `SELECT * FROM orders ORDER BY created_at DESC LIMIT 500`
      );
      return {
        orders: result.rows.map(normalizeOrderRecord),
        driver: 'postgres',
        dbConnected: true,
      };
    } catch (err) {
      dbWarning = `PostgreSQL indisponível: ${formatServerError(err, 'erro de conexão')}`;
      console.warn('[Storage] Postgres dbListOrders fallback:', dbWarning);
    }
  }

  const sb = getSupabaseServerClient();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('pedidos')
        .select('*')
        .order('data_hora', { ascending: false })
        .limit(500);
      if (!error && Array.isArray(data)) {
        return { orders: data.map(normalizeOrderRecord), driver: 'supabase', dbConnected: true };
      }
      if (error) {
        dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(error, 'tabela pedidos não pronta')}`;
      }
    } catch (err) {
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(err, 'erro de conexão')}`;
    }
  }

  const local = readLocalJson<any[]>(ORDERS_FILE, []);
  return {
    orders: Array.isArray(local) ? local.map(normalizeOrderRecord) : [],
    driver: process.env.VERCEL ? 'ephemeral' : 'local',
    dbConnected: false,
    dbWarning: dbWarning || NO_EXTERNAL_DB_WARNING,
  };
}

export async function dbGetOrderById(
  identifier: string
): Promise<{
  order: OrderRecord | null;
  driver: StorageDriver;
  dbConnected: boolean;
  dbWarning?: string;
}> {
  const cleanId = String(identifier || '').trim().slice(0, 128);
  const activeDriver = getActiveStorageDriver();
  if (!cleanId) {
    return {
      order: null,
      driver: activeDriver,
      dbConnected: activeDriver === 'postgres' || activeDriver === 'supabase',
    };
  }

  let dbWarning: string | undefined;
  const pool = getPgPool();
  if (pool) {
    try {
      await ensurePgSchema(pool);
      const result = await pool.query(
        `SELECT * FROM orders
         WHERE id = $1 OR chave_pedido = $1 OR checkout_id = $1 OR transaction_id = $1
         LIMIT 1`,
        [cleanId]
      );
      return {
        order: result.rows[0] ? normalizeOrderRecord(result.rows[0]) : null,
        driver: 'postgres',
        dbConnected: true,
      };
    } catch (err) {
      dbWarning = `PostgreSQL indisponível: ${formatServerError(err, 'erro de conexão')}`;
      console.warn('[Storage] Postgres dbGetOrderById fallback:', dbWarning);
    }
  }

  const sb = getSupabaseServerClient();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('pedidos')
        .select('*')
        .or(`id.eq.${cleanId},chave_pedido.eq.${cleanId}`)
        .limit(1)
        .maybeSingle();
      if (!error) {
        return {
          order: data ? normalizeOrderRecord(data) : null,
          driver: 'supabase',
          dbConnected: true,
        };
      }
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(error, 'erro na consulta')}`;
    } catch (err) {
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(err, 'erro de conexão')}`;
    }
  }

  const local = readLocalJson<any[]>(ORDERS_FILE, []);
  const found = Array.isArray(local)
    ? local.find(
        (p) =>
          p?.id === cleanId ||
          p?.chave_pedido === cleanId ||
          p?.checkout_id === cleanId ||
          p?.transaction_id === cleanId
      )
    : null;
  return {
    order: found ? normalizeOrderRecord(found) : null,
    driver: process.env.VERCEL ? 'ephemeral' : 'local',
    dbConnected: false,
    dbWarning: dbWarning || NO_EXTERNAL_DB_WARNING,
  };
}

export async function dbUpsertOrder(
  input: Partial<OrderRecord> & { id: string }
): Promise<{
  order: OrderRecord;
  driver: StorageDriver;
  dbConnected: boolean;
  dbWarning?: string;
}> {
  const existingRes = await dbGetOrderById(input.id);
  const merged = normalizeOrderRecord({
    ...(existingRes.order || {}),
    ...input,
    id: input.id,
    updated_at: new Date().toISOString(),
  });

  // Never downgrade an already-approved payment back to pending
  if (existingRes.order?.payment_status === 'approved' && input.payment_status === undefined && input.status_pagamento === undefined) {
    merged.payment_status = 'approved';
    merged.status_pagamento = 'Aprovado';
  }

  let dbWarning = existingRes.dbWarning;
  const pool = getPgPool();
  if (pool) {
    try {
      await ensurePgSchema(pool);
      await pool.query(
        `INSERT INTO orders (
           id, chave_pedido, cliente_whatsapp, cliente_instagram,
           pacote_id, pacote_nome, pacote_categoria, quantidade, valor, service_id, service_id_type,
           payment_status, smm_status, smm_order_id, smm_order_status,
           smm_start_count, smm_remains, smm_last_checked, smm_error, smm_response_log,
           pix_end_to_end_id, checkout_id, transaction_id, checkout_url, selected_posts,
           initial_followers, bump_enabled, bump_type, bump_quantity, bump_price,
           bump_service_id, bump_targets, bump_smm_order_id, data_hora, updated_at
         ) VALUES (
           $1, $2, $3, $4,
           $5, $6, $7, $8, $9, $10, $11,
           $12, $13, $14, $15,
           $16, $17, $18, $19, $20,
           $21, $22, $23, $24, $25::jsonb,
           $26, $27, $28, $29, $30,
           $31, $32::jsonb, $33, $34, NOW()
         )
         ON CONFLICT (id) DO UPDATE SET
           chave_pedido = EXCLUDED.chave_pedido,
           cliente_whatsapp = EXCLUDED.cliente_whatsapp,
           cliente_instagram = EXCLUDED.cliente_instagram,
           pacote_id = EXCLUDED.pacote_id,
           pacote_nome = EXCLUDED.pacote_nome,
           pacote_categoria = EXCLUDED.pacote_categoria,
           quantidade = EXCLUDED.quantidade,
           valor = EXCLUDED.valor,
           service_id = COALESCE(EXCLUDED.service_id, orders.service_id),
           service_id_type = COALESCE(EXCLUDED.service_id_type, orders.service_id_type),
           payment_status = CASE
             WHEN orders.payment_status = 'approved' THEN 'approved'
             ELSE EXCLUDED.payment_status
           END,
           smm_status = EXCLUDED.smm_status,
           smm_order_id = COALESCE(EXCLUDED.smm_order_id, orders.smm_order_id),
           smm_order_status = COALESCE(EXCLUDED.smm_order_status, orders.smm_order_status),
           smm_start_count = COALESCE(EXCLUDED.smm_start_count, orders.smm_start_count),
           smm_remains = COALESCE(EXCLUDED.smm_remains, orders.smm_remains),
           smm_last_checked = COALESCE(EXCLUDED.smm_last_checked, orders.smm_last_checked),
           smm_error = EXCLUDED.smm_error,
           smm_response_log = COALESCE(EXCLUDED.smm_response_log, orders.smm_response_log),
           pix_end_to_end_id = COALESCE(EXCLUDED.pix_end_to_end_id, orders.pix_end_to_end_id),
           checkout_id = COALESCE(EXCLUDED.checkout_id, orders.checkout_id),
           transaction_id = COALESCE(EXCLUDED.transaction_id, orders.transaction_id),
           checkout_url = COALESCE(EXCLUDED.checkout_url, orders.checkout_url),
           selected_posts = COALESCE(EXCLUDED.selected_posts, orders.selected_posts),
           initial_followers = COALESCE(EXCLUDED.initial_followers, orders.initial_followers),
           bump_enabled = COALESCE(EXCLUDED.bump_enabled, orders.bump_enabled),
           bump_type = COALESCE(EXCLUDED.bump_type, orders.bump_type),
           bump_quantity = COALESCE(EXCLUDED.bump_quantity, orders.bump_quantity),
           bump_price = COALESCE(EXCLUDED.bump_price, orders.bump_price),
           bump_service_id = COALESCE(EXCLUDED.bump_service_id, orders.bump_service_id),
           bump_targets = COALESCE(EXCLUDED.bump_targets, orders.bump_targets),
           bump_smm_order_id = COALESCE(EXCLUDED.bump_smm_order_id, orders.bump_smm_order_id),
           updated_at = NOW()`,
        [
          merged.id,
          merged.chave_pedido,
          merged.cliente_whatsapp,
          merged.cliente_instagram,
          merged.pacote_id,
          merged.pacote_nome,
          merged.pacote_categoria,
          merged.quantidade,
          merged.valor,
          merged.service_id ?? null,
          merged.service_id_type ?? null,
          merged.payment_status,
          merged.smm_status,
          merged.smm_order_id ?? null,
          merged.smm_order_status ?? null,
          merged.smm_start_count !== undefined ? String(merged.smm_start_count) : null,
          merged.smm_remains !== undefined ? String(merged.smm_remains) : null,
          merged.smm_last_checked ?? null,
          merged.smm_error ?? null,
          merged.smm_response_log ?? null,
          merged.pix_end_to_end_id ?? null,
          merged.checkout_id ?? null,
          merged.transaction_id ?? null,
          merged.checkout_url ?? null,
          merged.selected_posts ? JSON.stringify(merged.selected_posts) : null,
          merged.initial_followers ?? null,
          merged.bump_enabled === true,
          merged.bump_type ?? null,
          merged.bump_quantity ?? null,
          merged.bump_price ?? null,
          merged.bump_service_id ?? null,
          merged.bump_targets ? JSON.stringify(merged.bump_targets) : null,
          merged.bump_smm_order_id ?? null,
          merged.data_hora,
        ]
      );
      return { order: merged, driver: 'postgres', dbConnected: true };
    } catch (err) {
      dbWarning = `PostgreSQL indisponível: ${formatServerError(err, 'erro ao gravar pedido')}`;
      console.warn('[Storage] Postgres dbUpsertOrder fallback:', dbWarning);
    }
  }

  const sb = getSupabaseServerClient();
  if (sb) {
    try {
      const sbPayload: Record<string, any> = {
        id: merged.id,
        chave_pedido: merged.chave_pedido,
        cliente_whatsapp: merged.cliente_whatsapp,
        cliente_instagram: merged.cliente_instagram,
        pacote_id: merged.pacote_id,
        pacote_nome: merged.pacote_nome,
        pacote_categoria: merged.pacote_categoria,
        quantidade: merged.quantidade,
        valor: merged.valor,
        status_pagamento: merged.status_pagamento,
        status_smm: merged.status_smm,
        order_id_fornecedor: merged.smm_order_id ?? null,
        mensagem_erro: merged.smm_error ?? null,
        smm_response_log: merged.smm_response_log ?? null,
        pix_end_to_end_id: merged.pix_end_to_end_id ?? null,
        ...(merged.selected_posts ? { selected_posts: merged.selected_posts } : {}),
        ...(merged.initial_followers !== undefined
          ? { initial_followers: merged.initial_followers }
          : {}),
        ...(merged.bump_enabled
          ? {
              bump_enabled: true,
              bump_type: merged.bump_type ?? null,
              bump_quantity: merged.bump_quantity ?? null,
              bump_price: merged.bump_price ?? null,
              bump_service_id: merged.bump_service_id ?? null,
              bump_targets: merged.bump_targets ?? null,
              bump_smm_order_id: merged.bump_smm_order_id ?? null,
            }
          : {}),
      };
      const { error } = await sb.from('pedidos').upsert([sbPayload]);
      if (!error) {
        return { order: merged, driver: 'supabase', dbConnected: true };
      }
      const sbErrLower = formatServerError(error, '').toLowerCase();
      if (
        sbErrLower.includes('selected_posts') ||
        sbErrLower.includes('initial_followers') ||
        sbErrLower.includes('bump_')
      ) {
        const {
          selected_posts: _omitPosts,
          initial_followers: _omitFollowers,
          bump_enabled: _omitBE,
          bump_type: _omitBT,
          bump_quantity: _omitBQ,
          bump_price: _omitBP,
          bump_service_id: _omitBS,
          bump_targets: _omitBTgt,
          bump_smm_order_id: _omitBSmm,
          ...legacySbPayload
        } = sbPayload;
        const retry = await sb.from('pedidos').upsert([legacySbPayload]);
        if (!retry.error) {
          return { order: merged, driver: 'supabase', dbConnected: true };
        }
      }
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(error, 'erro ao gravar pedido')}`;
    } catch (err) {
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(err, 'erro de conexão')}`;
    }
  }

  const local = readLocalJson<any[]>(ORDERS_FILE, []);
  const list = Array.isArray(local) ? [...local] : [];
  const idx = list.findIndex((p) => p?.id === merged.id);
  if (idx >= 0) {
    list[idx] = merged;
  } else {
    list.unshift(merged);
  }
  writeLocalJson(ORDERS_FILE, list);
  return {
    order: merged,
    driver: process.env.VERCEL ? 'ephemeral' : 'local',
    dbConnected: false,
    dbWarning: dbWarning || NO_EXTERNAL_DB_WARNING,
  };
}

export async function dbPatchOrder(
  id: string,
  updates: Partial<OrderRecord>,
  fallbackSnapshot?: Partial<OrderRecord>
): Promise<{
  order: OrderRecord | null;
  driver: StorageDriver;
  dbConnected: boolean;
  dbWarning?: string;
}> {
  const existingRes = await dbGetOrderById(id);
  const base = existingRes.order || (fallbackSnapshot ? normalizeOrderRecord({ ...fallbackSnapshot, id }) : null);
  if (!base) {
    return {
      order: null,
      driver: existingRes.driver,
      dbConnected: existingRes.dbConnected,
      dbWarning: existingRes.dbWarning,
    };
  }

  const nextPayment =
    base.payment_status === 'approved'
      ? 'approved'
      : updates.payment_status !== undefined
      ? toCanonicalPaymentStatus(updates.payment_status)
      : updates.status_pagamento !== undefined
      ? toCanonicalPaymentStatus(updates.status_pagamento)
      : base.payment_status;

  const nextSmm =
    updates.smm_status !== undefined
      ? toCanonicalSmmStatus(updates.smm_status)
      : updates.status_smm !== undefined
      ? toCanonicalSmmStatus(updates.status_smm)
      : base.smm_status;

  const explicitClearError =
    updates.smm_error === '' || updates.mensagem_erro === '';

  const mergedInput: Partial<OrderRecord> & { id: string } = {
    ...base,
    ...updates,
    id: base.id,
    payment_status: nextPayment,
    status_pagamento: toLegacyPaymentStatus(nextPayment),
    smm_status: nextSmm,
    status_smm: toLegacySmmStatus(nextSmm),
    smm_error: explicitClearError
      ? ''
      : updates.smm_error ?? updates.mensagem_erro ?? base.smm_error,
    mensagem_erro: explicitClearError
      ? ''
      : updates.smm_error ?? updates.mensagem_erro ?? base.smm_error,
  };

  return dbUpsertOrder(mergedInput);
}

// ==========================================
// SETTINGS CRUD (Up Mídias, InfinitePay, WhatsApp)
// ==========================================

export function sanitizePackagesList(raw: unknown): PersistedPackageItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: PersistedPackageItem[] = [];
  const seenIds = new Set<string>();

  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rawId = typeof (item as any).id === 'string' ? (item as any).id.trim().slice(0, 120) : '';
    const rawName = typeof (item as any).name === 'string' ? (item as any).name.trim().slice(0, 160) : '';
    const quantity = Math.round(Number((item as any).quantity));
    const priceNum = Number((item as any).price);

    if (!rawId || seenIds.has(rawId) || !rawName) continue;
    if (!Number.isFinite(quantity) || quantity <= 0) continue;
    if (!Number.isFinite(priceNum) || priceNum <= 0) continue;

    seenIds.add(rawId);
    const category: PersistedPackageItem['category'] =
      (item as any).category === 'curtidas' || (item as any).category === 'views'
        ? (item as any).category
        : 'seguidores';

    const origNum = Number((item as any).originalPrice);
    const originalPrice =
      Number.isFinite(origNum) && origNum > 0 ? Number(origNum.toFixed(2)) : undefined;

    const highlightTag =
      typeof (item as any).highlightTag === 'string' && (item as any).highlightTag.trim()
        ? (item as any).highlightTag.trim().slice(0, 60)
        : undefined;

    const deliveryTime =
      typeof (item as any).deliveryTime === 'string' && (item as any).deliveryTime.trim()
        ? (item as any).deliveryTime.trim().slice(0, 80)
        : '5 a 15 minutos';

    const rawServiceId = (item as any).serviceId;
    const serviceId =
      rawServiceId !== undefined && rawServiceId !== null && String(rawServiceId).trim()
        ? String(rawServiceId).trim().slice(0, 32)
        : undefined;
    const serviceIdType = normalizeSmmServiceIdType(
      (item as any).serviceIdType ?? (item as any).service_id_type
    );

    const features = Array.isArray((item as any).features)
      ? (item as any).features
          .filter((f: unknown): f is string => typeof f === 'string' && f.trim().length > 0)
          .map((f: string) => f.trim().slice(0, 160))
          .slice(0, 20)
      : [];

    const createdAtNum = Number((item as any).createdAt);
    const minPerPostRaw = Math.round(Number((item as any).minPerPost));
    const minPerPost =
      Number.isFinite(minPerPostRaw) && minPerPostRaw > 0
        ? Math.min(100_000, minPerPostRaw)
        : category === 'curtidas'
        ? 50
        : category === 'views'
        ? 100
        : undefined;

    const rawBump = (item as any).bump ?? (item as any).bump_config;
    let bump: PersistedPackageBump | undefined;
    if (rawBump && typeof rawBump === 'object' && !Array.isArray(rawBump)) {
      const bumpType: 'curtidas' | 'views' = rawBump.type === 'views' ? 'views' : 'curtidas';
      const bumpQty = Math.round(Number(rawBump.quantity));
      const bumpPriceNum = Number(rawBump.price);
      const bumpServiceRaw = rawBump.serviceId ?? rawBump.service_id;
      const bumpServiceId =
        bumpServiceRaw !== undefined && bumpServiceRaw !== null && String(bumpServiceRaw).trim()
          ? String(bumpServiceRaw).trim().slice(0, 32)
          : undefined;
      const bumpServiceIdType = normalizeSmmServiceIdType(
        rawBump.serviceIdType ?? rawBump.service_id_type
      );
      if (
        Number.isFinite(bumpQty) &&
        bumpQty > 0 &&
        bumpQty <= 10_000_000 &&
        Number.isFinite(bumpPriceNum) &&
        bumpPriceNum >= 0 &&
        bumpPriceNum <= 100_000
      ) {
        bump = {
          enabled: rawBump.enabled === true,
          type: bumpType,
          quantity: bumpQty,
          price: Number(bumpPriceNum.toFixed(2)),
          ...(bumpServiceId ? { serviceId: bumpServiceId } : {}),
          ...(bumpServiceIdType ? { serviceIdType: bumpServiceIdType } : {}),
        };
      }
    }

    const rawSortOrder = (item as any).sortOrder ?? (item as any).sort_order;
    const parsedSortOrder =
      rawSortOrder !== undefined && rawSortOrder !== null && String(rawSortOrder).trim() !== ''
        ? Math.round(Number(rawSortOrder))
        : NaN;
    const sortOrder =
      Number.isFinite(parsedSortOrder) && parsedSortOrder >= 0 && parsedSortOrder <= 999_999
        ? parsedSortOrder
        : 100;

    cleaned.push({
      id: rawId,
      category,
      name: rawName,
      quantity,
      price: Number(priceNum.toFixed(2)),
      ...(originalPrice !== undefined ? { originalPrice } : {}),
      ...(highlightTag ? { highlightTag } : {}),
      deliveryTime,
      features,
      ...(serviceId ? { serviceId } : {}),
      ...(serviceIdType ? { serviceIdType } : {}),
      ...(minPerPost !== undefined ? { minPerPost } : {}),
      ...(bump ? { bump } : {}),
      sortOrder,
      active: (item as any).active !== false,
      createdAt: Number.isFinite(createdAtNum) && createdAtNum > 0 ? createdAtNum : Date.now(),
    });
  }

  cleaned.sort((a, b) => (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || a.id.localeCompare(b.id));
  return cleaned.length > 0 ? cleaned : undefined;
}

function mergeSettings(raw: any): PersistedSettings {
  const defaults = getDefaultSettings();
  const smm = raw?.smm && typeof raw.smm === 'object' ? raw.smm : {};
  const inf = raw?.infinitepay && typeof raw.infinitepay === 'object' ? raw.infinitepay : {};
  const wa = raw?.whatsapp && typeof raw.whatsapp === 'object' ? raw.whatsapp : {};
  const ig =
    raw?.instagramCheck && typeof raw.instagramCheck === 'object'
      ? raw.instagramCheck
      : raw?.instagram_check_config && typeof raw.instagram_check_config === 'object'
      ? raw.instagram_check_config
      : {};
  const packages = sanitizePackagesList(raw?.packages ?? raw?.packages_config);

  const normalizedIgHost =
    ig.apiHost === ''
      ? ''
      : typeof ig.apiHost === 'string' && ig.apiHost.trim().length > 0
      ? normalizeRapidApiHostInput(ig.apiHost) || defaults.instagramCheck.apiHost
      : defaults.instagramCheck.apiHost;

  const normalizedIgKey =
    ig.apiKey === ''
      ? ''
      : typeof ig.apiKey === 'string' && ig.apiKey.trim().length > 0
      ? ig.apiKey.trim().slice(0, 256)
      : defaults.instagramCheck.apiKey;

  return {
    smm: {
      apiUrl: String(smm.apiUrl || defaults.smm.apiUrl).trim() || DEFAULT_UPMIDIAS_API_URL,
      apiKey:
        typeof smm.apiKey === 'string' && smm.apiKey.trim().length > 0
          ? smm.apiKey.trim()
          : defaults.smm.apiKey,
      serviceIdType: normalizeSmmServiceIdType(smm.serviceIdType) || defaults.smm.serviceIdType,
      enabled: smm.enabled !== undefined ? Boolean(smm.enabled) : defaults.smm.enabled,
      balance: String(smm.balance ?? defaults.smm.balance),
      currency: String(smm.currency || defaults.smm.currency || 'BRL').slice(0, 12),
      lastTestedAt: smm.lastTestedAt ? Number(smm.lastTestedAt) : undefined,
    },
    infinitepay: {
      merchantName: String(inf.merchantName || defaults.infinitepay.merchantName).slice(0, 120),
      handle: sanitizeInfinitePayHandle(inf.handle, defaults.infinitepay.handle),
      pixKey: String(inf.pixKey ?? defaults.infinitepay.pixKey).slice(0, 120),
      pixKeyType: ['cnpj', 'cpf', 'email', 'phone', 'random'].includes(inf.pixKeyType)
        ? inf.pixKeyType
        : defaults.infinitepay.pixKeyType,
      apiKey: sanitizeInfinitePayKey(inf.apiKey) || defaults.infinitepay.apiKey,
      webhookSecret:
        sanitizeInfinitePayKey(inf.webhookSecret) || defaults.infinitepay.webhookSecret,
      paymentLinkUrl: String(inf.paymentLinkUrl || '').slice(0, 300),
      checkoutMode: inf.checkoutMode === 'modal_qr' ? 'modal_qr' : 'payment_link',
      autoVerifyEnabled:
        inf.autoVerifyEnabled !== undefined
          ? Boolean(inf.autoVerifyEnabled)
          : defaults.infinitepay.autoVerifyEnabled,
      autoVerifySeconds: Math.min(
        120,
        Math.max(3, Number(inf.autoVerifySeconds) || defaults.infinitepay.autoVerifySeconds)
      ),
      enabled: inf.enabled !== undefined ? Boolean(inf.enabled) : defaults.infinitepay.enabled,
    },
    whatsapp: {
      number: sanitizeWhatsappNumber(wa.number, defaults.whatsapp.number),
      message:
        String(wa.message ?? defaults.whatsapp.message).trim().slice(0, 400) ||
        DEFAULT_WHATSAPP_MESSAGE,
    },
    instagramCheck: {
      enabled:
        ig.enabled !== undefined ? Boolean(ig.enabled) : defaults.instagramCheck.enabled,
      apiHost: normalizedIgHost,
      apiKey: normalizedIgKey,
      ...(ig.lastTestedAt ? { lastTestedAt: Number(ig.lastTestedAt) } : {}),
    },
    ...(packages ? { packages } : {}),
    updatedAt: String(raw?.updatedAt || new Date().toISOString()),
  };
}

export async function dbGetSettings(): Promise<{
  settings: PersistedSettings;
  driver: StorageDriver;
  dbConnected: boolean;
  dbWarning?: string;
}> {
  let dbWarning: string | undefined;
  const pool = getPgPool();
  if (pool) {
    try {
      await ensurePgSchema(pool);
      const res = await pool.query(`SELECT * FROM app_settings WHERE id = 'primary' LIMIT 1`);
      const row = res.rows[0];
      let packagesFromTable: PersistedPackageItem[] | undefined;
      try {
        const pkgRes = await pool.query(
          `SELECT * FROM packages ORDER BY sort_order ASC, id ASC`
        );
        const mapped = pkgRes.rows
          .map(mapDbPackageRow)
          .filter((item): item is PersistedPackageItem => item !== null);
        if (mapped.length > 0) {
          packagesFromTable = mapped;
        }
      } catch {
        packagesFromTable = undefined;
      }

      if (row) {
        return {
          settings: mergeSettings({
            smm: {
              apiUrl: row.smm_api_url,
              apiKey: row.smm_api_key,
              serviceIdType:
                normalizeSmmServiceIdType(row.smm_service_id_type) ||
                normalizeSmmServiceIdType(row.admin_config?.smmServiceIdType),
              enabled: row.smm_enabled,
              balance: row.smm_balance,
              currency: row.smm_currency,
              lastTestedAt: row.smm_last_tested_at ? Number(row.smm_last_tested_at) : undefined,
            },
            infinitepay: row.infinitepay_config || {},
              whatsapp: {
              number: row.whatsapp_number,
              message: row.whatsapp_message,
            },
            instagramCheck:
              row.instagram_check_config && Object.keys(row.instagram_check_config).length > 0
                ? row.instagram_check_config
                : row.admin_config?.instagramCheck || {},
            packages: packagesFromTable ?? row.packages_config,
            updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
          }),
          driver: 'postgres',
          dbConnected: true,
        };
      }
      const defaults = getDefaultSettings();
      if (packagesFromTable) {
        defaults.packages = packagesFromTable;
      }
      return { settings: defaults, driver: 'postgres', dbConnected: true };
    } catch (err) {
      dbWarning = `PostgreSQL indisponível: ${formatServerError(err, 'erro de conexão')}`;
      console.warn('[Storage] Postgres dbGetSettings fallback:', dbWarning);
    }
  }

  const sb = getSupabaseServerClient();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('*')
        .eq('id', 'primary')
        .maybeSingle();
      if (!error) {
        if (data) {
          return {
            settings: mergeSettings({
              smm: {
                apiUrl: data.smm_api_url,
                apiKey: data.smm_api_key,
                serviceIdType:
                  normalizeSmmServiceIdType(data.smm_service_id_type) ||
                  normalizeSmmServiceIdType(data.admin_config?.smmServiceIdType),
                enabled: data.smm_enabled,
                balance: data.smm_balance,
                currency: data.smm_currency,
                lastTestedAt: data.smm_last_tested_at,
              },
              infinitepay: data.infinitepay_config || {},
              whatsapp: {
                number: data.whatsapp_number,
                message: data.whatsapp_message,
              },
              instagramCheck:
                data.instagram_check_config && Object.keys(data.instagram_check_config).length > 0
                  ? data.instagram_check_config
                  : data.admin_config?.instagramCheck || {},
              packages: data.packages_config,
              updatedAt: data.updated_at,
            }),
            driver: 'supabase',
            dbConnected: true,
          };
        }
        return { settings: getDefaultSettings(), driver: 'supabase', dbConnected: true };
      }
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(error, 'tabela app_settings não pronta')}`;
    } catch (err) {
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(err, 'erro de conexão')}`;
    }
  }

  const local = readLocalJson<any>(SETTINGS_FILE, null);
  return {
    settings: local ? mergeSettings(local) : getDefaultSettings(),
    driver: process.env.VERCEL ? 'ephemeral' : 'local',
    dbConnected: false,
    dbWarning: dbWarning || NO_EXTERNAL_DB_WARNING,
  };
}

export async function dbSaveSettings(
  partial: Partial<{
    smm: Partial<PersistedSettings['smm']>;
    infinitepay: Partial<PersistedSettings['infinitepay']>;
    whatsapp: Partial<PersistedSettings['whatsapp']>;
    instagramCheck: Partial<PersistedSettings['instagramCheck']>;
    packages: PersistedPackageItem[];
  }>
): Promise<{
  settings: PersistedSettings;
  driver: StorageDriver;
  dbConnected: boolean;
  dbWarning?: string;
}> {
  const currentRes = await dbGetSettings();
  const current = currentRes.settings;
  const nextPackages =
    partial.packages !== undefined ? sanitizePackagesList(partial.packages) : current.packages;

  const merged = mergeSettings({
    smm: {
      ...current.smm,
      ...(partial.smm || {}),
      // Preserve existing apiKey if incoming value is undefined or explicit mask placeholder
      apiKey:
        partial.smm?.apiKey === undefined
          ? current.smm.apiKey
          : String(partial.smm.apiKey).trim(),
    },
    infinitepay: {
      ...current.infinitepay,
      ...(partial.infinitepay || {}),
      apiKey:
        partial.infinitepay?.apiKey === undefined
          ? current.infinitepay.apiKey
          : sanitizeInfinitePayKey(partial.infinitepay.apiKey),
      webhookSecret:
        partial.infinitepay?.webhookSecret === undefined
          ? current.infinitepay.webhookSecret
          : sanitizeInfinitePayKey(partial.infinitepay.webhookSecret),
    },
    whatsapp: {
      ...current.whatsapp,
      ...(partial.whatsapp || {}),
    },
    instagramCheck: {
      ...current.instagramCheck,
      ...(partial.instagramCheck || {}),
      apiKey:
        partial.instagramCheck?.apiKey === undefined
          ? current.instagramCheck.apiKey
          : String(partial.instagramCheck.apiKey).trim(),
      apiHost:
        partial.instagramCheck?.apiHost === undefined
          ? current.instagramCheck.apiHost
          : String(partial.instagramCheck.apiHost).trim(),
    },
    ...(nextPackages ? { packages: nextPackages } : {}),
    updatedAt: new Date().toISOString(),
  });

  // Allow explicitly clearing apiKey/apiHost if caller passes empty string ''
  if (partial.smm && partial.smm.apiKey === '') {
    merged.smm.apiKey = '';
  }
  if (partial.infinitepay && partial.infinitepay.apiKey === '') {
    merged.infinitepay.apiKey = '';
  }
  if (partial.infinitepay && partial.infinitepay.webhookSecret === '') {
    merged.infinitepay.webhookSecret = '';
  }
  if (partial.instagramCheck && partial.instagramCheck.apiKey === '') {
    merged.instagramCheck.apiKey = '';
  }
  if (partial.instagramCheck && partial.instagramCheck.apiHost === '') {
    merged.instagramCheck.apiHost = '';
  }

  let dbWarning = currentRes.dbWarning;
  const pool = getPgPool();
  if (pool) {
    try {
      await ensurePgSchema(pool);
      await pool.query(
        `INSERT INTO app_settings (
           id, smm_api_url, smm_api_key, smm_service_id_type, smm_enabled, smm_balance, smm_currency, smm_last_tested_at,
           infinitepay_config, whatsapp_number, whatsapp_message, instagram_check_config, packages_config, updated_at
         ) VALUES ('primary', $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11::jsonb, $12::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET
           smm_api_url = EXCLUDED.smm_api_url,
           smm_api_key = EXCLUDED.smm_api_key,
           smm_service_id_type = EXCLUDED.smm_service_id_type,
           smm_enabled = EXCLUDED.smm_enabled,
           smm_balance = EXCLUDED.smm_balance,
           smm_currency = EXCLUDED.smm_currency,
           smm_last_tested_at = EXCLUDED.smm_last_tested_at,
           infinitepay_config = EXCLUDED.infinitepay_config,
           whatsapp_number = EXCLUDED.whatsapp_number,
           whatsapp_message = EXCLUDED.whatsapp_message,
           instagram_check_config = EXCLUDED.instagram_check_config,
           packages_config = COALESCE(EXCLUDED.packages_config, app_settings.packages_config),
           updated_at = NOW()`,
        [
          merged.smm.apiUrl,
          merged.smm.apiKey,
          merged.smm.serviceIdType,
          merged.smm.enabled,
          merged.smm.balance,
          merged.smm.currency,
          merged.smm.lastTestedAt ?? null,
          JSON.stringify(merged.infinitepay),
          merged.whatsapp.number,
          merged.whatsapp.message,
          JSON.stringify(merged.instagramCheck),
          merged.packages ? JSON.stringify(merged.packages) : null,
        ]
      );

      // Sync relational packages table ONLY on explicit Admin package edits (never on init/seed or unrelated settings)
      if (partial.packages !== undefined && Array.isArray(merged.packages) && merged.packages.length > 0) {
        const keepIds = merged.packages.map((p) => p.id);
        await pool.query(`DELETE FROM packages WHERE NOT (id = ANY($1::text[]))`, [keepIds]);
        for (let idx = 0; idx < merged.packages.length; idx += 1) {
          const pkg = merged.packages[idx];
          await pool.query(
            `INSERT INTO packages (
               id, category, name, quantity, price, original_price, highlight_tag,
               delivery_time, features, service_id, service_id_type, min_per_post, bump_config, active, created_at, sort_order, updated_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13::jsonb, $14, $15, $16, NOW())
             ON CONFLICT (id) DO UPDATE SET
               category = EXCLUDED.category,
               name = EXCLUDED.name,
               quantity = EXCLUDED.quantity,
               price = EXCLUDED.price,
               original_price = EXCLUDED.original_price,
               highlight_tag = EXCLUDED.highlight_tag,
               delivery_time = EXCLUDED.delivery_time,
               features = EXCLUDED.features,
               service_id = EXCLUDED.service_id,
               service_id_type = EXCLUDED.service_id_type,
               min_per_post = EXCLUDED.min_per_post,
               bump_config = EXCLUDED.bump_config,
               active = EXCLUDED.active,
               sort_order = EXCLUDED.sort_order,
               updated_at = NOW()`,
            [
              pkg.id,
              pkg.category,
              pkg.name,
              pkg.quantity,
              pkg.price,
              pkg.originalPrice ?? null,
              pkg.highlightTag ?? null,
              pkg.deliveryTime,
              JSON.stringify(pkg.features || []),
              pkg.serviceId ?? null,
              pkg.serviceIdType ?? null,
              pkg.minPerPost ?? null,
              pkg.bump ? JSON.stringify(pkg.bump) : null,
              pkg.active !== false,
              pkg.createdAt,
              typeof pkg.sortOrder === 'number' && Number.isFinite(pkg.sortOrder)
                ? Math.max(0, Math.min(999_999, Math.round(pkg.sortOrder)))
                : 100,
            ]
          );
        }
      }

      return { settings: merged, driver: 'postgres', dbConnected: true };
    } catch (err) {
      dbWarning = `PostgreSQL indisponível: ${formatServerError(err, 'erro ao salvar')}`;
      console.warn('[Storage] Postgres dbSaveSettings fallback:', dbWarning);
    }
  }

  const sb = getSupabaseServerClient();
  if (sb) {
    try {
      const sbPayload: Record<string, any> = {
        id: 'primary',
        smm_api_url: merged.smm.apiUrl,
        smm_api_key: merged.smm.apiKey,
        smm_enabled: merged.smm.enabled,
        smm_balance: merged.smm.balance,
        smm_currency: merged.smm.currency,
        smm_last_tested_at: merged.smm.lastTestedAt ?? null,
        infinitepay_config: merged.infinitepay,
        whatsapp_number: merged.whatsapp.number,
        whatsapp_message: merged.whatsapp.message,
        instagram_check_config: merged.instagramCheck,
        admin_config: {
          instagramCheck: merged.instagramCheck,
          smmServiceIdType: merged.smm.serviceIdType,
        },
        updated_at: merged.updatedAt,
      };
      if (merged.packages) {
        sbPayload.packages_config = merged.packages;
      }
      const { error } = await sb.from('app_settings').upsert([sbPayload]);
      if (!error) return { settings: merged, driver: 'supabase', dbConnected: true };

      const errMsg = formatServerError(error, '').toLowerCase();
      if (errMsg.includes('instagram_check_config') || errMsg.includes('packages_config')) {
        const { instagram_check_config: _omitIg, packages_config: _omitPkgs, ...legacyPayload } =
          sbPayload;
        const retry = await sb.from('app_settings').upsert([
          {
            ...legacyPayload,
            admin_config: {
              instagramCheck: merged.instagramCheck,
              smmServiceIdType: merged.smm.serviceIdType,
            },
          },
        ]);
        if (!retry.error) return { settings: merged, driver: 'supabase', dbConnected: true };
      }

      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(error, 'erro ao salvar')}`;
    } catch (err) {
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(err, 'erro de conexão')}`;
    }
  }

  writeLocalJson(SETTINGS_FILE, merged);
  return {
    settings: merged,
    driver: process.env.VERCEL ? 'ephemeral' : 'local',
    dbConnected: false,
    dbWarning: dbWarning || NO_EXTERNAL_DB_WARNING,
  };
}

// ==========================================
// ADMIN CREDENTIALS CRUD
// ==========================================

function parseStoredAdminRow(raw: any): StoredAdminCredRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const username = String(raw.username || '').trim().toLowerCase();
  const salt = String(raw.password_salt ?? raw.salt ?? '').trim();
  const hash = String(raw.password_hash ?? raw.hash ?? '').trim();
  if (!username || !salt || !hash) return null;

  const rawAlgo = String(raw.algorithm || '').toLowerCase();
  const algorithm: StoredAdminCredRow['algorithm'] =
    rawAlgo.includes('pbkdf2') || hash.length === 64 ? 'PBKDF2-SHA256' : 'scrypt';

  const updatedRaw = raw.updated_at ?? raw.updatedAt;
  let updatedAt = new Date().toISOString();
  if (updatedRaw) {
    const parsedDate = new Date(updatedRaw);
    if (!Number.isNaN(parsedDate.getTime())) {
      updatedAt = parsedDate.toISOString();
    }
  }

  return {
    username,
    salt,
    hash,
    algorithm,
    iterations: raw.iterations ? Number(raw.iterations) : undefined,
    updatedAt,
  };
}

function pickNewestAdminCredential(
  a: StoredAdminCredRow | null,
  b: StoredAdminCredRow | null
): StoredAdminCredRow | null {
  if (!a) return b;
  if (!b) return a;
  const timeA = Date.parse(a.updatedAt) || 0;
  const timeB = Date.parse(b.updatedAt) || 0;
  return timeB > timeA ? b : a;
}

export async function dbGetAdminCredentials(): Promise<{
  credential: StoredAdminCredRow | null;
  driver: StorageDriver;
  dbConnected: boolean;
  dbWarning?: string;
}> {
  let dbWarning: string | undefined;
  const pool = getPgPool();
  if (pool) {
    try {
      await ensurePgSchema(pool);

      let fromCredentialsTable: StoredAdminCredRow | null = null;
      let fromSettingsTable: StoredAdminCredRow | null = null;

      try {
        const res = await pool.query(
          `SELECT username, password_salt, password_hash, algorithm, iterations, updated_at
           FROM admin_credentials WHERE id = 'primary' LIMIT 1`
        );
        fromCredentialsTable = parseStoredAdminRow(res.rows[0]);
      } catch (err) {
        console.warn('[Storage] admin_credentials select warning:', formatServerError(err));
      }

      try {
        const settingsRes = await pool.query(
          `SELECT admin_config, updated_at FROM app_settings WHERE id = 'primary' LIMIT 1`
        );
        const cfg = settingsRes.rows[0]?.admin_config;
        if (cfg && typeof cfg === 'object') {
          fromSettingsTable = parseStoredAdminRow({
            ...cfg,
            updatedAt: cfg.updatedAt || settingsRes.rows[0]?.updated_at,
          });
        }
      } catch (err) {
        console.warn('[Storage] app_settings.admin_config select warning:', formatServerError(err));
      }

      const resolved = pickNewestAdminCredential(fromCredentialsTable, fromSettingsTable);
      return {
        credential: resolved,
        driver: 'postgres',
        dbConnected: true,
      };
    } catch (err) {
      dbWarning = `PostgreSQL indisponível: ${formatServerError(err, 'erro de conexão')}`;
      console.warn('[Storage] Postgres dbGetAdminCredentials fallback:', dbWarning);
    }
  }

  const sb = getSupabaseServerClient();
  if (sb) {
    try {
      let fromAdminConfig: StoredAdminCredRow | null = null;
      let fromAppSettings: StoredAdminCredRow | null = null;
      let querySucceeded = false;

      const { data, error } = await sb
        .from('admin_config')
        .select('username, salt, password_hash, iterations, updated_at')
        .eq('id', 'primary')
        .maybeSingle();
      if (!error) {
        querySucceeded = true;
        fromAdminConfig = parseStoredAdminRow(data);
      } else {
        dbWarning =
          dbWarning ||
          `Supabase indisponível: ${formatServerError(error, 'tabela admin_config não pronta')}`;
      }

      try {
        const settingsRes = await sb
          .from('app_settings')
          .select('admin_config, updated_at')
          .eq('id', 'primary')
          .maybeSingle();
        if (!settingsRes.error) {
          querySucceeded = true;
          const cfg = settingsRes.data?.admin_config;
          if (cfg && typeof cfg === 'object') {
            fromAppSettings = parseStoredAdminRow({
              ...cfg,
              updatedAt: cfg.updatedAt || settingsRes.data?.updated_at,
            });
          }
        }
      } catch {
        // ignore if app_settings doesn't exist in Supabase
      }

      if (querySucceeded) {
        return {
          credential: pickNewestAdminCredential(fromAdminConfig, fromAppSettings),
          driver: 'supabase',
          dbConnected: true,
        };
      }
    } catch (err) {
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(err, 'erro de conexão')}`;
    }
  }

  const local = readLocalJson<any>(ADMIN_CRED_FILE, null);
  const parsedLocal = parseStoredAdminRow(local);
  if (parsedLocal) {
    return {
      credential: parsedLocal,
      driver: process.env.VERCEL ? 'ephemeral' : 'local',
      dbConnected: false,
      dbWarning: dbWarning || NO_EXTERNAL_DB_WARNING,
    };
  }

  return {
    credential: null,
    driver: process.env.VERCEL ? 'ephemeral' : 'local',
    dbConnected: false,
    dbWarning: dbWarning || NO_EXTERNAL_DB_WARNING,
  };
}

export async function dbSaveAdminCredentials(
  cred: StoredAdminCredRow
): Promise<{
  driver: StorageDriver;
  dbConnected: boolean;
  dbWarning?: string;
}> {
  const normalizedCred: StoredAdminCredRow = {
    ...cred,
    username: String(cred.username || '').trim().toLowerCase(),
    updatedAt: cred.updatedAt || new Date().toISOString(),
  };

  let dbWarning: string | undefined;
  const pool = getPgPool();
  if (pool) {
    try {
      await ensurePgSchema(pool);

      let savedInCredentials = false;
      let savedInSettings = false;
      let lastPgErr: unknown = null;

      try {
        await pool.query(
          `INSERT INTO admin_credentials (id, username, password_salt, password_hash, algorithm, iterations, updated_at)
           VALUES ('primary', $1, $2, $3, $4, $5, NOW())
           ON CONFLICT (id) DO UPDATE SET
             username = EXCLUDED.username,
             password_salt = EXCLUDED.password_salt,
             password_hash = EXCLUDED.password_hash,
             algorithm = EXCLUDED.algorithm,
             iterations = EXCLUDED.iterations,
             updated_at = NOW()`,
          [
            normalizedCred.username,
            normalizedCred.salt,
            normalizedCred.hash,
            normalizedCred.algorithm,
            normalizedCred.iterations ?? null,
          ]
        );
        savedInCredentials = true;
      } catch (err) {
        lastPgErr = err;
      }

      try {
        await pool.query(
          `INSERT INTO app_settings (id, admin_config, updated_at)
           VALUES ('primary', $1::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET
             admin_config = EXCLUDED.admin_config,
             updated_at = NOW()`,
          [JSON.stringify(normalizedCred)]
        );
        savedInSettings = true;
      } catch (err) {
        lastPgErr = lastPgErr || err;
      }

      if (savedInCredentials || savedInSettings) {
        return { driver: 'postgres', dbConnected: true };
      }
      throw lastPgErr || new Error('Falha ao gravar credenciais no PostgreSQL.');
    } catch (err) {
      dbWarning = `PostgreSQL indisponível: ${formatServerError(err, 'erro ao salvar')}`;
      console.warn('[Storage] Postgres dbSaveAdminCredentials fallback:', dbWarning);
    }
  }

  const sb = getSupabaseServerClient();
  if (sb) {
    try {
      let savedSb = false;
      let lastSbErr: unknown = null;

      const { error } = await sb.from('admin_config').upsert([
        {
          id: 'primary',
          username: normalizedCred.username,
          salt: normalizedCred.salt,
          password_hash: normalizedCred.hash,
          iterations: normalizedCred.iterations ?? 100000,
          updated_at: normalizedCred.updatedAt,
        },
      ]);
      if (!error) {
        savedSb = true;
      } else {
        lastSbErr = error;
      }

      try {
        const settingsRes = await sb.from('app_settings').upsert([
          {
            id: 'primary',
            admin_config: normalizedCred,
            updated_at: normalizedCred.updatedAt,
          },
        ]);
        if (!settingsRes.error) savedSb = true;
      } catch {
        // ignore if app_settings does not have admin_config in Supabase
      }

      if (savedSb) return { driver: 'supabase', dbConnected: true };
      dbWarning =
        dbWarning ||
        `Supabase indisponível: ${formatServerError(lastSbErr, 'erro ao salvar')}`;
    } catch (err) {
      dbWarning = dbWarning || `Supabase indisponível: ${formatServerError(err, 'erro de conexão')}`;
    }
  }

  writeLocalJson(ADMIN_CRED_FILE, normalizedCred);
  return {
    driver: process.env.VERCEL ? 'ephemeral' : 'local',
    dbConnected: false,
    dbWarning: dbWarning || NO_EXTERNAL_DB_WARNING,
  };
}
