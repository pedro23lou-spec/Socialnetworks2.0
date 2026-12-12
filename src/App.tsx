import React, { useState, useEffect, useRef } from 'react';
import { PackageItem, PackageCategory, InfinitePayConfig, WhatsAppConfig } from './types';
import { DEFAULT_PACKAGES } from './data/defaultPackages';
import { ToastProvider, useToast } from './components/Toast';
import { Header } from './components/Header';
import { PackageShowcase } from './components/PackageShowcase';
import { CheckoutModal } from './components/CheckoutModal';
import { SocialProofAndTrust } from './components/SocialProofAndTrust';
import { FaqSection } from './components/FaqSection';
import { Footer } from './components/Footer';
import { AdminPanel } from './components/AdminPanel';
import { AdminLoginView, LoginDbStatus } from './components/AdminLoginView';
import { SuccessPage } from './components/SuccessPage';
import { WhatsAppFloatingButton } from './components/WhatsAppFloatingButton';
import { ErrorBoundary } from './components/ErrorBoundary';
import { hasInMemoryServerToken, logoutAdminSession } from './services/adminAuthService';
import {
  fetchPublicStoreSettings,
  getSavedWhatsAppConfig,
  saveAdminPackagesToServer,
  saveWhatsAppConfigLocal,
} from './services/settingsService';
import { sanitizeInfinitePayHandle, sanitizeInfinitePayKey } from './utils/infinitePayValidator';
import { formatError, safeDisplayText } from './utils/formatError';

