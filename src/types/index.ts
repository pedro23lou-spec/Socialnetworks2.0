export type PackageCategory = 'seguidores' | 'curtidas' | 'views';
export type BumpType = 'curtidas' | 'views';
export type SmmServiceIdType = 'internal' | 'provider';

export interface PackageBumpConfig {
  enabled: boolean;
  type: BumpType;
  quantity: number;
  price: number;
  serviceId?: string;
  serviceIdType?: SmmServiceIdType;
}

export interface PackageItem {
  id: string;
  name: string;
  category: PackageCategory;
  quantity: number;
  price: number;
  originalPrice?: number;
  highlightTag?: string; // e.g. "Mais Vendido", "Promoção", "Super Desconto", "Entrega Rápida"
  deliveryTime: string; // e.g. "5 a 15 minutos"
  active: boolean; // toggle to show or hide on store
  features: string[];
  serviceId?: string | number; // ID numérico do serviço no fornecedor SMM (ex: 1042)
  serviceIdType?: SmmServiceIdType; // Tipo de ID na Up Mídias ('internal' | 'provider'), opcional (herda config global)
  minPerPost?: number; // Mínimo por publicação para Curtidas (padrão 50) e Views (padrão 100)
  bump?: PackageBumpConfig; // Oferta extra opcional (Order Bump) de Curtidas ou Views
  sortOrder?: number; // Ordem manual / prioridade na vitrine (menor aparece primeiro)
  createdAt: number;
}

export interface SelectedPostSplit {
  url: string;
  quantity: number;
  thumbnail?: string;
  is_video?: boolean;
}

export interface InfinitePayConfig {
  merchantName: string;
  handle?: string; // Tag / Handle do comerciante InfinitePay (ex: socialnetworks)
  pixKey: string;
  pixKeyType: 'cnpj' | 'cpf' | 'email' | 'phone' | 'random';
  apiKey: string; // Chave de API / Token InfinitePay
  webhookSecret: string; // Chave do Webhook de confirmação (opcional para criação)
  paymentLinkUrl: string; // e.g. https://link.infinitepay.io/socialnetworks
  checkoutMode: 'modal_qr' | 'payment_link'; // modal com QR code ou link direto
  autoVerifyEnabled: boolean; // Se true, o sistema sonda e aprova automaticamente
  autoVerifySeconds: number; // Intervalo para simular o recebimento bancário real (ex: 12 segundos)
  enabled: boolean;
}

export interface SmmConfig {
  apiUrl: string; // URL da API do fornecedor SMM (ex: https://fornecedorsmm.com/api/v2)
  apiKey: string; // Chave API do Provedor SMM
  serviceIdType?: SmmServiceIdType; // 'internal' (padrão Up Mídias) ou 'provider'
  enabled: boolean;
  balance?: string; // Saldo retornado pelo fornecedor
  currency?: string; // Moeda (BRL / USD)
  lastTestedAt?: number;
}

export interface WhatsAppConfig {
  number: string; // Formato internacional só dígitos, ex: 5541991945636
  message: string; // Mensagem inicial pronta
}

export interface InstagramCheckConfig {
  enabled: boolean;
  apiHost: string; // Ex: instagram-scraper-api2.p.rapidapi.com (normalizado mesmo se colado com https://)
  apiKey: string; // X-RapidAPI-Key
  lastTestedAt?: number;
}

export interface SupabaseConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  enabled: boolean;
}

export type StatusPagamento = 'Pendente' | 'Aprovado' | 'Recusado';
export type StatusSmm = 'Pendente' | 'Enviado' | 'Em progresso' | 'Concluído' | 'Cancelado' | 'Parcial' | 'Erro';
export type CanonicalPaymentStatus = 'pending' | 'approved' | 'failed';
export type CanonicalSmmStatus =
  | 'pending'
  | 'sent'
  | 'in_progress'
  | 'completed'
  | 'partial'
  | 'canceled'
  | 'failed';

export interface Pedido {
  id: string; // ex: INF-123456
  chave_pedido: string; // ex: KEY-INF-123456-ABCD
  cliente_whatsapp: string;
  cliente_instagram: string;
  pacote_id: string;
  pacote_nome: string;
  pacote_categoria: PackageCategory;
  quantidade: number;
  valor: number;
  status_pagamento: StatusPagamento;
  status_smm: StatusSmm;
  payment_status?: CanonicalPaymentStatus;
  smm_status?: CanonicalSmmStatus;
  smm_order_id?: string;
  smm_error?: string;
  order_id_fornecedor?: string | number;
  smm_order_status?: string; // Status retornado pela API do SMM (ex: "In progress", "Completed", "Canceled", "Partial", "Pending")
  smm_start_count?: number | string; // Contagem inicial registrada no fornecedor
  smm_remains?: number | string; // Quantidade restante para entrega
  smm_last_checked?: string; // Data e hora da última verificação de status no fornecedor
  mensagem_erro?: string;
  smm_response_log?: string;
  pix_end_to_end_id?: string;
  checkout_id?: string; // ID da cobrança dinâmica InfinitePay
  transaction_id?: string; // ID da transação InfinitePay
  checkout_url?: string; // URL do Hosted Checkout InfinitePay
  service_id?: string | number; // ID numérico do serviço no provedor SMM
  service_id_type?: SmmServiceIdType; // Tipo do ID enviado na API SMM ('internal' | 'provider')
  selected_posts?: SelectedPostSplit[]; // Posts selecionados com divisão de quantidade (Curtidas/Views)
  initial_followers?: number; // Contagem inicial de seguidores no momento da compra
  bump_enabled?: boolean; // Order bump contratado
  bump_type?: BumpType; // 'curtidas' | 'views'
  bump_quantity?: number;
  bump_price?: number;
  bump_service_id?: string;
  bump_targets?: SelectedPostSplit[]; // Publicações selecionadas para o extra
  bump_smm_order_id?: string; // Ordem SMM gerada para o extra
  data_hora: string;
}

export interface CheckoutData {
  packageItem: PackageItem;
  profileOrPostUrl: string;
  whatsapp: string;
  email?: string;
  pixCode: string;
  orderId: string;
  orderKey: string; // Chave única de autenticação do pedido
  pixEndToEndId: string; // Chave E2E do Pix (Bacen)
  status: 'form' | 'pix_generated' | 'completed';
  createdAt: number;
  verifiedAt?: number;
}

export interface AdminStats {
  totalPackages: number;
  activePackages: number;
  bestSeller: string;
  averagePrice: number;
}

