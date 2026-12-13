import React, { useState, useEffect, useCallback } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import {
  PackageItem,
  InfinitePayConfig,
  InstagramCheckConfig,
  Pedido,
  SmmConfig,
  SupabaseConfig,
  WhatsAppConfig,
} from '../types';
import { useToast } from './Toast';
import {
  getSavedSmmConfig,
  saveSmmConfig,
  testSmmConnection,
  sendOrderToSmm,
  checkSmmOrderStatus,
  syncAllSmmOrders
} from '../services/smmService';
import {
  fetchPedidos,
  updatePedido,
  getSavedSupabaseConfig,
  saveSupabaseConfig,
  SUPABASE_SQL_SCHEMA
} from '../services/supabaseService';
import {
  BackendStorageDriver,
  DEFAULT_INSTAGRAM_CHECK_CONFIG,
  fetchAdminSettingsFromServer,
  fetchPublicStoreSettings,
  saveAdminSettingsToServer,
} from '../services/settingsService';
import { getAdminAuthHeaders } from '../services/adminTokenStore';
import { safeParseJsonResponse } from '../utils/safeFetchJson';
import { formatError, safeDisplayText } from '../utils/formatError';
import { formatInstagramTarget } from '../utils/infinitePayValidator';

import { AdminSidebar, AdminTab } from './admin/AdminSidebar';
import { AdminMobileNav } from './admin/AdminMobileNav';
import { DashboardSection } from './admin/DashboardSection';
import { PackagesSection } from './admin/PackagesSection';
import { OrdersSection } from './admin/OrdersSection';
import { SettingsSection, SettingsSubTab } from './admin/SettingsSection';
import { OrderDetailsModal } from './admin/OrderDetailsModal';
import { LogoutConfirmModal } from './admin/LogoutConfirmModal';
import { ResendConfirmModal } from './admin/ResendConfirmModal';

