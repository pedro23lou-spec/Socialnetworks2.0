import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Pedido, StatusPagamento, StatusSmm, SupabaseConfig } from '../types';
import { formatError, safeDisplayText } from '../utils/formatError';
import { safeParseJsonResponse } from '../utils/safeFetchJson';
import { getAdminAuthHeaders } from './adminTokenStore';

export const SUPABASE_CONFIG_KEY = 'social_networks_supabase_config_v1';
export const LOCAL_ORDERS_KEY = 'social_networks_pedidos_local_v1';

export const DEFAULT_SUPABASE_CONFIG: SupabaseConfig = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  enabled: false,
};

// SQL Schema script for user reference
export const SUPABASE_SQL_SCHEMA = `-- Tabela de Pedidos do Social Networks (Supabase / PostgreSQL)
CREATE TABLE IF NOT EXISTS pedidos (
  id VARCHAR(64) PRIMARY KEY,
  chave_pedido VARCHAR(128) NOT NULL,
  cliente_whatsapp VARCHAR(32) NOT NULL,
  cliente_instagram VARCHAR(64) NOT NULL,
  pacote_id VARCHAR(64),
  pacote_nome VARCHAR(255) NOT NULL,
  pacote_categoria VARCHAR(32) NOT NULL,
  quantidade INTEGER NOT NULL,
  valor NUMERIC(10,2) NOT NULL,
  status_pagamento VARCHAR(32) DEFAULT 'Pendente', -- 'Pendente', 'Aprovado', 'Recusado'
  status_smm VARCHAR(32) DEFAULT 'Pendente',       -- 'Pendente', 'Enviado', 'Erro'
  order_id_fornecedor VARCHAR(64),
  mensagem_erro TEXT,
  smm_response_log TEXT,
  pix_end_to_end_id VARCHAR(128),
  initial_followers INTEGER DEFAULT NULL,
  bump_enabled BOOLEAN DEFAULT FALSE,
  bump_type VARCHAR(32),
  bump_quantity INTEGER,
  bump_price NUMERIC(10,2),
  bump_service_id VARCHAR(32),
  bump_targets JSONB DEFAULT NULL,
  bump_smm_order_id TEXT,
  data_hora TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Índices de consulta rápida
CREATE INDEX IF NOT EXISTS idx_pedidos_instagram ON pedidos(cliente_instagram);
CREATE INDEX IF NOT EXISTS idx_pedidos_whatsapp ON pedidos(cliente_whatsapp);
CREATE INDEX IF NOT EXISTS idx_pedidos_status ON pedidos(status_pagamento, status_smm);

-- Habilitar RLS (Row Level Security) e permitir inserção pública para checkout
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir leitura pública" ON pedidos FOR SELECT USING (true);
CREATE POLICY "Permitir inserção pública" ON pedidos FOR INSERT WITH CHECK (true);
CREATE POLICY "Permitir atualização pública" ON pedidos FOR UPDATE USING (true);

-- Tabela opcional para persistência das credenciais do ADM (armazena apenas hash PBKDF2 com salt)
CREATE TABLE IF NOT EXISTS admin_config (
  id VARCHAR(32) PRIMARY KEY DEFAULT 'primary',
  username VARCHAR(64) NOT NULL,
  salt VARCHAR(64) NOT NULL,
  password_hash VARCHAR(128) NOT NULL,
  iterations INTEGER NOT NULL DEFAULT 100000,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE admin_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Leitura admin_config" ON admin_config FOR SELECT USING (true);
CREATE POLICY "Inserção admin_config" ON admin_config FOR INSERT WITH CHECK (true);
CREATE POLICY "Atualização admin_config" ON admin_config FOR UPDATE USING (true);
`;

