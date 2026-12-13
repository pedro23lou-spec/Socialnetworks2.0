import React, { useState, useEffect } from 'react';
import {
  InfinitePayConfig,
  InstagramCheckConfig,
  SmmConfig,
  SmmServiceIdType,
  SupabaseConfig,
  WhatsAppConfig,
} from '../../types';
import {
  Settings,
  Zap,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  Copy,
  Check,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  QrCode,
  ShieldCheck,
  FileText,
  Save,
  TrendingUp,
  Sparkles,
  Lock,
  KeyRound,
  User,
  LogIn,
  Clock,
  MessageCircle,
  ExternalLink,
  Instagram,
  Search
} from 'lucide-react';
import { useToast } from '../Toast';
import { testSmmConnection } from '../../services/smmService';
import {
  BackendStorageDriver,
  DEFAULT_INSTAGRAM_CHECK_CONFIG,
  DEFAULT_WHATSAPP_CONFIG,
  testInstagramCheckConnection,
} from '../../services/settingsService';
import {
  getAdminCredentialInfo,
  saveAdminCredentials,
  AdminCredentialInfo
} from '../../services/adminAuthService';
import { autoDetectPixType, buildBacenPixPayload, DetectedPixType } from '../../utils/pixValidator';
import { formatError, safeDisplayText } from '../../utils/formatError';
import QRCode from 'qrcode';

export type SettingsSubTab = 'smm' | 'pix' | 'instagram' | 'whatsapp' | 'supabase' | 'security';