interface AdminPanelProps {
  packages: PackageItem[];
  onSavePackage: (pkg: PackageItem) => void;
  onDeletePackage: (id: string) => void;
  onToggleActive: (id: string) => void;
  onResetDefaults: () => void;
  onSyncPackagesFromServer?: (packages: PackageItem[]) => void;
  onGoToStore: () => void;
  onLogout?: () => void;
  onRequireReauth?: () => void;
  infinitePayConfig: InfinitePayConfig;
  onUpdateInfinitePayConfig: (config: InfinitePayConfig) => void;
  whatsappConfig: WhatsAppConfig;
  onUpdateWhatsappConfig: (config: WhatsAppConfig) => void;
  onUpdateInstagramCheckEnabled?: (enabled: boolean) => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  packages,
  onSavePackage,
  onDeletePackage,
  onToggleActive,
  onResetDefaults,
  onSyncPackagesFromServer,
  onGoToStore,
  onLogout,
  onRequireReauth,
  infinitePayConfig,
  onUpdateInfinitePayConfig,
  whatsappConfig,
  onUpdateWhatsappConfig,
  onUpdateInstagramCheckEnabled,
}) => {
  const { showToast } = useToast();

  // Active Tab: 'dashboard' | 'packages' | 'orders' | 'settings'
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');

  // SubTab for Settings when navigating from quick actions
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTab>('smm');

  // Open creation form flag when navigated from Dashboard "Criar Pacote"
  const [openPackageFormOnLoad, setOpenPackageFormOnLoad] = useState(false);

  // Logout modal state
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  // Selected order for detailed modal
  const [selectedOrderForModal, setSelectedOrderForModal] = useState<Pedido | null>(null);

  // Confirmation modal for manually resending an order that already has a recorded SMM order ID
  const [resendConfirmOrder, setResendConfirmOrder] = useState<Pedido | null>(null);

  // ==========================================
  // ORDERS (PEDIDOS) STATE
  // ==========================================
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [isLoadingPedidos, setIsLoadingPedidos] = useState(false);
  const [isResendingSmmId, setIsResendingSmmId] = useState<string | null>(null);
  const [isCheckingSmmId, setIsCheckingSmmId] = useState<string | null>(null);
  const [isSyncingAllSmm, setIsSyncingAllSmm] = useState(false);
  const [isSimulatingPaidId, setIsSimulatingPaidId] = useState<string | null>(null);

  const [dataLoadError, setDataLoadError] = useState<string | null>(null);

  const reloadPedidos = useCallback(async () => {
    setIsLoadingPedidos(true);
    try {
      const data = await fetchPedidos();
      setPedidos(Array.isArray(data) ? data.filter((p): p is Pedido => Boolean(p && typeof p === 'object' && p.id)) : []);
    } catch (err: unknown) {
      setDataLoadError(
        `Não foi possível carregar os pedidos do banco: ${formatError(err, 'falha de conexão')}.`
      );
    } finally {
      setIsLoadingPedidos(false);
    }
  }, []);

  useEffect(() => {
    void reloadPedidos();
  }, [activeTab, reloadPedidos]);

  // ==========================================
  // SMM, GATEWAY & WHATSAPP CONFIG (PERSISTED IN DB)
  // ==========================================
  const [smmConfig, setSmmConfig] = useState<SmmConfig>(getSavedSmmConfig);
  const [instagramCheckConfig, setInstagramCheckConfig] = useState<InstagramCheckConfig>(
    DEFAULT_INSTAGRAM_CHECK_CONFIG
  );
  const [isCheckingBalance, setIsCheckingBalance] = useState(false);
  const [storageDriver, setStorageDriver] = useState<BackendStorageDriver | undefined>(undefined);
  const [dbConnected, setDbConnected] = useState<boolean | undefined>(undefined);
  const [dbWarning, setDbWarning] = useState<string | undefined>(undefined);

  const storageDriverLabel = (driver?: BackendStorageDriver): string => {
    if (driver === 'postgres') return 'PostgreSQL';
    if (driver === 'supabase') return 'Supabase';
    if (driver === 'local') return 'servidor local';
    if (driver === 'ephemeral') return 'modo temporário';
    return 'servidor';
  };

  const hydrateAdminSettings = useCallback(async () => {
    try {
      const res = await fetchAdminSettingsFromServer();
      if (res.requiresReauth) {
        onRequireReauth?.();
        return;
      }
      if (res.success && res.settings && typeof res.settings === 'object') {
        setDataLoadError(null);
        if (res.storageDriver) setStorageDriver(res.storageDriver);
        if (typeof res.dbConnected === 'boolean') setDbConnected(res.dbConnected);
        setDbWarning(res.dbWarning ? formatError(res.dbWarning, '') : undefined);
        if (res.settings.smm && typeof res.settings.smm === 'object') {
          setSmmConfig((prev) => {
            const rawBalance = res.settings!.smm.balance ?? prev.balance ?? '0.00';
            const parsedBal = Number.parseFloat(String(rawBalance));
            const merged: SmmConfig = {
              ...prev,
              ...res.settings!.smm,
              apiUrl:
                typeof res.settings!.smm.apiUrl === 'string' && res.settings!.smm.apiUrl.trim()
                  ? res.settings!.smm.apiUrl.trim()
                  : prev.apiUrl || 'https://upmidiass.net/api/v2',
              apiKey: typeof res.settings!.smm.apiKey === 'string' ? res.settings!.smm.apiKey : prev.apiKey || '',
              serviceIdType:
                res.settings!.smm.serviceIdType === 'provider'
                  ? 'provider'
                  : prev.serviceIdType === 'provider' && !res.settings!.smm.serviceIdType
                  ? 'provider'
                  : 'internal',
              balance: Number.isFinite(parsedBal) ? parsedBal.toFixed(2) : '0.00',
              currency:
                typeof res.settings!.smm.currency === 'string' && res.settings!.smm.currency.trim()
                  ? res.settings!.smm.currency
                  : prev.currency || 'BRL',
              enabled: res.settings!.smm.enabled !== false,
            };
            saveSmmConfig(merged);
            return merged;
          });
        }
        if (res.settings.infinitepay && typeof res.settings.infinitepay === 'object') {
          onUpdateInfinitePayConfig({
            ...infinitePayConfig,
            ...res.settings.infinitepay,
          });
        }
        if (res.settings.whatsapp && typeof res.settings.whatsapp === 'object') {
          onUpdateWhatsappConfig(res.settings.whatsapp);
        }
        if (res.settings.instagramCheck && typeof res.settings.instagramCheck === 'object') {
          setInstagramCheckConfig(res.settings.instagramCheck);
          void fetchPublicStoreSettings().then((pub) => {
            if (pub) {
              onUpdateInstagramCheckEnabled?.(pub.instagramCheckEnabled === true);
            } else {
              onUpdateInstagramCheckEnabled?.(
                res.settings!.instagramCheck.enabled !== false &&
                  Boolean(res.settings!.instagramCheck.apiKey)
              );
            }
          });
        }
        if (Array.isArray(res.settings.packages) && res.settings.packages.length > 0) {
          onSyncPackagesFromServer?.(res.settings.packages);
        }
      } else if (!res.success && res.error) {
        setDataLoadError(
          `Não foi possível ler as configurações do banco: ${formatError(res.error, 'falha ao consultar servidor')}`
        );
      }
    } catch (err: unknown) {
      setDataLoadError(
        `Falha ao comunicar com o servidor de configurações: ${formatError(err, 'erro inesperado')}.`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hydrate full admin settings from database on mount
  useEffect(() => {
    void hydrateAdminSettings();
  }, [hydrateAdminSettings]);

  const handleRefreshSmmBalance = async () => {
    setIsCheckingBalance(true);
    try {
      const res = await testSmmConnection(
        smmConfig.apiUrl?.trim() || undefined,
        smmConfig.apiKey?.trim() || undefined
      );
      if (res.requiresReauth) {
        onRequireReauth?.();
        return;
      }
      if (res.success && res.balance !== undefined) {
        const updated: SmmConfig = {
          ...smmConfig,
          balance: res.balance,
          currency: res.currency || 'BRL',
          lastTestedAt: Date.now(),
        };
        setSmmConfig(updated);
        saveSmmConfig(updated);
        showToast(
          `Saldo Up Mídias atualizado: ${safeDisplayText(res.currency, 'BRL')} ${safeDisplayText(res.balance, '0.00')}`,
          'success'
        );
      } else {
        showToast(
          `Não foi possível atualizar o saldo: ${formatError(res.error, 'Erro de conexão')}`,
          'error'
        );
      }
    } catch (err: unknown) {
      showToast(`Erro ao consultar saldo: ${formatError(err, 'falha inesperada')}`, 'error');
    } finally {
      setIsCheckingBalance(false);
    }
  };

  const handleSaveSmmConfig = async (newConfig: SmmConfig) => {
    setSmmConfig(newConfig);
    saveSmmConfig(newConfig);
    const res = await saveAdminSettingsToServer({ smm: newConfig });
    if (res.requiresReauth) {
      onRequireReauth?.();
      return;
    }
    if (res.success) {
      if (res.storageDriver) setStorageDriver(res.storageDriver);
      if (typeof res.dbConnected === 'boolean') setDbConnected(res.dbConnected);
      setDbWarning(res.dbWarning ? formatError(res.dbWarning, '') : undefined);
      if (res.settings?.smm) {
        const merged = { ...newConfig, ...res.settings.smm };
        setSmmConfig(merged);
        saveSmmConfig(merged);
      }
      showToast(
        `Configurações da Up Mídias salvas no ${storageDriverLabel(res.storageDriver)}!`,
        'success'
      );
    } else {
      showToast(
        `Salvo localmente, mas falhou ao gravar no banco: ${formatError(res.error, 'erro desconhecido')}`,
        'error'
      );
    }
  };

  const handleSaveInfinitePayConfig = async (newConfig: InfinitePayConfig) => {
    onUpdateInfinitePayConfig(newConfig);
    const res = await saveAdminSettingsToServer({ infinitepay: newConfig });
    if (res.requiresReauth) {
      onRequireReauth?.();
      return;
    }
    if (res.success) {
      if (res.storageDriver) setStorageDriver(res.storageDriver);
      if (typeof res.dbConnected === 'boolean') setDbConnected(res.dbConnected);
      setDbWarning(res.dbWarning ? formatError(res.dbWarning, '') : undefined);
      if (res.settings?.infinitepay) {
        onUpdateInfinitePayConfig({ ...newConfig, ...res.settings.infinitepay });
      }
      showToast(
        `Configurações InfinitePay salvas no ${storageDriverLabel(res.storageDriver)}!`,
        'success'
      );
    } else {
      showToast(
        `Salvo localmente, mas falhou ao gravar no banco: ${formatError(res.error, 'erro desconhecido')}`,
        'error'
      );
    }
  };

  const handleSaveWhatsappConfig = async (newConfig: WhatsAppConfig) => {
    onUpdateWhatsappConfig(newConfig);
    const res = await saveAdminSettingsToServer({ whatsapp: newConfig });
    if (res.requiresReauth) {
      onRequireReauth?.();
      return;
    }
    if (res.success) {
      if (res.storageDriver) setStorageDriver(res.storageDriver);
      if (typeof res.dbConnected === 'boolean') setDbConnected(res.dbConnected);
      setDbWarning(res.dbWarning ? formatError(res.dbWarning, '') : undefined);
      if (res.settings?.whatsapp) {
        onUpdateWhatsappConfig(res.settings.whatsapp);
      }
      showToast(
        `WhatsApp de suporte salvo no ${storageDriverLabel(res.storageDriver)}!`,
        'success'
      );
    } else {
      showToast(
        `Salvo localmente, mas falhou ao gravar no banco: ${formatError(res.error, 'erro desconhecido')}`,
        'error'
      );
    }
  };

  const handleSaveInstagramCheckConfig = async (newConfig: InstagramCheckConfig) => {
    setInstagramCheckConfig(newConfig);
    const res = await saveAdminSettingsToServer({ instagramCheck: newConfig });
    if (res.requiresReauth) {
      onRequireReauth?.();
      return;
    }
    if (res.success) {
      if (res.storageDriver) setStorageDriver(res.storageDriver);
      if (typeof res.dbConnected === 'boolean') setDbConnected(res.dbConnected);
      setDbWarning(res.dbWarning ? formatError(res.dbWarning, '') : undefined);
      const savedIg = res.settings?.instagramCheck || newConfig;
      setInstagramCheckConfig(savedIg);
      void fetchPublicStoreSettings().then((pub) => {
        if (pub) {
          onUpdateInstagramCheckEnabled?.(pub.instagramCheckEnabled === true);
        } else {
          onUpdateInstagramCheckEnabled?.(
            savedIg.enabled !== false && Boolean(savedIg.apiKey)
          );
        }
      });
      showToast(
        `Verificação de perfil salva no ${storageDriverLabel(res.storageDriver)}!`,
        'success'
      );
    } else {
      showToast(
        `Falha ao salvar verificação no banco: ${formatError(res.error, 'erro desconhecido')}`,
        'error'
      );
    }
  };

  // ==========================================
  // SUPABASE CONFIGURATION STATE
  // ==========================================
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(getSavedSupabaseConfig);

  const handleSaveSupabaseConfig = (newConfig: SupabaseConfig) => {
    setSupabaseConfig(newConfig);
    saveSupabaseConfig(newConfig);
  };

  // ==========================================
  // ORDER ACTIONS: RE-SEND, STATUS, SIMULATE
  // ==========================================
  const resolveResendServiceId = (pedido: Pedido): string => {
    const targetPkg = packages.find((p) => p.id === pedido.pacote_id);
    return (
      (targetPkg?.serviceId ? String(targetPkg.serviceId).trim() : '') ||
      (pedido.service_id ? String(pedido.service_id).trim() : '') ||
      (pedido.pacote_categoria === 'seguidores' ? '101' : '102')
    );
  };

  // 1. Re-send order to SMM provider (never alters status_pagamento)
  const executeResendSmm = async (pedido: Pedido, forceResend: boolean) => {
    const targetPkg = packages.find((p) => p.id === pedido.pacote_id);
    const pkgServiceId = resolveResendServiceId(pedido);

    const formattedTarget = formatInstagramTarget(pedido.cliente_instagram);
    if (!formattedTarget.link) {
      showToast(`Pedido #${pedido.id} sem @usuario ou link válido para envio.`, 'error');
      return;
    }

    setIsResendingSmmId(pedido.id);
    showToast(
      forceResend
        ? `Reenviando pedido #${pedido.id} (Serviço #${pkgServiceId}) para Up Mídias...`
        : `Enviando pedido #${pedido.id} para Up Mídias (Serviço #${pkgServiceId})...`,
      'info'
    );

    try {
      const resolvedBumpSvc =
        (targetPkg?.bump?.serviceId ? String(targetPkg.bump.serviceId).trim() : '') ||
        (pedido.bump_service_id ? String(pedido.bump_service_id).trim() : undefined);
      const resolvedServiceIdType =
        targetPkg?.serviceIdType ||
        smmConfig.serviceIdType ||
        pedido.service_id_type ||
        'internal';
      const resolvedBumpServiceIdType =
        targetPkg?.bump?.serviceIdType || resolvedServiceIdType;
      const res = await sendOrderToSmm({
        apiUrl: smmConfig.apiUrl?.trim() || undefined,
        apiKey: smmConfig.apiKey?.trim() || undefined,
        service: pkgServiceId,
        service_id_type: resolvedServiceIdType,
        ...(resolvedBumpSvc ? { bump_service_id_type: resolvedBumpServiceIdType } : {}),
        link: formattedTarget.link,
        quantity: pedido.quantidade,
        localOrderId: pedido.id,
        ...(forceResend ? { force: true, forceResend: true } : {}),
        orderSnapshot: {
          ...pedido,
          service_id: pkgServiceId,
          service_id_type: resolvedServiceIdType,
          ...(resolvedBumpSvc ? { bump_service_id: resolvedBumpSvc } : {}),
        },
      });

      if (res.requiresReauth) {
        onRequireReauth?.();
        return;
      }

      if (res.success && res.orderId) {
        if (res.duplicatePrevented) {
          showToast(
            res.message ||
              `Pedido #${pedido.id} já possui ordem #${res.orderId} na Up Mídias. Envio duplicado bloqueado.`,
            'info'
          );
        } else {
          showToast(
            res.message ||
              `Pedido #${pedido.id} ${forceResend ? 'reenviado' : 'enviado'} para Up Mídias! Nova ordem #${res.orderId}`,
            res.message ? 'info' : 'success'
          );
        }

        const nextOrder: Pedido = res.pedido
          ? res.pedido
          : {
              ...pedido,
              service_id: pkgServiceId,
              status_smm: 'Enviado',
              smm_status: 'sent',
              order_id_fornecedor: res.orderId,
              smm_order_id: String(res.orderId),
              smm_order_status: 'In progress',
              mensagem_erro: undefined,
              smm_error: undefined,
              smm_response_log: JSON.stringify(res.raw),
            };

        if (!res.pedido) {
          await updatePedido(
            pedido.id,
            {
              service_id: pkgServiceId,
              status_smm: 'Enviado',
              order_id_fornecedor: res.orderId,
              smm_order_status: 'In progress',
              mensagem_erro: '',
              smm_response_log: JSON.stringify(res.raw),
            },
            pedido
          );
        }

        if (selectedOrderForModal && selectedOrderForModal.id === pedido.id) {
          setSelectedOrderForModal(nextOrder);
        }
        await reloadPedidos();
      } else {
        const errorDetail = formatError(res.error, 'Erro retornado pela Up Mídias');
        const nextOrder: Pedido = res.pedido
          ? res.pedido
          : {
              ...pedido,
              service_id: pkgServiceId,
              status_smm: 'Erro',
              smm_status: 'failed',
              mensagem_erro: errorDetail,
              smm_error: errorDetail,
              smm_response_log: res.raw ? JSON.stringify(res.raw) : pedido.smm_response_log,
            };

        if (!res.pedido) {
          await updatePedido(
            pedido.id,
            {
              service_id: pkgServiceId,
              status_smm: 'Erro',
              mensagem_erro: errorDetail,
              smm_response_log: res.raw ? JSON.stringify(res.raw) : undefined,
            },
            pedido
          );
        }

        const financialNote =
          pedido.status_pagamento === 'Aprovado' ? ' (Pix mantido como Aprovado)' : '';
        showToast(`Falha na Up Mídias: ${errorDetail}${financialNote}`, 'error');
        if (selectedOrderForModal && selectedOrderForModal.id === pedido.id) {
          setSelectedOrderForModal(nextOrder);
        }
        await reloadPedidos();
      }
    } catch (err: unknown) {
      const errorDetail = formatError(err, 'Erro inesperado ao comunicar com Up Mídias');
      showToast(`Erro ao reenviar: ${errorDetail}`, 'error');
      await reloadPedidos();
    } finally {
      setIsResendingSmmId(null);
    }
  };

  const handleResendSmm = async (pedido: Pedido) => {
    const formattedTarget = formatInstagramTarget(pedido.cliente_instagram);
    if (!formattedTarget.link) {
      showToast(`Pedido #${pedido.id} sem @usuario ou link válido para envio.`, 'error');
      return;
    }

    const existingProviderOrderId = String(
      pedido.order_id_fornecedor || pedido.smm_order_id || pedido.bump_smm_order_id || ''
    ).trim();

    if (existingProviderOrderId) {
      setResendConfirmOrder(pedido);
      return;
    }

    await executeResendSmm(pedido, false);
  };

  const handleConfirmForcedResend = async () => {
    if (!resendConfirmOrder) return;
    const targetOrder = resendConfirmOrder;
    setResendConfirmOrder(null);
    await executeResendSmm(targetOrder, true);
  };

  // 2. Check SMM order status in real time
  const handleCheckSmmStatus = async (pedido: Pedido) => {
    const providerOrderId = pedido.order_id_fornecedor || pedido.smm_order_id;
    if (!providerOrderId) {
      showToast('Este pedido ainda não possui um ID de ordem gerado na Up Mídias.', 'error');
      return;
    }

    setIsCheckingSmmId(pedido.id);
    try {
      const res = await checkSmmOrderStatus({
        apiUrl: smmConfig.apiUrl?.trim() || undefined,
        apiKey: smmConfig.apiKey?.trim() || undefined,
        orderId: providerOrderId,
        localOrderId: pedido.id,
      });

      if (res.requiresReauth) {
        onRequireReauth?.();
        return;
      }

      if (res.success) {
        showToast(
          `Status Up Mídias atualizado: ${safeDisplayText(res.status_smm, 'Atualizado')} (Ordem #${safeDisplayText(providerOrderId)})`,
          'success'
        );
        if (selectedOrderForModal && selectedOrderForModal.id === pedido.id && res.order) {
          setSelectedOrderForModal(res.order);
        }
        await reloadPedidos();
      } else {
        showToast(`Erro na consulta SMM: ${formatError(res.error, 'erro desconhecido')}`, 'error');
      }
    } catch (err: unknown) {
      showToast(`Falha ao verificar status: ${formatError(err, 'erro inesperado')}`, 'error');
    } finally {
      setIsCheckingSmmId(null);
    }
  };

  // 3. Batch sync all orders with SMM
  const handleSyncAllSmm = async () => {
    setIsSyncingAllSmm(true);
    showToast('Sincronizando ordens com Up Mídias...', 'info');

    try {
      const res = await syncAllSmmOrders({
        apiUrl: smmConfig.apiUrl?.trim() || undefined,
        apiKey: smmConfig.apiKey?.trim() || undefined,
      });

      if (res.requiresReauth) {
        onRequireReauth?.();
        return;
      }

      if (res.success) {
        showToast(`${res.totalUpdated || 0} pedidos sincronizados com o fornecedor SMM!`, 'success');
        await reloadPedidos();
      } else {
        showToast(`Erro ao sincronizar: ${formatError(res.error, 'erro desconhecido')}`, 'error');
      }
    } catch (err: unknown) {
      showToast(`Falha na sincronização SMM: ${formatError(err, 'erro inesperado')}`, 'error');
    } finally {
      setIsSyncingAllSmm(false);
    }
  };

  // 4. Approve Pix payment in DB first, then dispatch to Up Mídias independently
  const handleSimulatePixPaid = async (pedido: Pedido) => {
    setIsSimulatingPaidId(pedido.id);
    showToast(`Aprovando pagamento Pix para #${pedido.id}...`, 'info');

    const targetPkg = packages.find((p) => p.id === pedido.pacote_id);
    const pkgServiceId =
      pedido.service_id ||
      targetPkg?.serviceId ||
      (pedido.pacote_categoria === 'seguidores' ? '101' : '102');
    const pixEndToEndId =
      pedido.pix_end_to_end_id ||
      `E3265812020261108${Math.floor(10000000 + Math.random() * 90000000)}`;

    try {
      const res = await fetch('/api/orders/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          orderId: pedido.id,
          pixEndToEndId,
          serviceId: pkgServiceId,
          dispatchSmm: smmConfig.enabled !== false,
          smmConfig: {
            apiUrl: smmConfig.apiUrl?.trim() || undefined,
            apiKey: smmConfig.apiKey?.trim() || undefined,
            enabled: smmConfig.enabled !== false,
          },
          order: {
            ...pedido,
            service_id: pkgServiceId,
          },
        }),
      });

      const parsed = await safeParseJsonResponse(res);
      if (parsed.status === 401) {
        onRequireReauth?.();
        return;
      }

      if (!parsed.ok || !parsed.data?.success) {
        showToast(
          `Erro ao aprovar #${pedido.id}: ${formatError(parsed.data?.error ?? parsed.errorMessage, 'falha ao aprovar pedido')}`,
          'error'
        );
        return;
      }

      const data = parsed.data;
      const serverOrder = (data.order || data.pedido) as Pedido | undefined;
      const nextSmmStatus: Pedido['status_smm'] =
        data.status_smm === 'Enviado' ||
        data.status_smm === 'Em progresso' ||
        data.status_smm === 'Concluído' ||
        data.status_smm === 'Cancelado' ||
        data.status_smm === 'Parcial' ||
        data.status_smm === 'Erro'
          ? data.status_smm
          : serverOrder?.status_smm || pedido.status_smm || 'Pendente';

      const finalOrderId =
        data.smm_order_id ||
        data.order_id_fornecedor ||
        serverOrder?.order_id_fornecedor ||
        pedido.order_id_fornecedor;
      const finalError = formatError(
        data.smm_error ?? data.mensagem_erro ?? serverOrder?.mensagem_erro,
        ''
      );

      if (selectedOrderForModal && selectedOrderForModal.id === pedido.id) {
        setSelectedOrderForModal(
          serverOrder || {
            ...selectedOrderForModal,
            service_id: pkgServiceId,
            payment_status: 'approved',
            status_pagamento: 'Aprovado',
            pix_end_to_end_id: data.pix_end_to_end_id || pixEndToEndId,
            status_smm: nextSmmStatus,
            order_id_fornecedor: finalOrderId,
            smm_order_id: finalOrderId ? String(finalOrderId) : undefined,
            mensagem_erro: nextSmmStatus === 'Erro' ? finalError || undefined : undefined,
            smm_error: nextSmmStatus === 'Erro' ? finalError || undefined : undefined,
            smm_response_log: data.smm_response_log ?? pedido.smm_response_log,
          }
        );
      }

      await reloadPedidos();

      if (data.duplicate_prevented && finalOrderId) {
        showToast(
          `Pix Aprovado (#${pedido.id})! Ordem #${safeDisplayText(finalOrderId)} já havia sido enviada (duplicidade evitada).`,
          'info'
        );
      } else if (nextSmmStatus === 'Enviado' && finalOrderId) {
        showToast(
          `Pix Aprovado (#${pedido.id})! Ordem #${safeDisplayText(finalOrderId)} enviada para Up Mídias.`,
          'success'
        );
      } else if (nextSmmStatus === 'Erro') {
        showToast(
          `Pix Aprovado (#${pedido.id})! Porém a Up Mídias falhou: ${finalError || 'verifique o motivo no pedido'}.`,
          'error'
        );
      } else {
        showToast(
          `Pix Aprovado (#${pedido.id})! Status do fornecedor: SMM Pendente.`,
          'success'
        );
      }
    } catch (err: unknown) {
      showToast(
        `Erro de rede ao aprovar #${pedido.id}: ${formatError(err, 'falha inesperada')}`,
        'error'
      );
    } finally {
      setIsSimulatingPaidId(null);
    }
  };

  // Navigation helpers from Dashboard
  const handleNavigateToCreatePackage = () => {
    setActiveTab('packages');
    setOpenPackageFormOnLoad(true);
  };

  const handleNavigateToSettingsSubTab = (sub: SettingsSubTab) => {
    setSettingsSubTab(sub);
    setActiveTab('settings');
  };

  const handleConfirmLogout = () => {
    setIsLogoutModalOpen(false);
    if (onLogout) {
      onLogout();
    } else {
      onGoToStore();
    }
  };

  const safePackages = Array.isArray(packages)
    ? packages.filter((p): p is PackageItem => Boolean(p && typeof p === 'object' && p.id))
    : [];
  const safePedidos = Array.isArray(pedidos)
    ? pedidos.filter((p): p is Pedido => Boolean(p && typeof p === 'object' && p.id))
    : [];
  const parsedBalance = Number.parseFloat(String(smmConfig?.balance ?? '0'));
  const safeSmmBalance = Number.isFinite(parsedBalance) ? parsedBalance.toFixed(2) : '0.00';

  const activePackagesCount = safePackages.filter((p) => p.active !== false).length;
  const pendingOrdersCount = safePedidos.filter(
    (p) => p.status_pagamento === 'Pendente' || p.status_smm === 'Pendente'
  ).length;

  return (
    <div className="min-h-screen bg-[#070A13] text-slate-100 flex flex-col font-sans">
      {/* 1. Desktop Fixed Left Sidebar (w-72) */}
      <AdminSidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activePackagesCount={activePackagesCount}
        totalPackagesCount={safePackages.length}
        pendingOrdersCount={pendingOrdersCount}
        smmBalance={safeSmmBalance}
        smmCurrency={smmConfig?.currency || 'BRL'}
        isCheckingBalance={isCheckingBalance}
        onRefreshBalance={handleRefreshSmmBalance}
        onGoToStore={onGoToStore}
        onOpenLogoutModal={() => setIsLogoutModalOpen(true)}
      />

      {/* 2. Mobile Responsive Nav (Header + Drawer + Thumb Quick-Tabs) */}
      <AdminMobileNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activePackagesCount={activePackagesCount}
        totalPackagesCount={safePackages.length}
        pendingOrdersCount={pendingOrdersCount}
        smmBalance={safeSmmBalance}
        smmCurrency={smmConfig?.currency || 'BRL'}
        isCheckingBalance={isCheckingBalance}
        onRefreshAll={() => {
          void reloadPedidos();
          void hydrateAdminSettings();
          void handleRefreshSmmBalance();
        }}
        onGoToStore={onGoToStore}
        onOpenLogoutModal={() => setIsLogoutModalOpen(true)}
      />

      {/* 3. Main Content Viewport (Desktop offset with lg:pl-72) */}
      <main className="flex-1 lg:pl-72 w-full max-w-[1600px] mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {dataLoadError && (
          <div
            role="alert"
            className="p-3.5 sm:p-4 rounded-2xl bg-amber-950/50 border border-amber-500/40 text-amber-100 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold text-amber-200">Aviso ao carregar dados do servidor</p>
                <p className="text-amber-100/90 leading-snug">{safeDisplayText(dataLoadError)}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDataLoadError(null);
                void hydrateAdminSettings();
                void reloadPedidos();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Tentar novamente</span>
            </button>
          </div>
        )}

        {dbConnected === false && (
          <div
            role="status"
            className="p-3 sm:p-3.5 rounded-2xl bg-slate-900/90 border border-amber-500/30 text-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-amber-200">
                  Banco de dados externo ainda não conectado (Modo inicial)
                </p>
                <p className="text-[11px] text-slate-400 leading-snug">
                  {safeDisplayText(
                    dbWarning,
                    'Operando em modo inicial. Configure POSTGRES_URL / DATABASE_URL na Vercel ou Supabase em Configurações para persistência permanente.'
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleNavigateToSettingsSubTab('supabase')}
              className="inline-flex items-center justify-center px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              Configurar Banco
            </button>
          </div>
        )}

        {/* SECTION 1: 📊 Dashboard / Visão Geral */}
        {activeTab === 'dashboard' && (
          <DashboardSection
            pedidos={safePedidos}
            packages={safePackages}
            smmConfig={smmConfig}
            isCheckingSmmBalance={isCheckingBalance}
            onCheckSmmBalance={handleRefreshSmmBalance}
            onNavigateToTab={setActiveTab}
            onNavigateToCreatePackage={handleNavigateToCreatePackage}
            onNavigateToSettingsSubTab={handleNavigateToSettingsSubTab}
            onOpenOrderDetails={(order) => setSelectedOrderForModal(order)}
          />
        )}

        {/* SECTION 2: 📦 Gerenciar Pacotes */}
        {activeTab === 'packages' && (
          <PackagesSection
            packages={safePackages}
            onSavePackage={onSavePackage}
            onDeletePackage={onDeletePackage}
            onToggleActive={onToggleActive}
            onResetDefaults={onResetDefaults}
            initialOpenForm={openPackageFormOnLoad}
          />
        )}

        {/* SECTION 3: 🛒 Histórico de Pedidos (100% Mobile Optimized Stacked Cards) */}
        {activeTab === 'orders' && (
          <OrdersSection
            pedidos={safePedidos}
            isLoading={isLoadingPedidos}
            onReload={reloadPedidos}
            onOpenDetails={(order) => setSelectedOrderForModal(order)}
            onCheckSmmStatus={handleCheckSmmStatus}
            onResendSmm={handleResendSmm}
            onSimulatePaid={handleSimulatePixPaid}
            onSyncAllSmm={handleSyncAllSmm}
            isCheckingSmmId={isCheckingSmmId}
            isResendingSmmId={isResendingSmmId}
            isSimulatingPaidId={isSimulatingPaidId}
            isSyncingAll={isSyncingAllSmm}
          />
        )}

        {/* SECTION 4: ⚙️ Configurações & Chaves */}
        {activeTab === 'settings' && (
          <SettingsSection
            smmConfig={smmConfig}
            onSaveSmmConfig={handleSaveSmmConfig}
            infinitePayConfig={infinitePayConfig}
            onSaveInfinitePayConfig={handleSaveInfinitePayConfig}
            instagramCheckConfig={instagramCheckConfig}
            onSaveInstagramCheckConfig={handleSaveInstagramCheckConfig}
            whatsappConfig={whatsappConfig}
            onSaveWhatsappConfig={handleSaveWhatsappConfig}
            supabaseConfig={supabaseConfig}
            onSaveSupabaseConfig={handleSaveSupabaseConfig}
            supabaseSqlSchema={SUPABASE_SQL_SCHEMA}
            initialSubTab={settingsSubTab}
            storageDriver={storageDriver}
            dbConnected={dbConnected}
            dbWarning={dbWarning}
            onRequireReauth={onRequireReauth}
          />
        )}
      </main>

      {/* 4. Full Order Details Modal */}
      <OrderDetailsModal
        order={selectedOrderForModal}
        onClose={() => setSelectedOrderForModal(null)}
        onResendSmm={handleResendSmm}
        onCheckSmmStatus={handleCheckSmmStatus}
        onSimulatePaid={handleSimulatePixPaid}
        isResending={isResendingSmmId === selectedOrderForModal?.id}
        isCheckingStatus={isCheckingSmmId === selectedOrderForModal?.id}
        isSimulatingPaid={isSimulatingPaidId === selectedOrderForModal?.id}
      />

      {/* 5. Resend Confirmation Modal */}
      <ResendConfirmModal
        order={resendConfirmOrder}
        targetServiceId={resendConfirmOrder ? resolveResendServiceId(resendConfirmOrder) : undefined}
        isSubmitting={Boolean(resendConfirmOrder && isResendingSmmId === resendConfirmOrder.id)}
        onClose={() => setResendConfirmOrder(null)}
        onConfirm={() => {
          void handleConfirmForcedResend();
        }}
      />

      {/* 6. Logout Confirmation Modal */}
      <LogoutConfirmModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleConfirmLogout}
      />
    </div>
  );
};