export function getSavedSupabaseConfig(): SupabaseConfig {
  try {
    const raw = localStorage.getItem(SUPABASE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_SUPABASE_CONFIG, ...parsed };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SUPABASE_CONFIG;
}

export function saveSupabaseConfig(config: SupabaseConfig): void {
  try {
    localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

// Get Supabase Client Instance if configured
let cachedClient: SupabaseClient | null = null;
let currentConfigHash = '';

export function getSupabaseClient(): SupabaseClient | null {
  const config = getSavedSupabaseConfig();
  if (!config.enabled || !config.supabaseUrl || !config.supabaseAnonKey) {
    return null;
  }

  const hash = `${config.supabaseUrl}:${config.supabaseAnonKey}`;
  if (cachedClient && currentConfigHash === hash) {
    return cachedClient;
  }

  try {
    cachedClient = createClient(config.supabaseUrl, config.supabaseAnonKey);
    currentConfigHash = hash;
    return cachedClient;
  } catch (err) {
    console.error('Falha ao inicializar cliente Supabase:', err);
    return null;
  }
}

// Initial realistic demo orders
const INITIAL_DEMO_ORDERS: Pedido[] = [
  {
    id: 'INF-892144',
    chave_pedido: 'KEY-INF-892144-X7KZ',
    cliente_whatsapp: '(11) 98765-4321',
    cliente_instagram: '@anaclara.oficial',
    pacote_id: 'seg-1000',
    pacote_nome: '1.000 Seguidores VIP',
    pacote_categoria: 'seguidores',
    quantidade: 1000,
    valor: 34.90,
    status_pagamento: 'Aprovado',
    status_smm: 'Concluído',
    order_id_fornecedor: '8492011',
    smm_order_status: 'Completed',
    smm_start_count: 3200,
    smm_remains: 0,
    smm_last_checked: new Date(Date.now() - 5 * 60 * 1000).toLocaleString('pt-BR'),
    pix_end_to_end_id: 'E3265812020261107142098ab3412',
    data_hora: new Date(Date.now() - 35 * 60 * 1000).toLocaleString('pt-BR'),
  },
  {
    id: 'INF-741029',
    chave_pedido: 'KEY-INF-741029-P9LW',
    cliente_whatsapp: '(21) 99123-8877',
    cliente_instagram: '@felipe_fitness',
    pacote_id: 'curt-1000',
    pacote_nome: '1.000 Curtidas Reais',
    pacote_categoria: 'curtidas',
    quantidade: 1000,
    valor: 14.90,
    status_pagamento: 'Aprovado',
    status_smm: 'Em progresso',
    order_id_fornecedor: '8492044',
    smm_order_status: 'In progress',
    smm_start_count: 540,
    smm_remains: 120,
    smm_last_checked: new Date(Date.now() - 2 * 60 * 1000).toLocaleString('pt-BR'),
    pix_end_to_end_id: 'E3265812020261107135087cd5633',
    data_hora: new Date(Date.now() - 75 * 60 * 1000).toLocaleString('pt-BR'),
  },
  {
    id: 'INF-510928',
    chave_pedido: 'KEY-INF-510928-M2RT',
    cliente_whatsapp: '(31) 97722-1100',
    cliente_instagram: '@loja.modafem',
    pacote_id: 'views-10000',
    pacote_nome: '10.000 Views Virais',
    pacote_categoria: 'views',
    quantidade: 10000,
    valor: 19.90,
    status_pagamento: 'Aprovado',
    status_smm: 'Erro',
    mensagem_erro: 'Serviço temporariamente indisponível no provedor SMM (Código: #1042)',
    smm_response_log: '{"error":"Service 1042 is temporarily disabled or maintenance"}',
    pix_end_to_end_id: 'E3265812020261107114099ef7890',
    data_hora: new Date(Date.now() - 140 * 60 * 1000).toLocaleString('pt-BR'),
  },
  {
    id: 'INF-630129',
    chave_pedido: 'KEY-INF-630129-Q4TY',
    cliente_whatsapp: '(41) 98833-2211',
    cliente_instagram: '@pedro.barber',
    pacote_id: 'seg-500',
    pacote_nome: '500 Seguidores Brasileiros',
    pacote_categoria: 'seguidores',
    quantidade: 500,
    valor: 19.90,
    status_pagamento: 'Aprovado',
    status_smm: 'Cancelado',
    order_id_fornecedor: '8492099',
    smm_order_status: 'Canceled',
    smm_remains: 500,
    mensagem_erro: 'Link inválido ou perfil bloqueado',
    pix_end_to_end_id: 'E3265812020261107101533aa1122',
    data_hora: new Date(Date.now() - 12 * 60 * 1000).toLocaleString('pt-BR'),
  },
];

function mapPaymentToUi(p: any): StatusPagamento {
  const raw = String(p?.payment_status ?? p?.status_pagamento ?? '').trim().toLowerCase();
  if (raw === 'approved' || raw === 'aprovado' || raw === 'paid') return 'Aprovado';
  if (raw === 'failed' || raw === 'recusado' || raw === 'canceled' || raw === 'cancelled') {
    return 'Recusado';
  }
  return 'Pendente';
}

function mapSmmToUi(p: any): StatusSmm {
  const raw = String(p?.smm_status ?? p?.status_smm ?? '').trim().toLowerCase();
  if (raw === 'completed' || raw === 'concluído' || raw === 'concluido') return 'Concluído';
  if (raw === 'in_progress' || raw === 'in progress' || raw === 'em progresso') return 'Em progresso';
  if (raw === 'sent' || raw === 'enviado') return 'Enviado';
  if (raw === 'partial' || raw === 'parcial') return 'Parcial';
  if (raw === 'canceled' || raw === 'cancelled' || raw === 'cancelado') return 'Cancelado';
  if (raw === 'failed' || raw === 'erro' || raw === 'error') return 'Erro';
  return 'Pendente';
}

// Helper to sanitize an order object (supports both canonical DB fields & legacy Portuguese fields)
export function sanitizeOrder(p: any): Pedido {
  const rawError = p?.smm_error !== undefined ? p.smm_error : p?.mensagem_erro;
  const formattedError =
    rawError !== undefined && rawError !== null ? formatError(rawError, '') : '';
  const cleanedError = formattedError.trim().length > 0 ? formattedError.trim() : undefined;

  const rawSmmId =
    p?.smm_order_id !== undefined && p.smm_order_id !== null
      ? p.smm_order_id
      : p?.order_id_fornecedor;
  const cleanedSmmIdStr =
    rawSmmId !== undefined && rawSmmId !== null ? safeDisplayText(rawSmmId, '').trim() : '';
  const cleanedSmmId = cleanedSmmIdStr !== '' ? cleanedSmmIdStr : undefined;

  const statusPagamento = mapPaymentToUi(p);
  const statusSmm = mapSmmToUi(p);

  const rawLog = p?.smm_response_log;
  const cleanedLog =
    rawLog === undefined || rawLog === null
      ? undefined
      : typeof rawLog === 'string'
      ? rawLog
      : safeDisplayText(rawLog, '');

  const rawCategory =
    p?.pacote_categoria === 'curtidas' || p?.pacote_categoria === 'views'
      ? p.pacote_categoria
      : 'seguidores';

  return {
    id: safeDisplayText(p?.id, `INF-${Math.floor(100000 + Math.random() * 900000)}`),
    chave_pedido: safeDisplayText(p?.chave_pedido, `KEY-${safeDisplayText(p?.id, 'PEDIDO')}-AUTO`),
    cliente_whatsapp: safeDisplayText(p?.cliente_whatsapp, 'Não informado') || 'Não informado',
    cliente_instagram: safeDisplayText(p?.cliente_instagram, '@cliente') || '@cliente',
    pacote_id: safeDisplayText(p?.pacote_id, 'pkg-default') || 'pkg-default',
    pacote_nome: safeDisplayText(p?.pacote_nome, 'Pacote de Engajamento') || 'Pacote de Engajamento',
    pacote_categoria: rawCategory,
    quantidade: Math.max(0, Number(p?.quantidade) || 0),
    valor: Math.max(0, Number(p?.valor) || 0),
    service_id:
      p?.service_id !== undefined && p?.service_id !== null && safeDisplayText(p.service_id, '').trim() !== ''
        ? safeDisplayText(p.service_id, '').trim()
        : undefined,
    status_pagamento: statusPagamento,
    status_smm: statusSmm,
    payment_status:
      statusPagamento === 'Aprovado'
        ? 'approved'
        : statusPagamento === 'Recusado'
        ? 'failed'
        : 'pending',
    smm_status:
      statusSmm === 'Concluído'
        ? 'completed'
        : statusSmm === 'Em progresso'
        ? 'in_progress'
        : statusSmm === 'Enviado'
        ? 'sent'
        : statusSmm === 'Parcial'
        ? 'partial'
        : statusSmm === 'Cancelado'
        ? 'canceled'
        : statusSmm === 'Erro'
        ? 'failed'
        : 'pending',
    smm_order_id: cleanedSmmId,
    smm_error: cleanedError,
    order_id_fornecedor: cleanedSmmId,
    smm_order_status: p?.smm_order_status ? safeDisplayText(p.smm_order_status, '') || undefined : undefined,
    smm_start_count:
      typeof p?.smm_start_count === 'number' || typeof p?.smm_start_count === 'string'
        ? p.smm_start_count
        : undefined,
    smm_remains:
      typeof p?.smm_remains === 'number' || typeof p?.smm_remains === 'string'
        ? p.smm_remains
        : undefined,
    smm_last_checked: p?.smm_last_checked ? safeDisplayText(p.smm_last_checked, '') || undefined : undefined,
    mensagem_erro: cleanedError,
    smm_response_log: cleanedLog,
    pix_end_to_end_id: p?.pix_end_to_end_id ? safeDisplayText(p.pix_end_to_end_id, '') || undefined : undefined,
    checkout_id: p?.checkout_id ? safeDisplayText(p.checkout_id, '') || undefined : undefined,
    transaction_id: p?.transaction_id ? safeDisplayText(p.transaction_id, '') || undefined : undefined,
    checkout_url: p?.checkout_url ? safeDisplayText(p.checkout_url, '') || undefined : undefined,
    ...(Array.isArray(p?.selected_posts) && p.selected_posts.length > 0
      ? {
          selected_posts: p.selected_posts
            .filter((item: any) => Boolean(item && typeof item === 'object' && typeof item.url === 'string' && Number(item.quantity) > 0))
            .map((item: any) => ({
              url: safeDisplayText(item.url, '').trim(),
              quantity: Math.round(Number(item.quantity)),
              ...(typeof item.thumbnail === 'string' && item.thumbnail.trim()
                ? { thumbnail: safeDisplayText(item.thumbnail, '').trim() }
                : {}),
              ...(item.is_video !== undefined ? { is_video: Boolean(item.is_video) } : {}),
            }))
            .filter((item: any) => item.url && item.quantity > 0),
        }
      : {}),
    ...(p?.initial_followers !== undefined &&
    p?.initial_followers !== null &&
    p?.initial_followers !== '' &&
    Number.isFinite(Number(p.initial_followers)) &&
    Number(p.initial_followers) >= 0
      ? { initial_followers: Math.round(Number(p.initial_followers)) }
      : {}),
    ...(p?.bump_enabled === true
      ? {
          bump_enabled: true,
          bump_type: p?.bump_type === 'views' ? ('views' as const) : ('curtidas' as const),
          ...(Number.isFinite(Number(p?.bump_quantity)) && Number(p.bump_quantity) > 0
            ? { bump_quantity: Math.round(Number(p.bump_quantity)) }
            : {}),
          ...(Number.isFinite(Number(p?.bump_price)) && Number(p.bump_price) >= 0
            ? { bump_price: Number(Number(p.bump_price).toFixed(2)) }
            : {}),
          ...(p?.bump_service_id !== undefined &&
          p?.bump_service_id !== null &&
          safeDisplayText(p.bump_service_id, '').trim() !== ''
            ? { bump_service_id: safeDisplayText(p.bump_service_id, '').trim() }
            : {}),
          ...(Array.isArray(p?.bump_targets) && p.bump_targets.length > 0
            ? {
                bump_targets: p.bump_targets
                  .filter(
                    (item: any) =>
                      Boolean(item && typeof item === 'object' && typeof item.url === 'string' && Number(item.quantity) > 0)
                  )
                  .map((item: any) => ({
                    url: safeDisplayText(item.url, '').trim(),
                    quantity: Math.round(Number(item.quantity)),
                    ...(typeof item.thumbnail === 'string' && item.thumbnail.trim()
                      ? { thumbnail: safeDisplayText(item.thumbnail, '').trim() }
                      : {}),
                    ...(item.is_video !== undefined ? { is_video: Boolean(item.is_video) } : {}),
                  }))
                  .filter((item: any) => item.url && item.quantity > 0),
              }
            : {}),
          ...(p?.bump_smm_order_id !== undefined &&
          p?.bump_smm_order_id !== null &&
          safeDisplayText(p.bump_smm_order_id, '').trim() !== ''
            ? { bump_smm_order_id: safeDisplayText(p.bump_smm_order_id, '').trim() }
            : {}),
        }
      : {}),
    data_hora: safeDisplayText(p?.data_hora, new Date().toLocaleString('pt-BR')) || new Date().toLocaleString('pt-BR'),
  };
}

// Helper to get local fallback orders
function getLocalOrders(): Pedido[] {
  try {
    const raw = localStorage.getItem(LOCAL_ORDERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(sanitizeOrder);
      }
    }
  } catch {
    // ignore
  }
  return INITIAL_DEMO_ORDERS.map(sanitizeOrder);
}

// Helper to save local orders
function setLocalOrders(orders: Pedido[]): void {
  try {
    const sanitized = orders.map(sanitizeOrder);
    localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore
  }
}

// Fetch all orders (Server DB API /api/orders -> optional client Supabase -> Local Storage cache)
export async function fetchPedidos(): Promise<Pedido[]> {
  // 1. Primary: database-backed Serverless Function / Express API (/api/orders)
  try {
    const res = await fetch('/api/orders', {
      headers: {
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
    });
    const parsed = await safeParseJsonResponse(res);
    if (parsed.ok && parsed.data?.success && Array.isArray(parsed.data.orders ?? parsed.data.pedidos)) {
      const serverList = (parsed.data.orders ?? parsed.data.pedidos) as any[];
      const driver = parsed.data.storageDriver;
      // When backed by real Postgres/Supabase or containing records, trust server DB as source of truth
      if (driver === 'postgres' || driver === 'supabase' || serverList.length > 0) {
        const sanitized = serverList.map(sanitizeOrder);
        setLocalOrders(sanitized);
        return sanitized;
      }
    }
  } catch {
    // ignore and check client Supabase / local cache
  }

  // 2. Optional client-side Supabase fallback (when configured manually in ADM)
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('pedidos')
        .select('*')
        .order('data_hora', { ascending: false });

      if (!error && data && data.length > 0) {
        const sanitized = (data as any[]).map(sanitizeOrder);
        setLocalOrders(sanitized);
        return sanitized;
      }
    } catch (err) {
      console.warn('Erro ao consultar Supabase, usando cache local:', err);
    }
  }

  return getLocalOrders();
}

// Save a new order (local cache + /api/orders DB + optional client Supabase)
export async function savePedido(pedido: Pedido): Promise<Pedido> {
  const normalized = sanitizeOrder(pedido);
  const current = getLocalOrders();
  const exists = current.findIndex((p) => p.id === normalized.id);
  const updated =
    exists >= 0
      ? current.map((p) => (p.id === normalized.id ? normalized : p))
      : [normalized, ...current];
  setLocalOrders(updated);

  try {
    await fetch('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify(normalized),
    });
  } catch {
    // ignore network failure (local cache already stored)
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('pedidos').upsert([normalized]);
    } catch (err) {
      console.warn('Erro ao salvar no Supabase:', err);
    }
  }

  return normalized;
}

// Update existing order (status, logs, etc.) with optional fallback upsert
export async function updatePedido(
  id: string,
  updates: Partial<Pedido>,
  fallbackOrder?: Pedido
): Promise<Pedido | null> {
  const current = getLocalOrders();
  const index = current.findIndex((p) => p.id === id);

  let merged: Pedido;
  if (index === -1) {
    if (!fallbackOrder) return null;
    merged = sanitizeOrder({ ...fallbackOrder, ...updates, id });
    setLocalOrders([merged, ...current]);
  } else {
    merged = sanitizeOrder({ ...current[index], ...updates });
    current[index] = merged;
    setLocalOrders([...current]);
  }

  try {
    await fetch(`/api/orders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify({
        ...updates,
        ...(fallbackOrder ? { fallbackOrder } : {}),
      }),
    });
  } catch {
    // ignore
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('pedidos').update(updates).eq('id', id);
    } catch (err) {
      console.warn('Erro ao atualizar no Supabase:', err);
    }
  }

  return merged;
}

// Export alias for getting local orders
export const getSavedPedidos = getLocalOrders;