function sanitizeSavedPackages(raw: unknown): PackageItem[] {
  if (!Array.isArray(raw)) return DEFAULT_PACKAGES;
  const cleaned = raw
    .filter((item): item is Record<string, any> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((item): PackageItem | null => {
      const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
      const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : '';
      const category: PackageCategory =
        item.category === 'curtidas' || item.category === 'views' ? item.category : 'seguidores';
      const quantity = Number(item.quantity);
      const price = Number(item.price);
      if (!id || !name || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(price) || price <= 0) {
        return null;
      }
      const origPrice = Number(item.originalPrice);
      const minPerPostRaw = Math.round(Number(item.minPerPost));
      const minPerPost =
        Number.isFinite(minPerPostRaw) && minPerPostRaw > 0
          ? minPerPostRaw
          : category === 'curtidas'
          ? 50
          : category === 'views'
          ? 100
          : undefined;
      const rawBump = item.bump ?? item.bump_config;
      let bump: PackageItem['bump'];
      if (rawBump && typeof rawBump === 'object' && !Array.isArray(rawBump)) {
        const bumpType = rawBump.type === 'views' ? 'views' : 'curtidas';
        const bumpQty = Math.round(Number(rawBump.quantity));
        const bumpPrice = Number(rawBump.price);
        const bumpServiceRaw = rawBump.serviceId ?? rawBump.service_id;
        const bumpServiceId =
          bumpServiceRaw !== undefined && bumpServiceRaw !== null && String(bumpServiceRaw).trim()
            ? String(bumpServiceRaw).trim().slice(0, 32)
            : undefined;
        if (
          Number.isFinite(bumpQty) &&
          bumpQty > 0 &&
          Number.isFinite(bumpPrice) &&
          bumpPrice >= 0
        ) {
          bump = {
            enabled: rawBump.enabled === true,
            type: bumpType,
            quantity: bumpQty,
            price: Number(bumpPrice.toFixed(2)),
            ...(bumpServiceId ? { serviceId: bumpServiceId } : {}),
          };
        }
      }

      const rawSortOrder = item.sortOrder ?? item.sort_order;
      const parsedSortOrder =
        rawSortOrder !== undefined && rawSortOrder !== null && String(rawSortOrder).trim() !== ''
          ? Math.round(Number(rawSortOrder))
          : NaN;
      const sortOrder =
        Number.isFinite(parsedSortOrder) && parsedSortOrder >= 0 && parsedSortOrder <= 999_999
          ? parsedSortOrder
          : 100;

      return {
        id,
        category,
        name,
        quantity,
        price,
        originalPrice: Number.isFinite(origPrice) && origPrice > 0 ? origPrice : undefined,
        highlightTag: typeof item.highlightTag === 'string' ? item.highlightTag : undefined,
        deliveryTime:
          typeof item.deliveryTime === 'string' && item.deliveryTime.trim()
            ? item.deliveryTime
            : '5 a 15 minutos',
        serviceId:
          item.serviceId !== undefined && item.serviceId !== null && String(item.serviceId).trim()
            ? String(item.serviceId).trim()
            : '101',
        ...(minPerPost !== undefined ? { minPerPost } : {}),
        ...(bump ? { bump } : {}),
        sortOrder,
        features: Array.isArray(item.features)
          ? item.features.filter((f: unknown): f is string => typeof f === 'string' && f.trim().length > 0)
          : [],
        active: item.active !== false,
        createdAt:
          typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
            ? item.createdAt
            : Date.now(),
      };
    })
    .filter((item): item is PackageItem => item !== null)
    .sort((a, b) => (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || a.id.localeCompare(b.id));
  return cleaned.length > 0 ? cleaned : DEFAULT_PACKAGES;
}

const STORAGE_KEY = 'social_networks_packages_v3';
const INFINITEPAY_STORAGE_KEY = 'social_networks_infinitepay_v1';
const ADMIN_AUTH_SESSION_KEY = 'social_adm_session';
const ADMIN_AUTH_TOKEN = 'authenticated';

const DEFAULT_INFINITEPAY_CONFIG: InfinitePayConfig = {
  merchantName: 'Social Networks',
  handle: 'socialnetworks',
  pixKey: '45.123.456/0001-90',
  pixKeyType: 'cnpj',
  apiKey: '',
  webhookSecret: '',
  paymentLinkUrl: '',
  checkoutMode: 'modal_qr',
  autoVerifyEnabled: true,
  autoVerifySeconds: 12,
  enabled: true,
};

// Exclusive case-insensitive admin route matcher (/adm, /Adm, /ADM, /adm/)
function isAdmRoutePath(): boolean {
  if (typeof window === 'undefined') return false;
  const normalizedPath = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  return normalizedPath === '/adm' || normalizedPath.startsWith('/adm/');
}

function hasValidAdminSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      sessionStorage.getItem(ADMIN_AUTH_SESSION_KEY) === ADMIN_AUTH_TOKEN &&
      hasInMemoryServerToken()
    );
  } catch {
    return false;
  }
}