interface SettingsSectionProps {
  smmConfig: SmmConfig;
  onSaveSmmConfig: (config: SmmConfig) => void | Promise<void>;
  infinitePayConfig: InfinitePayConfig;
  onSaveInfinitePayConfig: (config: InfinitePayConfig) => void | Promise<void>;
  instagramCheckConfig?: InstagramCheckConfig;
  onSaveInstagramCheckConfig?: (config: InstagramCheckConfig) => void | Promise<void>;
  whatsappConfig?: WhatsAppConfig;
  onSaveWhatsappConfig?: (config: WhatsAppConfig) => void | Promise<void>;
  supabaseConfig: SupabaseConfig;
  onSaveSupabaseConfig: (config: SupabaseConfig) => void;
  supabaseSqlSchema: string;
  initialSubTab?: SettingsSubTab;
  storageDriver?: BackendStorageDriver;
  dbConnected?: boolean;
  dbWarning?: string;
  onRequireReauth?: () => void;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  smmConfig,
  onSaveSmmConfig,
  infinitePayConfig,
  onSaveInfinitePayConfig,
  instagramCheckConfig = DEFAULT_INSTAGRAM_CHECK_CONFIG,
  onSaveInstagramCheckConfig,
  whatsappConfig = DEFAULT_WHATSAPP_CONFIG,
  onSaveWhatsappConfig,
  supabaseConfig,
  onSaveSupabaseConfig,
  supabaseSqlSchema,
  initialSubTab = 'smm',
  storageDriver,
  dbConnected,
  dbWarning,
  onRequireReauth,
}) => {
  const { showToast } = useToast();

  // Active Sub-Tab: 'smm' | 'pix' | 'security' | 'supabase'
  const [subTab, setSubTab] = useState<SettingsSubTab>(initialSubTab);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // ==========================================
  // 1. SMM CONFIG LOCAL STATE
  // ==========================================
  const [smmUrl, setSmmUrl] = useState(smmConfig.apiUrl || 'https://upmidiass.net/api/v2');
  const [smmKey, setSmmKey] = useState(smmConfig.apiKey || '');
  const [smmServiceIdType, setSmmServiceIdType] = useState<SmmServiceIdType>(
    smmConfig.serviceIdType === 'provider' ? 'provider' : 'internal'
  );
  const [smmEnabled, setSmmEnabled] = useState(smmConfig.enabled !== false);
  const [showSmmKey, setShowSmmKey] = useState(false);
  const [isTestingSmm, setIsTestingSmm] = useState(false);
  const [isSavingSmm, setIsSavingSmm] = useState(false);
  const [smmTestStatus, setSmmTestStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [smmTestMessage, setSmmTestMessage] = useState('');
  const [smmBalanceDisplay, setSmmBalanceDisplay] = useState(smmConfig.balance || '0.00');
  const [smmCurrencyDisplay, setSmmCurrencyDisplay] = useState(smmConfig.currency || 'BRL');

  useEffect(() => {
    setSmmUrl(smmConfig.apiUrl || 'https://upmidiass.net/api/v2');
    setSmmKey(smmConfig.apiKey || '');
    setSmmServiceIdType(smmConfig.serviceIdType === 'provider' ? 'provider' : 'internal');
    setSmmEnabled(smmConfig.enabled !== false);
    if (smmConfig.balance !== undefined) setSmmBalanceDisplay(smmConfig.balance || '0.00');
    if (smmConfig.currency) setSmmCurrencyDisplay(smmConfig.currency);
  }, [smmConfig]);

  const handleTestSmmConnection = async () => {
    setIsTestingSmm(true);
    setSmmTestStatus('idle');
    setSmmTestMessage('');

    try {
      const res = await testSmmConnection(
        smmUrl.trim() || undefined,
        smmKey.trim() || undefined
      );
      if (res.requiresReauth) {
        onRequireReauth?.();
        return;
      }
      if (res.success) {
        setSmmTestStatus('success');
        setSmmTestMessage(
          `Conexão realizada com sucesso! Saldo retornado: ${safeDisplayText(res.currency, 'BRL')} ${safeDisplayText(res.balance, '0.00')}`
        );
        if (res.balance !== undefined) setSmmBalanceDisplay(safeDisplayText(res.balance, '0.00'));
        if (res.currency) setSmmCurrencyDisplay(safeDisplayText(res.currency, 'BRL'));
        showToast('Up Mídias conectado com sucesso!', 'success');
      } else {
        setSmmTestStatus('error');
        setSmmTestMessage(formatError(res.error, 'Falha ao autenticar com Up Mídias.'));
        showToast('Erro ao conectar com Up Mídias.', 'error');
      }
    } catch (err: unknown) {
      setSmmTestStatus('error');
      setSmmTestMessage(formatError(err, 'Erro de conexão.'));
      showToast('Erro de conexão com Up Mídias.', 'error');
    } finally {
      setIsTestingSmm(false);
    }
  };

  const handleSaveSmm = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSmm(true);
    try {
      const updated: SmmConfig = {
        ...smmConfig,
        apiUrl: smmUrl.trim() || 'https://upmidiass.net/api/v2',
        apiKey: smmKey.trim(),
        serviceIdType: smmServiceIdType,
        enabled: smmEnabled,
        balance: smmBalanceDisplay,
        currency: smmCurrencyDisplay,
        lastTestedAt: Date.now(),
      };
      await onSaveSmmConfig(updated);
    } finally {
      setIsSavingSmm(false);
    }
  };

  // ==========================================
  // 2. INFINITEPAY PIX LOCAL STATE
  // ==========================================
  const [merchantName, setMerchantName] = useState(infinitePayConfig.merchantName || 'Social Networks');
  const [handle, setHandle] = useState(infinitePayConfig.handle || 'socialnetworks');
  const [pixKey, setPixKey] = useState(infinitePayConfig.pixKey || '45.123.456/0001-90');
  const [pixApiKey, setPixApiKey] = useState(infinitePayConfig.apiKey || '');
  const [webhookSecret, setWebhookSecret] = useState(infinitePayConfig.webhookSecret || '');
  const [autoVerify, setAutoVerify] = useState(infinitePayConfig.autoVerifyEnabled !== false);
  const [autoVerifySec, setAutoVerifySec] = useState(infinitePayConfig.autoVerifySeconds || 12);
  const [showPixApiKey, setShowPixApiKey] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState(false);
  const [isSavingPix, setIsSavingPix] = useState(false);

  useEffect(() => {
    setMerchantName(infinitePayConfig.merchantName || 'Social Networks');
    setHandle(infinitePayConfig.handle || 'socialnetworks');
    setPixKey(infinitePayConfig.pixKey || '45.123.456/0001-90');
    setPixApiKey(infinitePayConfig.apiKey || '');
    setWebhookSecret(infinitePayConfig.webhookSecret || '');
    setAutoVerify(infinitePayConfig.autoVerifyEnabled !== false);
    setAutoVerifySec(infinitePayConfig.autoVerifySeconds || 12);
  }, [infinitePayConfig]);

  // ==========================================
  // 2C. INSTAGRAM PROFILE CHECK LOCAL STATE
  // ==========================================
  const [igEnabled, setIgEnabled] = useState(instagramCheckConfig.enabled !== false);
  const [igHost, setIgHost] = useState(
    instagramCheckConfig.apiHost ?? DEFAULT_INSTAGRAM_CHECK_CONFIG.apiHost
  );
  const [igKey, setIgKey] = useState(instagramCheckConfig.apiKey || '');
  const [showIgKey, setShowIgKey] = useState(false);
  const [igTestHandle, setIgTestHandle] = useState('@instagram');
  const [isTestingIg, setIsTestingIg] = useState(false);
  const [isSavingIg, setIsSavingIg] = useState(false);
  const [igTestStatus, setIgTestStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [igTestMessage, setIgTestMessage] = useState('');

  useEffect(() => {
    setIgEnabled(instagramCheckConfig.enabled !== false);
    setIgHost(instagramCheckConfig.apiHost ?? DEFAULT_INSTAGRAM_CHECK_CONFIG.apiHost);
    setIgKey(instagramCheckConfig.apiKey || '');
  }, [instagramCheckConfig]);

  const handleToggleInstagramEnabled = async () => {
    const nextEnabled = !igEnabled;
    setIgEnabled(nextEnabled);
    if (onSaveInstagramCheckConfig) {
      await onSaveInstagramCheckConfig({
        ...instagramCheckConfig,
        enabled: nextEnabled,
      });
    }
  };

  const handleTestInstagramConnection = async () => {
    setIsTestingIg(true);
    setIgTestStatus('idle');
    setIgTestMessage('');
    try {
      const res = await testInstagramCheckConnection({
        username: igTestHandle.trim() || 'instagram',
        apiHost: igHost.trim() || undefined,
        apiKey: igKey.trim() || undefined,
      });
      if (res.requiresReauth) {
        onRequireReauth?.();
        return;
      }
      if (res.success) {
        const privacyText = res.is_private ? 'Perfil Privado' : 'Perfil Público';
        const hostNote = res.resolvedHost ? ` via ${res.resolvedHost}` : '';
        setIgTestStatus('success');
        setIgTestMessage(
          `Conexão OK${hostNote}! Retornado @${safeDisplayText(res.username, 'instagram')} (${safeDisplayText(
            res.name,
            ''
          )} · ${privacyText} · ${res.postsCount ?? 0} posts).`
        );
        showToast('API de verificação do Instagram respondeu com sucesso!', 'success');
      } else {
        const errMsg = formatError(
          res.error,
          'Falha ao consultar API de verificação do Instagram.'
        );
        setIgTestStatus('error');
        setIgTestMessage(errMsg);
        showToast('Falha no teste da API de verificação.', 'error');
      }
    } catch (err: unknown) {
      const errMsg = formatError(err, 'Erro inesperado ao testar conexão.');
      setIgTestStatus('error');
      setIgTestMessage(errMsg);
      showToast('Erro de conexão ao testar verificação.', 'error');
    } finally {
      setIsTestingIg(false);
    }
  };

  const handleSaveInstagramCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveInstagramCheckConfig) return;
    setIsSavingIg(true);
    try {
      await onSaveInstagramCheckConfig({
        ...instagramCheckConfig,
        enabled: igEnabled,
        apiHost: igHost.trim(),
        apiKey: igKey.trim(),
        lastTestedAt: Date.now(),
      });
    } finally {
      setIsSavingIg(false);
    }
  };

  // ==========================================
  // 2B. WHATSAPP SUPPORT LOCAL STATE
  // ==========================================
  const [waNumber, setWaNumber] = useState(whatsappConfig.number || DEFAULT_WHATSAPP_CONFIG.number);
  const [waMessage, setWaMessage] = useState(
    whatsappConfig.message || DEFAULT_WHATSAPP_CONFIG.message
  );
  const [isSavingWa, setIsSavingWa] = useState(false);

  useEffect(() => {
    setWaNumber(whatsappConfig.number || DEFAULT_WHATSAPP_CONFIG.number);
    setWaMessage(whatsappConfig.message || DEFAULT_WHATSAPP_CONFIG.message);
  }, [whatsappConfig]);

  const sanitizedWaNumber = waNumber.replace(/\D/g, '');
  const isWaNumberValid = sanitizedWaNumber.length >= 10 && sanitizedWaNumber.length <= 15;
  const waPreviewUrl = `https://wa.me/${
    isWaNumberValid ? sanitizedWaNumber : DEFAULT_WHATSAPP_CONFIG.number
  }?text=${encodeURIComponent(waMessage.trim() || DEFAULT_WHATSAPP_CONFIG.message)}`;

  const handleSaveWhatsapp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isWaNumberValid) {
      showToast('Informe um número de WhatsApp válido com DDI e DDD (10 a 15 dígitos).', 'error');
      return;
    }
    if (!onSaveWhatsappConfig) return;
    setIsSavingWa(true);
    try {
      await onSaveWhatsappConfig({
        number: sanitizedWaNumber,
        message: waMessage.trim() || DEFAULT_WHATSAPP_CONFIG.message,
      });
    } finally {
      setIsSavingWa(false);
    }
  };

  // Bacen auto-detect & QR Code Preview state
  const [detectedType, setDetectedType] = useState<DetectedPixType>('cnpj');
  const [isPixKeyValid, setIsPixKeyValid] = useState(true);
  const [pixTypeLabel, setPixTypeLabel] = useState('CNPJ');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [pixPayloadString, setPixPayloadString] = useState<string>('');

  // Auto-detect Pix type and update QR code on changes
  useEffect(() => {
    const detection = autoDetectPixType(pixKey);
    setDetectedType(detection.type);
    setIsPixKeyValid(detection.isValid);
    setPixTypeLabel(detection.label);

    // Generate Bacen EMV Pix String
    try {
      const payload = buildBacenPixPayload({
        pixKey: pixKey.trim(),
        merchantName: merchantName || 'SOCIAL NETWORKS',
        amount: 19.90,
      });
      setPixPayloadString(payload);

      QRCode.toDataURL(payload, {
        width: 180,
        margin: 1,
        color: {
          dark: '#000000',
          light: '#ffffff',
        },
      })
        .then((url) => setQrCodeDataUrl(url))
        .catch(() => setQrCodeDataUrl(''));
    } catch {
      setQrCodeDataUrl('');
    }
  }, [pixKey, merchantName]);

  const webhookUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/api/webhook/infinitepay`
    : 'https://socialnetworks.vercel.app/api/webhook/infinitepay';

  const handleCopyWebhookUrl = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhookUrl(true);
    setTimeout(() => setCopiedWebhookUrl(false), 2000);
    showToast('URL do Webhook copiada!', 'info');
  };

  const handleSaveInfinitePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPix(true);
    try {
      const updated: InfinitePayConfig = {
        ...infinitePayConfig,
        merchantName: merchantName.trim(),
        handle: handle.trim().replace(/[$@]/g, ''),
        pixKey: pixKey.trim(),
        pixKeyType: (detectedType === 'unknown' ? 'cnpj' : detectedType) as any,
        apiKey: pixApiKey.trim(),
        webhookSecret: webhookSecret.trim(),
        autoVerifyEnabled: autoVerify,
        autoVerifySeconds: Number(autoVerifySec) || 12,
        enabled: true,
      };
      await onSaveInfinitePayConfig(updated);
    } finally {
      setIsSavingPix(false);
    }
  };

  // ==========================================
  // 3. SUPABASE LOCAL STATE
  // ==========================================
  const [supabaseUrl, setSupabaseUrl] = useState(supabaseConfig.supabaseUrl || '');
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(supabaseConfig.supabaseAnonKey || '');
  const [supabaseEnabled, setSupabaseEnabled] = useState(supabaseConfig.enabled || false);
  const [showSupabaseKey, setShowSupabaseKey] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const handleCopySql = () => {
    navigator.clipboard.writeText(supabaseSqlSchema);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
    showToast('Script SQL copiado com sucesso!', 'info');
  };

  const handleSaveSupabase = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: SupabaseConfig = {
      supabaseUrl: supabaseUrl.trim(),
      supabaseAnonKey: supabaseAnonKey.trim(),
      enabled: supabaseEnabled,
    };
    onSaveSupabaseConfig(updated);
    showToast('Credenciais do Supabase salvas!', 'success');
  };

  // ==========================================
  // 4. ADMIN SECURITY & CREDENTIALS STATE
  // ==========================================
  const [credInfo, setCredInfo] = useState<AdminCredentialInfo | null>(null);
  const [isLoadingCredInfo, setIsLoadingCredInfo] = useState(false);
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('');
  const [showNewAdminPassword, setShowNewAdminPassword] = useState(false);
  const [showConfirmAdminPassword, setShowConfirmAdminPassword] = useState(false);
  const [isSavingCreds, setIsSavingCreds] = useState(false);
  const [credFeedback, setCredFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    requiresReauth?: boolean;
  } | null>(null);

  useEffect(() => {
    if (subTab !== 'security') return;
    let active = true;
    setIsLoadingCredInfo(true);
    getAdminCredentialInfo()
      .then((info) => {
        if (!active) return;
        setCredInfo(info);
        setNewAdminUsername((prev) => (prev.trim() ? prev : info.username));
      })
      .catch(() => {
        // fallback silently
      })
      .finally(() => {
        if (active) setIsLoadingCredInfo(false);
      });
    return () => {
      active = false;
    };
  }, [subTab]);

  const passwordsMismatch =
    confirmAdminPassword.length > 0 && newAdminPassword.trim() !== confirmAdminPassword.trim();

  const handleSaveAdminCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredFeedback(null);
    setIsSavingCreds(true);

    try {
      const res = await saveAdminCredentials({
        newUsername: newAdminUsername,
        newPassword: newAdminPassword,
        confirmPassword: confirmAdminPassword,
      });

      if (res.success && res.info) {
        const cleanUsername = safeDisplayText(res.info.username, 'admin');
        setCredInfo(res.info);
        setNewAdminUsername(cleanUsername);
        setNewAdminPassword('');
        setConfirmAdminPassword('');
        setShowNewAdminPassword(false);
        setShowConfirmAdminPassword(false);
        const cloudNote = res.savedToSupabase
          ? ' Sincronizado também com o Supabase.'
          : '';
        setCredFeedback({
          type: 'success',
          message: `Credenciais atualizadas com sucesso! O login em /adm já valida o usuário "${cleanUsername}" e a nova senha.${cloudNote}`,
        });
        showToast('Novas credenciais de administrador salvas!', 'success');
      } else {
        const errMsg = formatError(res.error, 'Não foi possível salvar as novas credenciais.');
        setCredFeedback({
          type: 'error',
          message: errMsg,
          requiresReauth: res.requiresReauth,
        });
        showToast(errMsg, 'error');
      }
    } catch (err: unknown) {
      const message = formatError(err, 'Erro inesperado ao salvar as credenciais.');
      setCredFeedback({ type: 'error', message });
      showToast(message, 'error');
    } finally {
      setIsSavingCreds(false);
    }
  };

  const storageSourceLabel: Record<AdminCredentialInfo['storageSource'], string> = {
    postgres: 'PostgreSQL (Vercel / Neon)',
    server: 'Servidor (Hash seguro)',
    supabase: 'Supabase + Navegador',
    local: 'Navegador (Hash local)',
    default: 'Padrão inicial',
  };

  const activeDbLabel =
    storageDriver === 'postgres'
      ? 'PostgreSQL (Vercel / Neon)'
      : storageDriver === 'supabase'
      ? 'Supabase (Nuvem)'
      : storageDriver === 'local'
      ? 'Arquivo JSON local'
      : storageDriver === 'ephemeral'
      ? 'Temporário (configure POSTGRES_URL na Vercel)'
      : 'Sincronização automática';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="p-5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 shadow-sm">
        <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
          <Settings className="w-6 h-6 text-purple-400" />
          <span>Configurações & Chaves de Integração</span>
        </h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Gerencie a integração com a Up Mídias (SMM), o Gateway Pix InfinitePay, a Segurança & Acesso ADM e o banco de dados.
        </p>
      </div>

      {/* =========================================================================
          SUB-NAVEGAÇÃO EM 4 BLOCOS BEM DIVIDIDOS
          ========================================================================= */}
      <div
        role="tablist"
        aria-label="Seções de configuração"
        className="flex items-center gap-2 p-1.5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 overflow-x-auto no-scrollbar"
      >
        {/* Bloco 1: Up Mídias */}
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'smm'}
          onClick={() => setSubTab('smm')}
          className={`flex-1 min-w-fit shrink-0 whitespace-nowrap py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
            subTab === 'smm'
              ? 'bg-purple-600 text-white shadow-lg shadow-purple-950/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Zap className="w-4 h-4 text-purple-300 shrink-0" />
          <span>API Up Mídias (SMM)</span>
        </button>

        {/* Bloco 2: InfinitePay */}
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'pix'}
          onClick={() => setSubTab('pix')}
          className={`flex-1 min-w-fit shrink-0 whitespace-nowrap py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
            subTab === 'pix'
              ? 'bg-purple-600 text-white shadow-lg shadow-purple-950/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <CreditCard className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>Gateway InfinitePay (Pix)</span>
        </button>

        {/* Bloco 3: Verificação de Perfil (Instagram) */}
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'instagram'}
          onClick={() => setSubTab('instagram')}
          className={`flex-1 min-w-fit shrink-0 whitespace-nowrap py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
            subTab === 'instagram'
              ? 'bg-purple-600 text-white shadow-lg shadow-purple-950/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Instagram className="w-4 h-4 text-pink-400 shrink-0" />
          <span>Verificação Instagram</span>
        </button>

        {/* Bloco 4: WhatsApp Suporte */}
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'whatsapp'}
          onClick={() => setSubTab('whatsapp')}
          className={`flex-1 min-w-fit shrink-0 whitespace-nowrap py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
            subTab === 'whatsapp'
              ? 'bg-purple-600 text-white shadow-lg shadow-purple-950/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <MessageCircle className="w-4 h-4 text-[#25D366] shrink-0" />
          <span>WhatsApp Suporte</span>
        </button>

        {/* Bloco 4: Segurança & Acesso ADM */}
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'security'}
          onClick={() => setSubTab('security')}
          className={`flex-1 min-w-fit shrink-0 whitespace-nowrap py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
            subTab === 'security'
              ? 'bg-purple-600 text-white shadow-lg shadow-purple-950/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Lock className="w-4 h-4 text-amber-300 shrink-0" />
          <span>Segurança & Acesso ADM</span>
        </button>

        {/* Bloco 5: Banco de Dados */}
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'supabase'}
          onClick={() => setSubTab('supabase')}
          className={`flex-1 min-w-fit shrink-0 whitespace-nowrap py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
            subTab === 'supabase'
              ? 'bg-purple-600 text-white shadow-lg shadow-purple-950/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Database className="w-4 h-4 text-cyan-300 shrink-0" />
          <span>Banco de Dados</span>
        </button>
      </div>

      {/* =========================================================================
          BLOCO 1: API UP MÍDIAS (SMM)
          ========================================================================= */}
      {subTab === 'smm' && (
        <div className="p-5 sm:p-7 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800 flex-wrap gap-2">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <Zap className="w-5 h-5 text-purple-400" />
                <span>Integração com API Up Mídias (SMM v2)</span>
              </h2>
              <p className="text-xs text-slate-400">
                Conecte seu painel para consulta de saldo em tempo real e despacho automático de seguidores, curtidas e views.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-400">
                {smmEnabled ? 'Envio Automático Ativo' : 'Pausado'}
              </span>
              <button
                type="button"
                onClick={() => setSmmEnabled(!smmEnabled)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  smmEnabled ? 'bg-purple-600' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                    smmEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Real-Time Balance Display Card */}
          <div className="p-4 rounded-xl bg-gradient-to-r from-purple-950/50 via-indigo-950/30 to-[#0A0E1A] border border-purple-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold text-purple-300 uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-purple-400" />
                <span>Saldo em Tempo Real no Fornecedor</span>
              </span>
              <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono tabular-nums tracking-tight mt-1">
                {smmCurrencyDisplay === 'USD' ? '$' : 'R$'}{' '}
                {parseFloat(smmBalanceDisplay || '0').toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Utilizado para criação de ordens instantâneas na Up Mídias.
              </p>
            </div>

            <button
              type="button"
              onClick={handleTestSmmConnection}
              disabled={isTestingSmm}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-md shadow-purple-950/40 transition-all cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTestingSmm ? 'animate-spin' : ''}`} />
              <span>{isTestingSmm ? 'Consultando...' : 'Testar Conexão & Saldo'}</span>
            </button>
          </div>

          {/* Test Status Feedback Alert */}
          {smmTestStatus !== 'idle' && (
            <div
              className={`p-3.5 rounded-xl text-xs flex items-start gap-2.5 ${
                smmTestStatus === 'success'
                  ? 'bg-emerald-950/50 border border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/50 border border-rose-500/40 text-rose-200'
              }`}
            >
              {smmTestStatus === 'success' ? (
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="leading-snug">{safeDisplayText(smmTestMessage)}</div>
            </div>
          )}

          {/* SMM Configuration Form */}
          <form onSubmit={handleSaveSmm} className="space-y-4">
            {/* API URL v2 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  URL da API v2 Up Mídias
                </label>
                <span className="text-[11px] text-slate-500">Padrão: https://upmidiass.net/api/v2</span>
              </div>
              <input
                type="url"
                required
                value={smmUrl}
                onChange={(e) => setSmmUrl(e.target.value)}
                placeholder="https://upmidiass.net/api/v2"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* Chave API com Mostrar/Ocultar Senha */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                Chave de API (API Key) Up Mídias
              </label>
              <div className="relative">
                <input
                  type={showSmmKey ? 'text' : 'password'}
                  value={smmKey}
                  onChange={(e) => setSmmKey(e.target.value)}
                  placeholder="Cole sua Chave de API aqui (ou use UPMIDIAS_API_KEY na Vercel)"
                  className="w-full pl-3.5 pr-11 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                />
                <button
                  type="button"
                  onClick={() => setShowSmmKey(!showSmmKey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 rounded cursor-pointer"
                  title={showSmmKey ? 'Ocultar chave' : 'Mostrar chave'}
                >
                  {showSmmKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Salva de forma persistente no banco de dados. Se deixar em branco, o servidor usa a variável <span className="font-mono text-slate-400">UPMIDIAS_API_KEY</span> configurada na Vercel.
              </p>
            </div>

            {/* Tipo de ID do Serviço (service_id_type) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label
                  htmlFor="smm-service-id-type-select"
                  className="block text-xs font-bold text-slate-300 uppercase tracking-wider"
                >
                  Tipo de ID do Serviço (<span className="font-mono text-purple-300 normal-case">service_id_type</span>)
                </label>
                <span className="text-[11px] text-slate-500">Padrão Up Mídias: internal</span>
              </div>
              <select
                id="smm-service-id-type-select"
                value={smmServiceIdType}
                onChange={(e) =>
                  setSmmServiceIdType(e.target.value === 'provider' ? 'provider' : 'internal')
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
              >
                <option value="internal">internal — ID da lista de serviços (action=services)</option>
                <option value="provider">provider — ID numérico do fornecedor original</option>
              </select>
              <p className="text-[11px] text-slate-500">
                Enviado automaticamente no parâmetro <span className="font-mono text-slate-400">service_id_type</span> em todos os pedidos (também pode ser personalizado por pacote).
              </p>
            </div>

            {/* Save Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSavingSmm}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-purple-950/40 transition-all cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingSmm ? 'Salvando...' : 'Salvar Configurações Up Mídias'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================================
          BLOCO 2: GATEWAY INFINITEPAY (PIX)
          ========================================================================= */}
      {subTab === 'pix' && (
        <div className="p-5 sm:p-7 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="pb-3 border-b border-slate-800">
            <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-emerald-400" />
              <span>Gateway de Pagamentos InfinitePay (Pix 24h)</span>
            </h2>
            <p className="text-xs text-slate-400">
              Detector automático de Chave Pix (CNPJ, CPF, Celular, Email, Aleatória), validador Bacen e webhook.
            </p>
          </div>

          <form onSubmit={handleSaveInfinitePay} className="space-y-5">
            {/* Row 1: Razão Social & Handle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Razão Social / Nome do Comerciante
                </label>
                <input
                  type="text"
                  required
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  placeholder="Ex: Social Networks Ltda"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Tag / Handle InfinitePay
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-bold">
                    $
                  </span>
                  <input
                    type="text"
                    required
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="socialnetworks"
                    className="w-full pl-7 pr-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>
            </div>

            {/* Row 2: Chave Pix com DETECTOR AUTOMÁTICO DE TIPO */}
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <label className="block text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Chave Pix (Detector Automático de Tipo)</span>
                </label>

                {/* Badge de detecção automática */}
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Tipo: {pixTypeLabel}
                  </span>
                  {isPixKeyValid ? (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center gap-1">
                      <CheckCircle className="w-3 h-3" />
                      <span>Bacen Válido</span>
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      <span>Verifique o Formato</span>
                    </span>
                  )}
                </div>
              </div>

              <input
                type="text"
                required
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                placeholder="Digite CNPJ, CPF, Celular, E-mail ou Chave Aleatória EVP..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-emerald-200 text-xs sm:text-sm font-mono focus:outline-none focus:border-emerald-400"
              />

              <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
                <span>Formatos suportados:</span>
                <span className="text-slate-300 font-mono">CNPJ (14 dígitos)</span>
                <span>·</span>
                <span className="text-slate-300 font-mono">CPF (11 dígitos)</span>
                <span>·</span>
                <span className="text-slate-300 font-mono">Celular (+55...)</span>
                <span>·</span>
                <span className="text-slate-300 font-mono">E-mail</span>
                <span>·</span>
                <span className="text-slate-300 font-mono">Aleatória / EVP</span>
              </div>
            </div>

            {/* PREVIEW DO VALIDADOR BACEN COM QR CODE */}
            <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 to-[#0A0E1A] border border-slate-800 flex flex-col sm:flex-row items-center gap-5">
              {/* QR Code Container */}
              <div className="w-36 h-36 bg-white p-2 rounded-xl shrink-0 flex items-center justify-center shadow-md">
                {qrCodeDataUrl ? (
                  <img
                    src={qrCodeDataUrl}
                    alt="Preview QR Code Bacen Pix"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <QrCode className="w-16 h-16 text-slate-400" />
                )}
              </div>

              {/* QR Code details */}
              <div className="space-y-1.5 flex-1 w-full">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Validador Bacen & Preview QR Code Dinâmico
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Payload padrão EMVCo br.gov.bcb.pix gerado em tempo real com CRC16 validado.
                </p>
                <div className="p-2 rounded-lg bg-slate-950 font-mono text-[10px] text-slate-400 break-all border border-slate-800/80 max-h-16 overflow-y-auto">
                  {pixPayloadString || 'Aguardando chave Pix válida...'}
                </div>
              </div>
            </div>

            {/* Row 3: Token de API & Webhook Secret */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Token API */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Token de API InfinitePay (API Key)
                </label>
                <div className="relative">
                  <input
                    type={showPixApiKey ? 'text' : 'password'}
                    value={pixApiKey}
                    onChange={(e) => setPixApiKey(e.target.value)}
                    placeholder="inf_live_..."
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPixApiKey(!showPixApiKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 rounded cursor-pointer"
                  >
                    {showPixApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Webhook Secret */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Webhook Secret (Segredo de Validação)
                </label>
                <div className="relative">
                  <input
                    type={showWebhookSecret ? 'text' : 'password'}
                    value={webhookSecret}
                    onChange={(e) => setWebhookSecret(e.target.value)}
                    placeholder="whsec_..."
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 rounded cursor-pointer"
                  >
                    {showWebhookSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Webhook URL para cópia */}
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-300 font-bold">
                <span>URL de Webhook InfinitePay (Notificações Pix)</span>
                <button
                  type="button"
                  onClick={handleCopyWebhookUrl}
                  className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300 text-xs font-semibold cursor-pointer"
                >
                  {copiedWebhookUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedWebhookUrl ? 'URL Copiada!' : 'Copiar URL'}</span>
                </button>
              </div>
              <div className="p-2 rounded-lg bg-slate-950 font-mono text-xs text-slate-300 break-all border border-slate-800">
                {webhookUrl}
              </div>
            </div>

            {/* Verificação Automática do Pix Switch */}
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-white block">
                  Sondagem e Verificação Automática do Pix
                </span>
                <span className="text-[11px] text-slate-400">
                  Verifica o recebimento bancário e atualiza o status para o cliente sem recarregar a tela.
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="3"
                  max="60"
                  value={autoVerifySec}
                  onChange={(e) => setAutoVerifySec(parseInt(e.target.value, 10) || 12)}
                  className="w-14 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white font-mono text-xs text-center"
                  title="Intervalo em segundos"
                />
                <span className="text-xs text-slate-400">seg</span>
                <button
                  type="button"
                  onClick={() => setAutoVerify(!autoVerify)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    autoVerify ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                      autoVerify ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Save Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSavingPix}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-lg shadow-emerald-950/40 transition-all cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingPix ? 'Salvando...' : 'Salvar Configurações InfinitePay'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================================
          BLOCO 2C: VERIFICAÇÃO DE PERFIL (INSTAGRAM)
          ========================================================================= */}
      {subTab === 'instagram' && (
        <div className="p-5 sm:p-7 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800 flex-wrap gap-3">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <Instagram className="w-5 h-5 text-pink-400" />
                <span>Verificação de Perfil (Instagram)</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Configure a API RapidAPI para verificar contas públicas, exibir foto e permitir seleção/divisão de posts no checkout.
              </p>
            </div>

            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800">
              <span className="text-xs font-bold text-slate-200">
                Verificação de Perfil Ativa:
              </span>
              <span
                className={`text-xs font-bold ${
                  igEnabled ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {igEnabled ? 'Ligado' : 'Desligado'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={igEnabled}
                aria-label="Verificação de Perfil Ativa"
                onClick={() => void handleToggleInstagramEnabled()}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 ${
                  igEnabled ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                    igEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {!igEnabled && (
            <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>Verificação desativada na loja:</strong> o botão &quot;Verificar Perfil&quot; e a grade de posts ficam ocultos no checkout. O cliente informa apenas o @ ou link da publicação e segue direto para o pagamento Pix (ordem única para a API SMM).
              </div>
            </div>
          )}

          {/* Quick Connection Tester */}
          <div className="p-4 rounded-xl bg-gradient-to-r from-pink-950/35 via-purple-950/25 to-[#0A0E1A] border border-pink-500/30 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-pink-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5" />
                  <span>Testar Conexão com a API</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Consulte um @ rápido usando o Host e a Chave digitados abaixo antes de ativar na vitrine.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  value={igTestHandle}
                  onChange={(e) => setIgTestHandle(e.target.value)}
                  placeholder="@instagram"
                  aria-label="Usuário para teste de conexão"
                  className="w-36 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-pink-400"
                />
                <button
                  type="button"
                  onClick={() => void handleTestInstagramConnection()}
                  disabled={isTestingIg}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold shadow-md shadow-pink-950/40 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingIg ? 'animate-spin' : ''}`} />
                  <span>{isTestingIg ? 'Testando...' : 'Testar Conexão'}</span>
                </button>
              </div>
            </div>

            {igTestStatus !== 'idle' && (
              <div
                role="status"
                className={`p-3 rounded-xl text-xs flex items-start gap-2.5 ${
                  igTestStatus === 'success'
                    ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-200'
                    : 'bg-rose-950/60 border border-rose-500/40 text-rose-200'
                }`}
              >
                {igTestStatus === 'success' ? (
                  <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="leading-snug">{safeDisplayText(igTestMessage)}</div>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveInstagramCheck} className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between flex-wrap gap-1">
                <label
                  htmlFor="ig-api-host"
                  className="block text-xs font-bold text-slate-300 uppercase tracking-wider"
                >
                  Link / URL Base ou Host da API
                </label>
                <span className="text-[11px] text-slate-500">
                  Padrão: instagram-scraper-api2.p.rapidapi.com
                </span>
              </div>
              <input
                id="ig-api-host"
                type="text"
                value={igHost}
                onChange={(e) => setIgHost(e.target.value)}
                placeholder="https://instagram-scraper-api2.p.rapidapi.com ou instagram-scraper-api2.p.rapidapi.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-pink-500"
              />
              <p className="text-[11px] text-slate-500">
                Aceita o link completo com <span className="font-mono text-slate-400">https://</span> ou apenas o domínio (compatível com Instagram Scraper API2 e RocketAPI). Se vazio, usa <span className="font-mono text-slate-400">RAPIDAPI_HOST</span> da Vercel.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ig-api-key"
                className="block text-xs font-bold text-slate-300 uppercase tracking-wider"
              >
                Chave da API (X-RapidAPI-Key)
              </label>
              <div className="relative">
                <input
                  id="ig-api-key"
                  type={showIgKey ? 'text' : 'password'}
                  value={igKey}
                  onChange={(e) => setIgKey(e.target.value)}
                  placeholder="Cole sua X-RapidAPI-Key aqui (ou use RAPIDAPI_KEY na Vercel)"
                  className="w-full pl-3.5 pr-11 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-pink-500"
                />
                <button
                  type="button"
                  onClick={() => setShowIgKey(!showIgKey)}
                  aria-label={showIgKey ? 'Ocultar chave RapidAPI' : 'Mostrar chave RapidAPI'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 rounded cursor-pointer"
                  title={showIgKey ? 'Ocultar chave' : 'Mostrar chave'}
                >
                  {showIgKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Salva de forma persistente no banco de dados. Se deixar em branco, o servidor usa a variável <span className="font-mono text-slate-400">RAPIDAPI_KEY</span> configurada na Vercel.
              </p>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSavingIg}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 hover:from-pink-500 hover:to-purple-500 text-white text-xs font-bold shadow-lg shadow-pink-950/40 transition-all cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingIg ? 'Salvando...' : 'Salvar Verificação de Perfil'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================================
          BLOCO 2B: WHATSAPP SUPORTE
          ========================================================================= */}
      {subTab === 'whatsapp' && (
        <div className="p-5 sm:p-7 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="pb-3 border-b border-slate-800">
            <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-[#25D366]" />
              <span>WhatsApp de Suporte da Loja</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Define o número e a mensagem inicial do botão flutuante, do checkout e da página de acompanhamento de pedidos.
            </p>
          </div>

          <form onSubmit={handleSaveWhatsapp} className="space-y-4 max-w-xl">
            <div className="space-y-1.5">
              <label
                htmlFor="wa-support-number"
                className="block text-xs font-bold text-slate-300 uppercase tracking-wider"
              >
                Número WhatsApp (DDI + DDD + Número)
              </label>
              <input
                id="wa-support-number"
                type="tel"
                required
                value={waNumber}
                onChange={(e) => setWaNumber(e.target.value.replace(/[^\d+\s()-]/g, ''))}
                placeholder="5541991945636"
                className={`w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border text-white text-xs sm:text-sm font-mono focus:outline-none ${
                  waNumber && !isWaNumberValid
                    ? 'border-rose-500/80 focus:border-rose-400'
                    : 'border-slate-700/80 focus:border-[#25D366]'
                }`}
              />
              <p className="text-[11px] text-slate-500">
                Apenas dígitos no formato internacional. Ex.: Brasil (<span className="font-mono">55</span>) + DDD (<span className="font-mono">41</span>) + número → <span className="font-mono text-slate-300">5541991945636</span>.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="wa-support-message"
                className="block text-xs font-bold text-slate-300 uppercase tracking-wider"
              >
                Mensagem Inicial Padrão
              </label>
              <textarea
                id="wa-support-message"
                rows={3}
                maxLength={400}
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
                placeholder="Olá! Vim pelo site Social Networks e preciso de suporte."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm focus:outline-none focus:border-[#25D366] resize-none"
              />
            </div>

            {/* Live link preview */}
            <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Prévia do link gerado
                </span>
                <a
                  href={waPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#25D366] hover:underline"
                >
                  <span>Testar link</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300 break-all">
                {waPreviewUrl}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSavingWa || !isWaNumberValid}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-slate-950 text-xs font-extrabold shadow-lg shadow-[#25D366]/20 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingWa ? 'Salvando...' : 'Salvar WhatsApp'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================================
          BLOCO 3: BANCO DE DADOS (POSTGRES / SUPABASE)
          ========================================================================= */}
      {subTab === 'supabase' && (
        <div className="p-5 sm:p-7 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800 flex-wrap gap-2">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <Database className="w-5 h-5 text-cyan-400" />
                <span>Banco de Dados (PostgreSQL / Supabase)</span>
              </h2>
              <p className="text-xs text-slate-400">
                Persistência ativa no servidor: <strong className="text-cyan-300">{safeDisplayText(activeDbLabel)}</strong>. As tabelas no PostgreSQL são criadas automaticamente quando <span className="font-mono">POSTGRES_URL</span> ou <span className="font-mono">DATABASE_URL</span> estiverem vinculadas na Vercel.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-400">
                {supabaseEnabled ? 'Supabase Ativo' : 'Desativado'}
              </span>
              <button
                type="button"
                onClick={() => setSupabaseEnabled(!supabaseEnabled)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  supabaseEnabled ? 'bg-cyan-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                    supabaseEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {dbConnected === false && (
            <div className="p-3.5 rounded-xl bg-amber-950/35 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                {safeDisplayText(
                  dbWarning,
                  'Banco de dados externo ainda não conectado. Vincule POSTGRES_URL / DATABASE_URL na Vercel ou preencha os dados do Supabase abaixo.'
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSaveSupabase} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  URL do Projeto Supabase
                </label>
                <input
                  type="url"
                  value={supabaseUrl}
                  onChange={(e) => setSupabaseUrl(e.target.value)}
                  placeholder="https://xyzproject.supabase.co"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Chave Anon / API Key Supabase
                </label>
                <div className="relative">
                  <input
                    type={showSupabaseKey ? 'text' : 'password'}
                    value={supabaseAnonKey}
                    onChange={(e) => setSupabaseAnonKey(e.target.value)}
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5..."
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSupabaseKey(!showSupabaseKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 rounded cursor-pointer"
                  >
                    {showSupabaseKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Script SQL das Tabelas com Botão de Cópia */}
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-cyan-400" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Script SQL das Tabelas (pedidos & pacotes)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleCopySql}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/70 text-cyan-300 hover:text-white border border-cyan-800/60 text-xs font-bold transition-all cursor-pointer shadow-sm"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? 'SQL Copiado!' : 'Copiar Script SQL'}</span>
                </button>
              </div>

              <div className="relative rounded-lg bg-slate-950 border border-slate-800 max-h-48 overflow-y-auto p-3">
                <pre className="text-[11px] font-mono text-cyan-200/90 leading-relaxed whitespace-pre">
                  {supabaseSqlSchema}
                </pre>
              </div>
            </div>

            {/* Save Button */}
            <div className="pt-2">
              <button
                type="submit"
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-cyan-950/40 transition-all cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Salvar Credenciais Supabase</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================================
          BLOCO 4: SEGURANÇA & ACESSO ADM
          ========================================================================= */}
      {subTab === 'security' && (
        <div className="p-5 sm:p-7 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="pb-3 border-b border-slate-800 flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                <span>Segurança & Acesso ADM</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Altere o usuário e a senha/PIN mestre utilizados na tela de login da rota <span className="font-mono text-slate-300">/adm</span>.
              </p>
            </div>
          </div>

          {/* Active Credential Status Card */}
          <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Credencial Ativa
                </span>
                {isLoadingCredInfo ? (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    Carregando...
                  </span>
                ) : credInfo?.isCustom ? (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Personalizada
                  </span>
                ) : (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    Padrão inicial
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-sm text-white">
                <User className="w-4 h-4 text-purple-400 shrink-0" />
                <span className="text-slate-400 text-xs">Usuário atual:</span>
                <span className="font-mono font-bold text-white">
                  {safeDisplayText(credInfo?.username, 'admin')}
                </span>
              </div>

              <div className="flex items-center gap-3 text-[11px] text-slate-400 flex-wrap pt-0.5">
                {credInfo && (
                  <span>
                    Armazenamento:{' '}
                    <strong className="text-slate-300">
                      {safeDisplayText(storageSourceLabel[credInfo.storageSource], 'Padrão inicial')}
                    </strong>
                  </span>
                )}
                {credInfo?.updatedAt && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-500" />
                    Atualizado em {new Date(credInfo.updatedAt).toLocaleString('pt-BR')}
                  </span>
                )}
              </div>
            </div>

            <div className="text-[11px] text-slate-400 sm:text-right max-w-xs leading-relaxed">
              As senhas são salvas exclusivamente em formato criptografado (hash com sal). Ao salvar novas credenciais, o acesso padrão inicial é substituído imediatamente.
            </div>
          </div>

          {dbConnected === false && (
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                {safeDisplayText(
                  dbWarning,
                  'Banco de dados externo ainda não conectado. O acesso inicial padrão (admin / 7782) permanece ativo.'
                )}
              </div>
            </div>
          )}

          {/* Env-managed warning notice */}
          {credInfo?.envManaged && (
            <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                As credenciais estão gerenciadas pelas variáveis de ambiente <span className="font-mono font-semibold">ADMIN_USER</span> e <span className="font-mono font-semibold">ADMIN_PASSWORD</span> no servidor. Atualize esses valores nas configurações de ambiente da hospedagem para alterá-las.
              </div>
            </div>
          )}

          {/* Feedback Alert */}
          {credFeedback && (
            <div
              role="status"
              className={`p-3.5 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                credFeedback.type === 'success'
                  ? 'bg-emerald-950/50 border border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/50 border border-rose-500/40 text-rose-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {credFeedback.type === 'success' ? (
                  <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <span className="leading-snug">{safeDisplayText(credFeedback.message)}</span>
              </div>

              {credFeedback.requiresReauth && onRequireReauth && (
                <button
                  type="button"
                  onClick={onRequireReauth}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Fazer login novamente</span>
                </button>
              )}
            </div>
          )}

          {/* Update Credentials Form */}
          <form onSubmit={handleSaveAdminCredentials} className="space-y-4 max-w-xl">
            {/* Field 1: Novo Usuário do Administrador */}
            <div className="space-y-1.5">
              <label
                htmlFor="admin-new-username"
                className="block text-xs font-bold text-slate-300 uppercase tracking-wider"
              >
                Novo Usuário do Administrador
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-new-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={50}
                  autoComplete="username"
                  disabled={isSavingCreds || Boolean(credInfo?.envManaged)}
                  value={newAdminUsername}
                  onChange={(e) => {
                    setNewAdminUsername(e.target.value);
                    if (credFeedback) setCredFeedback(null);
                  }}
                  placeholder="Ex: admin.social"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500 focus-visible:ring-2 focus-visible:ring-purple-500/40 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Use de 3 a 50 caracteres (letras, números, ponto, traço ou underline).
              </p>
            </div>

            {/* Field 2: Nova Senha / PIN Mestre */}
            <div className="space-y-1.5">
              <label
                htmlFor="admin-new-password"
                className="block text-xs font-bold text-slate-300 uppercase tracking-wider"
              >
                Nova Senha / PIN Mestre
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-new-password"
                  type={showNewAdminPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  maxLength={128}
                  autoComplete="new-password"
                  disabled={isSavingCreds || Boolean(credInfo?.envManaged)}
                  value={newAdminPassword}
                  onChange={(e) => {
                    setNewAdminPassword(e.target.value);
                    if (credFeedback) setCredFeedback(null);
                  }}
                  placeholder="Digite a nova senha ou PIN mestre"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500 focus-visible:ring-2 focus-visible:ring-purple-500/40 disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowNewAdminPassword((v) => !v)}
                  aria-label={showNewAdminPassword ? 'Ocultar nova senha' : 'Mostrar nova senha'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 rounded cursor-pointer"
                >
                  {showNewAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Mínimo de 4 caracteres. Recomendamos combinar letras e números para maior segurança.
              </p>
            </div>

            {/* Field 3: Confirmar Nova Senha */}
            <div className="space-y-1.5">
              <label
                htmlFor="admin-confirm-password"
                className="block text-xs font-bold text-slate-300 uppercase tracking-wider"
              >
                Confirmar Nova Senha
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-confirm-password"
                  type={showConfirmAdminPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  maxLength={128}
                  autoComplete="new-password"
                  disabled={isSavingCreds || Boolean(credInfo?.envManaged)}
                  value={confirmAdminPassword}
                  onChange={(e) => {
                    setConfirmAdminPassword(e.target.value);
                    if (credFeedback) setCredFeedback(null);
                  }}
                  placeholder="Repita a nova senha ou PIN mestre"
                  className={`w-full pl-10 pr-11 py-2.5 rounded-xl bg-slate-900 border text-white text-xs sm:text-sm font-mono focus:outline-none focus-visible:ring-2 disabled:opacity-50 ${
                    passwordsMismatch
                      ? 'border-rose-500/80 focus:border-rose-400 focus-visible:ring-rose-500/40'
                      : 'border-slate-700/80 focus:border-purple-500 focus-visible:ring-purple-500/40'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmAdminPassword((v) => !v)}
                  aria-label={showConfirmAdminPassword ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 rounded cursor-pointer"
                >
                  {showConfirmAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {passwordsMismatch && (
                <p className="text-[11px] text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>As senhas digitadas não conferem.</span>
                </p>
              )}
            </div>

            {/* Save Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSavingCreds || passwordsMismatch || Boolean(credInfo?.envManaged)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-purple-950/40 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingCreds ? 'Salvando...' : 'Salvar Novas Credenciais'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