function MainApp() {
  const { showToast } = useToast();

  // Initialize packages from LocalStorage with strict sanitization or default fallback
  const [packages, setPackages] = useState<PackageItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return sanitizeSavedPackages(JSON.parse(saved));
      }
    } catch {
      // Fallback
    }
    return DEFAULT_PACKAGES;
  });
  const packagesRef = useRef<PackageItem[]>(packages);
  packagesRef.current = packages;

  // Save packages to LocalStorage on changes
  useEffect(() => {
    packagesRef.current = packages;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(packages));
    } catch {
      // Ignore storage errors
    }
  }, [packages]);

  // InfinitePay Gateway Config State
  const [infinitePayConfig, setInfinitePayConfig] = useState<InfinitePayConfig>(() => {
    try {
      const saved = localStorage.getItem(INFINITEPAY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const cleanH = sanitizeInfinitePayHandle(parsed.handle, 'socialnetworks');
          const cleanApiKey = sanitizeInfinitePayKey(parsed.apiKey);
          const cleanWebhookSecret = sanitizeInfinitePayKey(parsed.webhookSecret);
          return {
            ...DEFAULT_INFINITEPAY_CONFIG,
            ...parsed,
            handle: cleanH,
            apiKey: cleanApiKey,
            webhookSecret: cleanWebhookSecret,
          };
        }
      }
    } catch {
      // Fallback
    }
    return DEFAULT_INFINITEPAY_CONFIG;
  });

  // Save InfinitePay config to LocalStorage on changes
  useEffect(() => {
    try {
      localStorage.setItem(INFINITEPAY_STORAGE_KEY, JSON.stringify(infinitePayConfig));
    } catch {
      // Ignore
    }
  }, [infinitePayConfig]);

  // Admin Session & Route Detection (/adm - case-insensitive)
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => hasValidAdminSession());
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdmRoutePath());

  // WhatsApp support & Instagram check config state (hydrated from public DB settings)
  const [whatsappConfig, setWhatsappConfig] = useState<WhatsAppConfig>(getSavedWhatsAppConfig);
  const [instagramCheckEnabled, setInstagramCheckEnabled] = useState<boolean>(false);
  const [publicDbStatus, setPublicDbStatus] = useState<LoginDbStatus | null>(null);

  const handleUpdateWhatsappConfig = (next: WhatsAppConfig) => {
    setWhatsappConfig(next);
    saveWhatsAppConfigLocal(next);
  };

  // Load non-secret public storefront settings (WhatsApp, InfinitePay handle & Instagram verification switch)
  useEffect(() => {
    let active = true;
    fetchPublicStoreSettings()
      .then((pub) => {
        if (!active || !pub) return;
        setPublicDbStatus({
          connected: pub.dbConnected,
          storageDriver: pub.storageDriver,
          warning: pub.dbWarning,
        });
        setInstagramCheckEnabled(pub.instagramCheckEnabled === true);
        if (pub.whatsapp && typeof pub.whatsapp === 'object') {
          setWhatsappConfig(pub.whatsapp);
        }
        if (Array.isArray(pub.packages) && pub.packages.length > 0) {
          const hydratedPackages = sanitizeSavedPackages(pub.packages);
          packagesRef.current = hydratedPackages;
          setPackages(hydratedPackages);
        }
        if (pub.infinitepayHandle || pub.merchantName) {
          setInfinitePayConfig((prev) => ({
            ...prev,
            ...(pub.infinitepayHandle
              ? { handle: sanitizeInfinitePayHandle(pub.infinitepayHandle, prev.handle) }
              : {}),
            ...(pub.merchantName
              ? { merchantName: safeDisplayText(pub.merchantName, prev.merchantName) }
              : {}),
          }));
        }
      })
      .catch(() => {
        // Ignore transient network failures on storefront settings fetch
      });
    return () => {
      active = false;
    };
  }, [isAdminRoute]);

  // Customer Success Page Route Detection (/sucesso?order_id=... or ?order_nsu=...)
  const [isSuccessRoute, setIsSuccessRoute] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname;
      const s = window.location.search;
      return (
        p === '/sucesso' ||
        p.startsWith('/sucesso') ||
        s.includes('view=sucesso') ||
        s.includes('order_id=') ||
        s.includes('order_nsu=')
      );
    }
    return false;
  });

  // Route listener for popstate & client path updates
  useEffect(() => {
    const checkRoute = () => {
      const p = window.location.pathname.toLowerCase().replace(/\/+$/, '');
      const s = window.location.search;

      const isSucc =
        p === '/sucesso' ||
        p.startsWith('/sucesso/') ||
        s.includes('view=sucesso') ||
        s.includes('order_id=') ||
        s.includes('order_nsu=');
      setIsSuccessRoute(isSucc);

      const isAdm = isAdmRoutePath();
      setIsAdminRoute(isAdm);
      setIsAdminAuthenticated(hasValidAdminSession());
    };

    window.addEventListener('popstate', checkRoute);
    return () => window.removeEventListener('popstate', checkRoute);
  }, []);

  // Client view category filter: 'all' | 'seguidores' | 'curtidas' | 'views'
  const [selectedCategory, setSelectedCategory] = useState<PackageCategory | 'all'>('all');

  // Checkout Modal State
  const [checkoutPackage, setCheckoutPackage] = useState<PackageItem | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);

  const syncPackagesToBackend = (nextPackages: PackageItem[]) => {
    if (!hasInMemoryServerToken()) return;
    void saveAdminPackagesToServer(nextPackages).then((res) => {
      if (res.requiresReauth) {
        handleRequireReauth();
        return;
      }
      if (!res.success) {
        showToast(
          `Aviso: pacote atualizado localmente, mas houve falha ao persistir no banco: ${formatError(
            res.error,
            'erro de conexão'
          )}`,
          'error'
        );
      }
    });
  };

  const handleSyncPackagesFromServer = (serverPackages: PackageItem[]) => {
    const hydrated = sanitizeSavedPackages(serverPackages);
    packagesRef.current = hydrated;
    setPackages(hydrated);
  };

  // Package handlers for Admin
  const handleSavePackage = (newOrUpdatedPkg: PackageItem) => {
    const prev = packagesRef.current;
    const exists = prev.some((p) => p.id === newOrUpdatedPkg.id);
    const next = (
      exists
        ? prev.map((p) => (p.id === newOrUpdatedPkg.id ? newOrUpdatedPkg : p))
        : [...prev, newOrUpdatedPkg]
    ).sort((a, b) => (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || a.id.localeCompare(b.id));
    packagesRef.current = next;
    setPackages(next);
    syncPackagesToBackend(next);
  };

  const handleDeletePackage = (id: string) => {
    const next = packagesRef.current.filter((p) => p.id !== id);
    packagesRef.current = next;
    setPackages(next);
    syncPackagesToBackend(next);
  };

  const handleToggleActive = (id: string) => {
    const next = packagesRef.current.map((p) => (p.id === id ? { ...p, active: !p.active } : p));
    packagesRef.current = next;
    setPackages(next);
    syncPackagesToBackend(next);
  };

  const handleResetDefaults = () => {
    packagesRef.current = DEFAULT_PACKAGES;
    setPackages(DEFAULT_PACKAGES);
    syncPackagesToBackend(DEFAULT_PACKAGES);
    showToast('Pacotes restaurados para os padrões de Seguidores, Curtidas e Views!', 'info');
  };

  // Checkout handlers
  const handleBuyPackage = (item: PackageItem) => {
    setCheckoutPackage(item);
    setIsCheckoutOpen(true);
  };

  const handleCloseCheckout = () => {
    setIsCheckoutOpen(false);
    setCheckoutPackage(null);
  };

  // Admin authentication handlers
  const handleAdminLoginSuccess = () => {
    if (!hasInMemoryServerToken()) {
      setIsAdminAuthenticated(false);
      showToast(
        'O servidor de autenticação (/api/admin/login) não emitiu uma sessão válida. Tente novamente em instantes.',
        'error'
      );
      return;
    }
    try {
      sessionStorage.setItem(ADMIN_AUTH_SESSION_KEY, ADMIN_AUTH_TOKEN);
    } catch {
      // storage unavailable — keep authenticated in memory so /adm remains usable
    }
    setIsAdminAuthenticated(true);
    showToast('Bem-vindo ao Painel Administrativo!', 'success');
  };

  const handleAdminLogout = () => {
    void logoutAdminSession();
    try {
      sessionStorage.removeItem(ADMIN_AUTH_SESSION_KEY);
    } catch {
      // storage fallback
    }
    setIsAdminAuthenticated(false);
    setIsAdminRoute(false);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/');
    }
    showToast('Sessão encerrada com sucesso.', 'info');
  };

  const handleRequireReauth = () => {
    void logoutAdminSession();
    try {
      sessionStorage.removeItem(ADMIN_AUTH_SESSION_KEY);
    } catch {
      // storage fallback
    }
    setIsAdminAuthenticated(false);
    setIsAdminRoute(true);
    showToast('Sua sessão administrativa expirou. Faça login novamente.', 'info');
  };

  const handleGoToStore = () => {
    setIsAdminRoute(false);
    setIsSuccessRoute(false);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/');
    }
  };

  // 1. Authenticated Admin View: strictly requires valid in-memory server Bearer token
  if (isAdminRoute && isAdminAuthenticated && hasInMemoryServerToken()) {
    return (
      <ErrorBoundary
        scope="admin"
        onGoToLogin={handleRequireReauth}
        onGoHome={handleGoToStore}
      >
        <div className="min-h-screen bg-[#070A13] text-slate-100 font-sans selection:bg-purple-500/30 selection:text-purple-200">
          <AdminPanel
            packages={packages}
            onSavePackage={handleSavePackage}
            onDeletePackage={handleDeletePackage}
            onToggleActive={handleToggleActive}
            onResetDefaults={handleResetDefaults}
            onSyncPackagesFromServer={handleSyncPackagesFromServer}
            onGoToStore={handleGoToStore}
            onLogout={handleAdminLogout}
            onRequireReauth={handleRequireReauth}
            infinitePayConfig={infinitePayConfig}
            onUpdateInfinitePayConfig={setInfinitePayConfig}
            whatsappConfig={whatsappConfig}
            onUpdateWhatsappConfig={handleUpdateWhatsappConfig}
            onUpdateInstagramCheckEnabled={setInstagramCheckEnabled}
          />
        </div>
      </ErrorBoundary>
    );
  }

  // 2. Client Store / Login View
  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex flex-col font-sans selection:bg-purple-500/30 selection:text-purple-200">
      
      {/* Global Header (enxuto, sem botões de ADM) */}
      <Header
        onGoHome={handleGoToStore}
        showNavLinks={!isAdminRoute && !isSuccessRoute}
      />

      {/* Main Content Area */}
      <main className="flex-1">
        {isSuccessRoute ? (
          /* ================= PÁGINA DE SUCESSO PÓS-PAGAMENTO (/sucesso) ================= */
          <ErrorBoundary scope="app" onGoHome={handleGoToStore}>
            <div className="animate-in fade-in duration-300">
              <SuccessPage onGoHome={handleGoToStore} whatsappNumber={whatsappConfig.number} />
            </div>
          </ErrorBoundary>
        ) : isAdminRoute ? (
          /* ================= LOGIN ADMINISTRATIVO EXCLUSIVO (/adm) ================= */
          <ErrorBoundary scope="admin" onGoHome={handleGoToStore}>
            <AdminLoginView
              onLoginSuccess={handleAdminLoginSuccess}
              onGoToStore={handleGoToStore}
              dbStatus={publicDbStatus}
            />
          </ErrorBoundary>
        ) : (
          /* ================= VISÃO DO CLIENTE (DIRETO AOS PACOTES) ================= */
          <div className="animate-in fade-in duration-200">
            {/* Filtro único + Vitrine de Pacotes logo na abertura */}
            <PackageShowcase
              packages={packages}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              onBuyPackage={handleBuyPackage}
              onResetFilters={() => setSelectedCategory('all')}
            />

            {/* Garantia, reposição, segurança e avaliações na parte inferior */}
            <SocialProofAndTrust />

            {/* Dúvidas frequentes (FAQ) */}
            <FaqSection />
          </div>
        )}
      </main>

      {/* Global Footer (100% Limpo sem links de ADM) */}
      <Footer />

      {/* Checkout Modal with InfinitePay Pix */}
      <CheckoutModal
        packageItem={checkoutPackage}
        isOpen={isCheckoutOpen}
        onClose={handleCloseCheckout}
        infinitePayConfig={infinitePayConfig}
        whatsappNumber={whatsappConfig.number}
        instagramVerificationEnabled={instagramCheckEnabled}
      />

      {/* Botão Flutuante do WhatsApp com balão temporário "Chamar suporte" */}
      {!isAdminRoute && (
        <WhatsAppFloatingButton
          phoneNumber={whatsappConfig.number}
          defaultMessage={whatsappConfig.message}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <MainApp />
    </ToastProvider>
  );
}

