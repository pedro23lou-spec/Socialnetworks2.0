import React, { useState, useEffect, useRef } from 'react';
import { PackageItem, InfinitePayConfig, Pedido, SelectedPostSplit } from '../types';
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
  Search,
  Lock,
  Play,
  Image as ImageIcon,
  CheckCircle2,
  Sparkles,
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

export interface VerifiedInstagramProfile {
  username: string;
  full_name: string;
  avatar_url: string;
  avatar_proxy_url?: string;
  is_private: boolean;
  followers_count?: number;
}

export interface VerifiedInstagramPost {
  id: string;
  url: string;
  thumbnail: string;
  thumbnail_proxy?: string;
  is_video: boolean;
}

export function computePostSplitDistribution(
  totalQuantity: number,
  selectedPosts: VerifiedInstagramPost[],
  minPerPost: number
): {
  maxSelectablePosts: number;
  perPostBase: number;
  hasRemainder: boolean;
  isBelowMinimum: boolean;
  allocations: SelectedPostSplit[];
} {
  const safeTotal = Math.max(1, Math.round(Number(totalQuantity) || 1));
  const safeMin = Math.max(1, Math.round(Number(minPerPost) || 1));
  const maxSelectablePosts = Math.max(1, Math.floor(safeTotal / safeMin));
  const count = selectedPosts.length;

  if (count === 0) {
    return {
      maxSelectablePosts,
      perPostBase: 0,
      hasRemainder: false,
      isBelowMinimum: false,
      allocations: [],
    };
  }

  const perPostBase = Math.floor(safeTotal / count);
  const remainder = safeTotal % count;
  const allocations: SelectedPostSplit[] = selectedPosts.map((post, idx) => ({
    url: post.url,
    quantity: Math.max(1, perPostBase + (idx < remainder ? 1 : 0)),
    thumbnail: post.thumbnail_proxy || post.thumbnail || undefined,
    is_video: post.is_video,
  }));

  return {
    maxSelectablePosts,
    perPostBase,
    hasRemainder: remainder > 0,
    isBelowMinimum: perPostBase < safeMin,
    allocations,
  };
}

export const INSTAGRAM_CACHE_TTL_MS = 10 * 60 * 1000;
export const INSTAGRAM_CACHE_PREFIX = 'sn_ig_profile_cache_v1:';
export const INSTAGRAM_LAST_HANDLE_KEY = 'sn_ig_last_handle_v1';

const RESERVED_IG_SEGMENTS = new Set([
  'p',
  'reel',
  'reels',
  'tv',
  'stories',
  'explore',
  'accounts',
  'direct',
  'directory',
  'about',
  'legal',
  'privacy',
]);

export interface CachedInstagramEntry {
  profile: VerifiedInstagramProfile;
  posts: VerifiedInstagramPost[];
  cachedAt: number;
}

export function normalizeInstagramCacheUsername(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';

  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed) || /instagram\.com|instagr\.am/i.test(trimmed)) {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(withProto);
      const host = parsed.hostname.toLowerCase();
      if (!host.endsWith('instagram.com') && !host.endsWith('instagr.am')) {
        return '';
      }
      const segments = parsed.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      if (segments.length === 0 || RESERVED_IG_SEGMENTS.has(segments[0].toLowerCase())) {
        return '';
      }
      candidate = segments[0];
    } catch {
      return '';
    }
  }

  const cleaned = candidate.replace(/^@+/, '').trim();
  if (!cleaned || !/^[a-zA-Z0-9._]{1,30}$/.test(cleaned)) {
    return '';
  }

  return cleaned.toLowerCase();
}

export function getCachedInstagramProfile(
  rawInput: string,
  now = Date.now()
): CachedInstagramEntry | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  const normalized = normalizeInstagramCacheUsername(rawInput);
  if (!normalized) return null;

  const storageKey = `${INSTAGRAM_CACHE_PREFIX}${normalized}`;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedInstagramEntry> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.profile ||
      typeof parsed.profile.username !== 'string' ||
      typeof parsed.cachedAt !== 'number'
    ) {
      window.sessionStorage.removeItem(storageKey);
      return null;
    }
    if (now - parsed.cachedAt >= INSTAGRAM_CACHE_TTL_MS) {
      window.sessionStorage.removeItem(storageKey);
      return null;
    }

    const posts = Array.isArray(parsed.posts) ? parsed.posts.slice(0, 12) : [];
    return {
      profile: parsed.profile,
      posts,
      cachedAt: parsed.cachedAt,
    };
  } catch {
    return null;
  }
}

export function setCachedInstagramProfile(
  rawInput: string,
  profile: VerifiedInstagramProfile,
  posts: VerifiedInstagramPost[],
  now = Date.now()
): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;

  const payload: CachedInstagramEntry = {
    profile,
    posts: posts.slice(0, 12),
    cachedAt: now,
  };

  const keys = new Set<string>();
  const resolvedKey = normalizeInstagramCacheUsername(profile.username);
  const inputKey = normalizeInstagramCacheUsername(rawInput);
  if (resolvedKey) keys.add(resolvedKey);
  if (inputKey) keys.add(inputKey);

  try {
    const serialized = JSON.stringify(payload);
    for (const k of keys) {
      window.sessionStorage.setItem(`${INSTAGRAM_CACHE_PREFIX}${k}`, serialized);
    }
    const lastHandle = resolvedKey || inputKey;
    if (lastHandle) {
      window.sessionStorage.setItem(INSTAGRAM_LAST_HANDLE_KEY, lastHandle);
    }
  } catch {
    // Ignore sessionStorage quota/security errors
  }
}

export function getLastVerifiedInstagramEntry(now = Date.now()): CachedInstagramEntry | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const lastHandle = window.sessionStorage.getItem(INSTAGRAM_LAST_HANDLE_KEY);
    if (!lastHandle) return null;
    const entry = getCachedInstagramProfile(lastHandle, now);
    if (!entry) {
      window.sessionStorage.removeItem(INSTAGRAM_LAST_HANDLE_KEY);
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

interface CheckoutModalProps {
  packageItem: PackageItem | null;
  isOpen: boolean;
  onClose: () => void;
  infinitePayConfig?: InfinitePayConfig;
  whatsappNumber?: string;
  instagramVerificationEnabled?: boolean;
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
  instagramVerificationEnabled = false,
}) => {
  const [step, setStep] = useState<'form' | 'redirecting' | 'success'>('form');
  const [hostedCheckoutUrl, setHostedCheckoutUrl] = useState('');
  const [profileOrUrl, setProfileOrUrl] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');

  // Instagram profile check & post selection state
  const [isVerifyingProfile, setIsVerifyingProfile] = useState(false);
  const [verifiedProfile, setVerifiedProfile] = useState<VerifiedInstagramProfile | null>(null);
  const [fetchedPosts, setFetchedPosts] = useState<VerifiedInstagramPost[]>([]);
  const [selectedPostUrls, setSelectedPostUrls] = useState<string[]>([]);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [postSelectionWarning, setPostSelectionWarning] = useState<string | null>(null);
  const [avatarUseFallback, setAvatarUseFallback] = useState<'proxy' | 'direct' | 'none'>('proxy');
  const [failedThumbMap, setFailedThumbMap] = useState<Record<string, 'direct' | 'none'>>({});

  const [formValidationError, setFormValidationError] = useState<string | null>(null);
  const [checkoutErrorDetail, setCheckoutErrorDetail] = useState<string | null>(null);

  // Order Bump (Extra Curtidas / Views) state
  const [bumpChecked, setBumpChecked] = useState(false);
  const [bumpSelectedPostUrls, setBumpSelectedPostUrls] = useState<string[]>([]);
  const [bumpManualPostUrl, setBumpManualPostUrl] = useState('');
  const [bumpSelectionWarning, setBumpSelectionWarning] = useState<string | null>(null);

  // Order Identifiers
  const [orderId, setOrderId] = useState('');
  const [orderKey, setOrderKey] = useState('');
  const [isCreatingCharge, setIsCreatingCharge] = useState(false);
  const verifiedRef = useRef(false);
  const verifyInFlightRef = useRef(false);

  // Reset state on open / package change & hydrate valid 10-min sessionStorage cache
  useEffect(() => {
    if (!isOpen || !packageItem) return;

    setStep('form');
    setHostedCheckoutUrl('');
    setIsCreatingCharge(false);
    verifiedRef.current = false;
    verifyInFlightRef.current = false;

    setIsVerifyingProfile(false);
    setProfileError(null);
    setPostSelectionWarning(null);
    setFailedThumbMap({});
    setFormValidationError(null);
    setCheckoutErrorDetail(null);

    setBumpChecked(false);
    setBumpSelectedPostUrls([]);
    setBumpManualPostUrl('');
    setBumpSelectionWarning(null);

    const cachedEntry = instagramVerificationEnabled
      ? getLastVerifiedInstagramEntry()
      : null;
    if (cachedEntry) {
      const cachedUsername = cachedEntry.profile.username.replace(/^@+/, '');
      setProfileOrUrl(cachedUsername ? `@${cachedUsername}` : '');
      setVerifiedProfile(cachedEntry.profile);
      setFetchedPosts(cachedEntry.posts);
      setAvatarUseFallback(
        cachedEntry.profile.avatar_proxy_url
          ? 'proxy'
          : cachedEntry.profile.avatar_url
          ? 'direct'
          : 'none'
      );
      if (
        !cachedEntry.profile.is_private &&
        packageItem.category !== 'seguidores' &&
        cachedEntry.posts.length > 0
      ) {
        setSelectedPostUrls([cachedEntry.posts[0].url]);
      } else {
        setSelectedPostUrls([]);
      }
    } else {
      setProfileOrUrl('');
      setVerifiedProfile(null);
      setFetchedPosts([]);
      setSelectedPostUrls([]);
      setAvatarUseFallback('proxy');
    }

    const randomNum = Math.floor(100000 + Math.random() * 900000);
    const generatedOrderId = `INF-${randomNum}`;
    const generatedKey = `KEY-INF-${randomNum}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    setOrderId(generatedOrderId);
    setOrderKey(generatedKey);
  }, [isOpen, packageItem?.id, instagramVerificationEnabled]);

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
    setVerifiedProfile(null);
    setFetchedPosts([]);
    setSelectedPostUrls([]);
    setBumpSelectedPostUrls([]);
    setProfileError(null);
    setPostSelectionWarning(null);
    setBumpSelectionWarning(null);
    setFormValidationError(null);
    setCheckoutErrorDetail(null);
  };

  if (!isOpen || !packageItem) return null;

  const isFollowers = packageItem.category === 'seguidores';
  const unitLabel =
    packageItem.category === 'curtidas'
      ? 'curtidas'
      : packageItem.category === 'views'
      ? 'views'
      : 'seguidores';
  const minPerPost =
    packageItem.category === 'curtidas' || packageItem.category === 'views'
      ? packageItem.minPerPost && Number(packageItem.minPerPost) > 0
        ? Math.round(Number(packageItem.minPerPost))
        : packageItem.category === 'views'
        ? 100
        : 50
      : 1;

  const selectedPostObjects = fetchedPosts.filter((post) => selectedPostUrls.includes(post.url));
  const splitInfo = computePostSplitDistribution(
    packageItem.quantity,
    selectedPostObjects,
    minPerPost
  );

  const bumpConfig =
    packageItem.bump &&
    packageItem.bump.enabled &&
    Number(packageItem.bump.quantity) > 0 &&
    Number(packageItem.bump.price) >= 0
      ? packageItem.bump
      : null;
  const isBumpActive = Boolean(bumpConfig && bumpChecked);
  const bumpUnitLabel = bumpConfig?.type === 'views' ? 'views' : 'curtidas';
  const bumpTitleLabel = bumpConfig?.type === 'views' ? 'Views' : 'Curtidas';
  const bumpMinPerPost = bumpConfig
    ? bumpConfig.type === 'views'
      ? Math.min(100, Math.max(1, Math.round(bumpConfig.quantity)))
      : Math.min(50, Math.max(1, Math.round(bumpConfig.quantity)))
    : 1;
  const bumpSelectedPostObjects = fetchedPosts.filter((post) =>
    bumpSelectedPostUrls.includes(post.url)
  );
  const bumpSplitInfo = bumpConfig
    ? computePostSplitDistribution(
        bumpConfig.quantity,
        bumpSelectedPostObjects,
        bumpMinPerPost
      )
    : {
        maxSelectablePosts: 1,
        perPostBase: 0,
        hasRemainder: false,
        isBelowMinimum: false,
        allocations: [],
      };

  const applyVerifiedResult = (
    profile: VerifiedInstagramProfile,
    posts: VerifiedInstagramPost[]
  ) => {
    setVerifiedProfile(profile);
    setFetchedPosts(posts);
    setAvatarUseFallback(
      profile.avatar_proxy_url ? 'proxy' : profile.avatar_url ? 'direct' : 'none'
    );
    setFailedThumbMap({});

    // Pre-select the first post automatically if Curtidas/Views has posts
    if (!profile.is_private && !isFollowers && posts.length > 0) {
      setSelectedPostUrls([posts[0].url]);
    } else {
      setSelectedPostUrls([]);
    }

    // Pre-select the first post automatically for checked Order Bump using cached/loaded posts
    if (!profile.is_private && bumpChecked && bumpConfig && posts.length > 0) {
      setBumpSelectedPostUrls((prev) => (prev.length > 0 ? prev : [posts[0].url]));
    } else if (profile.is_private) {
      setBumpSelectedPostUrls([]);
    }
  };

  const handleVerifyProfile = async () => {
    if (!instagramVerificationEnabled) {
      return;
    }
    if (verifyInFlightRef.current || isVerifyingProfile) {
      return;
    }

    const trimmed = profileOrUrl.trim();
    if (!trimmed) {
      setProfileError('Digite o @usuário do Instagram para verificar o perfil.');
      return;
    }

    setProfileError(null);
    setPostSelectionWarning(null);
    setFormValidationError(null);
    setCheckoutErrorDetail(null);

    // 1. Check 10-minute sessionStorage cache first (avoids duplicate API calls)
    const cached = getCachedInstagramProfile(trimmed);
    if (cached) {
      applyVerifiedResult(cached.profile, cached.posts);
      try {
        const keyHandle = normalizeInstagramCacheUsername(cached.profile.username);
        if (keyHandle && typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.setItem(INSTAGRAM_LAST_HANDLE_KEY, keyHandle);
        }
      } catch {
        // Ignore sessionStorage errors
      }
      return;
    }

    verifyInFlightRef.current = true;
    setIsVerifyingProfile(true);
    setVerifiedProfile(null);
    setFetchedPosts([]);
    setSelectedPostUrls([]);
    setAvatarUseFallback('proxy');
    setFailedThumbMap({});

    try {
      const res = await fetch('/api/settings?action=instagram-check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ username: trimmed }),
      });
      const parsed = await safeParseJsonResponse(res);

      if (!parsed.ok || !parsed.data?.success) {
        setProfileError(
          formatError(
            parsed.data?.error ?? parsed.errorMessage,
            'Não foi possível consultar este perfil no Instagram.'
          )
        );
        return;
      }

      const data = parsed.data;
      const profilePayload = data.profile && typeof data.profile === 'object' ? data.profile : {};
      const resolvedUsername = safeDisplayText(
        profilePayload.username ?? data.username,
        trimmed.replace(/^@+/, '')
      );
      const resolvedAvatar = safeDisplayText(profilePayload.avatar_url ?? data.avatar, '');
      const resolvedProxyAvatar = safeDisplayText(
        profilePayload.avatar_proxy_url ?? data.avatar_proxy_url,
        ''
      );

      const rawFollowers =
        profilePayload.followers_count ??
        profilePayload.follower_count ??
        data.followers_count;
      const parsedFollowers =
        rawFollowers !== undefined && rawFollowers !== null && rawFollowers !== ''
          ? Math.round(Number(rawFollowers))
          : NaN;

      const profile: VerifiedInstagramProfile = {
        username: resolvedUsername,
        full_name: safeDisplayText(profilePayload.full_name ?? data.name, resolvedUsername),
        avatar_url: resolvedAvatar,
        avatar_proxy_url: resolvedProxyAvatar || undefined,
        is_private: Boolean(profilePayload.is_private ?? data.is_private),
        followers_count:
          Number.isFinite(parsedFollowers) && parsedFollowers >= 0
            ? parsedFollowers
            : undefined,
      };

      const posts: VerifiedInstagramPost[] = Array.isArray(data.posts)
        ? data.posts
            .filter(
              (item: any) =>
                Boolean(item && typeof item === 'object' && typeof item.url === 'string' && item.url.trim())
            )
            .slice(0, 12)
            .map((item: any, idx: number) => ({
              id: safeDisplayText(item.id, `post-${idx}`),
              url: String(item.url).trim(),
              thumbnail: typeof item.thumbnail === 'string' ? item.thumbnail.trim() : '',
              thumbnail_proxy:
                typeof item.thumbnail_proxy === 'string' ? item.thumbnail_proxy.trim() : undefined,
              is_video: Boolean(item.is_video),
            }))
        : [];

      setCachedInstagramProfile(trimmed, profile, posts);
      applyVerifiedResult(profile, posts);
    } catch (err: unknown) {
      setProfileError(
        `Erro de conexão ao consultar perfil: ${formatError(err, 'falha de rede')}.`
      );
    } finally {
      verifyInFlightRef.current = false;
      setIsVerifyingProfile(false);
    }
  };

  const handleTogglePost = (postUrl: string) => {
    setPostSelectionWarning(null);
    setFormValidationError(null);

    if (selectedPostUrls.includes(postUrl)) {
      setSelectedPostUrls((prev) => prev.filter((u) => u !== postUrl));
      return;
    }

    const nextCount = selectedPostUrls.length + 1;
    const perPostAfterAdd = Math.floor(packageItem.quantity / nextCount);
    if (perPostAfterAdd < minPerPost) {
      setPostSelectionWarning(
        `Limite atingido: este pacote exige no mínimo ${minPerPost.toLocaleString(
          'pt-BR'
        )} ${unitLabel} por publicação (máximo ${splitInfo.maxSelectablePosts} ${
          splitInfo.maxSelectablePosts === 1 ? 'post' : 'posts'
        }).`
      );
      return;
    }

    setSelectedPostUrls((prev) => [...prev, postUrl]);
  };

  const handleToggleBump = () => {
    if (!bumpConfig) return;
    setBumpSelectionWarning(null);
    setFormValidationError(null);
    setCheckoutErrorDetail(null);

    setBumpChecked((prev) => {
      const next = !prev;
      if (
        next &&
        instagramVerificationEnabled &&
        verifiedProfile &&
        !verifiedProfile.is_private &&
        fetchedPosts.length > 0 &&
        bumpSelectedPostUrls.length === 0
      ) {
        setBumpSelectedPostUrls([fetchedPosts[0].url]);
      }
      return next;
    });
  };

  const handleToggleBumpPost = (postUrl: string) => {
    if (!bumpConfig) return;
    setBumpSelectionWarning(null);
    setFormValidationError(null);

    if (bumpSelectedPostUrls.includes(postUrl)) {
      setBumpSelectedPostUrls((prev) => prev.filter((u) => u !== postUrl));
      return;
    }

    const nextCount = bumpSelectedPostUrls.length + 1;
    const perPostAfterAdd = Math.floor(bumpConfig.quantity / nextCount);
    if (perPostAfterAdd < bumpMinPerPost) {
      setBumpSelectionWarning(
        `Limite atingido: este extra exige no mínimo ${bumpMinPerPost.toLocaleString(
          'pt-BR'
        )} ${bumpUnitLabel} por publicação (máximo ${bumpSplitInfo.maxSelectablePosts} ${
          bumpSplitInfo.maxSelectablePosts === 1 ? 'post' : 'posts'
        }).`
      );
      return;
    }

    setBumpSelectedPostUrls((prev) => [...prev, postUrl]);
  };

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

  const trimmedTarget = profileOrUrl.trim();
  const parsedDirectTarget = formatInstagramTarget(trimmedTarget);
  const isDirectTargetValid = Boolean(
    parsedDirectTarget.link && parsedDirectTarget.display.replace(/^@+/, '').trim().length >= 2
  );
  const resolvedProfileHandle =
    instagramVerificationEnabled && verifiedProfile
      ? `@${verifiedProfile.username}`
      : parsedDirectTarget.display;

  const targetHandleDisplay = !instagramVerificationEnabled
    ? parsedDirectTarget.display
    : isFollowers
    ? resolvedProfileHandle
    : selectedPostUrls.length === 1
    ? selectedPostUrls[0]
    : selectedPostUrls.length > 1
    ? `${resolvedProfileHandle} (${selectedPostUrls.length} posts)`
    : resolvedProfileHandle;

  const hasPublicVerifiedProfile = Boolean(verifiedProfile && !verifiedProfile.is_private);
  const hasValidPostSelection = isFollowers
    ? true
    : splitInfo.allocations.length > 0 && !splitInfo.isBelowMinimum;

  const parsedBumpManual = formatInstagramTarget(bumpManualPostUrl.trim());
  const isBumpManualValid = Boolean(
    bumpManualPostUrl.trim().length >= 5 && parsedBumpManual.link
  );
  const hasValidBumpSelection = !isBumpActive
    ? true
    : instagramVerificationEnabled
    ? bumpSplitInfo.allocations.length > 0 && !bumpSplitInfo.isBelowMinimum
    : isBumpManualValid;

  const shouldSendSelectedPosts = Boolean(
    instagramVerificationEnabled && !isFollowers && splitInfo.allocations.length > 0
  );

  const bumpTargetsToSend: SelectedPostSplit[] =
    isBumpActive && bumpConfig
      ? instagramVerificationEnabled
        ? bumpSplitInfo.allocations
        : parsedBumpManual.link
        ? [{ url: parsedBumpManual.link, quantity: bumpConfig.quantity }]
        : []
      : [];

  const totalOrderReais = Number(
    (packageItem.price + (isBumpActive && bumpConfig ? bumpConfig.price : 0)).toFixed(2)
  );

  const whatsappDigits = whatsapp.replace(/\D/g, '');
  const canProceedToBuy = instagramVerificationEnabled
    ? Boolean(
        hasPublicVerifiedProfile &&
          hasValidPostSelection &&
          hasValidBumpSelection &&
          whatsappDigits.length >= 10
      )
    : Boolean(isDirectTargetValid && hasValidBumpSelection && whatsappDigits.length >= 10);
  const formattedPrice = totalOrderReais.toFixed(2).replace('.', ',');

  // Form Submit: Persists pending order first, generates exact-amount InfinitePay checkout link,
  // and NEVER falls back to the bare https://link.infinitepay.io/<handle> (R$ 0,00) page.
  const handleGeneratePix = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormValidationError(null);
    setCheckoutErrorDetail(null);

    if (instagramVerificationEnabled) {
      if (!trimmedTarget) {
        setFormValidationError('Por favor, informe seu @perfil no Instagram e clique em Verificar.');
        return;
      }

      if (!verifiedProfile) {
        setFormValidationError('Clique em "Verificar Perfil" para confirmar seu perfil público antes do pagamento.');
        return;
      }

      if (verifiedProfile.is_private) {
        setFormValidationError(
          'Perfil privado bloqueado: deixe sua conta pública no Instagram e clique em Verificar novamente para continuar.'
        );
        return;
      }

      if (!isFollowers) {
        if (splitInfo.allocations.length === 0) {
          setFormValidationError('Selecione ao menos 1 publicação para receber as entregas.');
          return;
        }
        if (splitInfo.isBelowMinimum) {
          setFormValidationError(
            `Quantidade por publicação abaixo do mínimo (${minPerPost} ${unitLabel}). Selecione menos publicações.`
          );
          return;
        }
      }

      if (isBumpActive && bumpConfig) {
        if (bumpSplitInfo.allocations.length === 0) {
          setFormValidationError(
            `Selecione ao menos 1 publicação para receber seu extra de ${bumpTitleLabel}.`
          );
          return;
        }
        if (bumpSplitInfo.isBelowMinimum) {
          setFormValidationError(
            `Quantidade por publicação do extra abaixo do mínimo (${bumpMinPerPost} ${bumpUnitLabel}). Selecione menos publicações.`
          );
          return;
        }
      }
    } else {
      if (!isDirectTargetValid) {
        setFormValidationError(
          isFollowers
            ? 'Por favor, informe seu @perfil ou link do Instagram.'
            : 'Por favor, informe o link da publicação ou seu @perfil no Instagram.'
        );
        return;
      }

      if (isBumpActive && !isBumpManualValid) {
        setFormValidationError(
          `Informe o link da publicação para receber seu extra de ${bumpTitleLabel}.`
        );
        return;
      }
    }

    if (whatsappDigits.length < 10) {
      setFormValidationError('Por favor, informe um WhatsApp válido com DDD.');
      return;
    }

    const amountCents = toAmountInCents(totalOrderReais);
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
    const initialFollowers =
      typeof verifiedProfile?.followers_count === 'number' &&
      Number.isFinite(verifiedProfile.followers_count) &&
      verifiedProfile.followers_count >= 0
        ? Math.round(verifiedProfile.followers_count)
        : undefined;

    const bumpPayloadFields =
      isBumpActive && bumpConfig
        ? {
            bump_enabled: true,
            bump_type: bumpConfig.type,
            bump_quantity: bumpConfig.quantity,
            bump_price: Number(bumpConfig.price.toFixed(2)),
            ...(bumpConfig.serviceId ? { bump_service_id: bumpConfig.serviceId } : {}),
            bump_targets: bumpTargetsToSend,
          }
        : {};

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
      ...(shouldSendSelectedPosts
        ? { selected_posts: splitInfo.allocations }
        : {}),
      ...(initialFollowers !== undefined ? { initial_followers: initialFollowers } : {}),
      ...bumpPayloadFields,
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
          ...(shouldSendSelectedPosts
            ? { selected_posts: splitInfo.allocations }
            : {}),
          ...(initialFollowers !== undefined ? { initial_followers: initialFollowers } : {}),
          ...bumpPayloadFields,
          customer: {
            name: targetHandleDisplay,
            whatsapp: whatsapp.replace(/\D/g, ''),
            whatsappFormatted: whatsapp,
            instagram: targetHandleDisplay,
            email,
            ...(initialFollowers !== undefined ? { followers_count: initialFollowers } : {}),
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
      valor: totalOrderReais,
      payment_status: 'approved',
      status_pagamento: 'Aprovado',
      smm_status: serverOrder?.smm_status || 'pending',
      status_smm: serverOrder?.status_smm || 'Pendente',
      order_id_fornecedor: serverOrder?.order_id_fornecedor,
      smm_order_id: serverOrder?.smm_order_id,
      ...(shouldSendSelectedPosts
        ? { selected_posts: splitInfo.allocations }
        : {}),
      ...(typeof verifiedProfile?.followers_count === 'number' &&
      Number.isFinite(verifiedProfile.followers_count) &&
      verifiedProfile.followers_count >= 0
        ? { initial_followers: Math.round(verifiedProfile.followers_count) }
        : {}),
      ...(isBumpActive && bumpConfig
        ? {
            bump_enabled: true,
            bump_type: bumpConfig.type,
            bump_quantity: bumpConfig.quantity,
            bump_price: Number(bumpConfig.price.toFixed(2)),
            ...(bumpConfig.serviceId ? { bump_service_id: bumpConfig.serviceId } : {}),
            bump_targets: bumpTargetsToSend,
            bump_smm_order_id: serverOrder?.bump_smm_order_id,
          }
        : {}),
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

  const resolvedAvatarSrc =
    avatarUseFallback === 'proxy'
      ? verifiedProfile?.avatar_proxy_url || verifiedProfile?.avatar_url
      : avatarUseFallback === 'direct'
      ? verifiedProfile?.avatar_url
      : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      {/* Modal Dialog Container */}
      <div className="relative w-full max-w-xl rounded-2xl bg-[#0A0E17] border border-slate-800 shadow-2xl overflow-hidden my-6">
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
          {/* ================= STEP 1: FORM (TARGET + VERIFY + POSTS + WHATSAPP) ================= */}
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
                {/* Field 1: Instagram Username (+ optional Verification Button when enabled) */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider">
                    {instagramVerificationEnabled
                      ? 'Seu @Perfil no Instagram'
                      : isFollowers
                      ? 'Seu @Perfil ou Link do Instagram'
                      : 'Link da Publicação ou @Perfil no Instagram'}{' '}
                    <span className="text-emerald-400">*</span>
                  </label>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 flex items-center pointer-events-none">
                        <Instagram className="w-4 h-4 text-pink-500" />
                      </div>
                      <input
                        type="text"
                        required
                        value={profileOrUrl}
                        onChange={(e) => handleTargetInputChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (instagramVerificationEnabled && e.key === 'Enter' && !verifiedProfile) {
                            e.preventDefault();
                          }
                        }}
                        placeholder={
                          instagramVerificationEnabled
                            ? '@seu_perfil (ex: @anaclara.oficial)'
                            : isFollowers
                            ? '@seu_perfil ou https://instagram.com/seu_perfil'
                            : 'https://instagram.com/p/... ou @seu_perfil'
                        }
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-colors"
                      />
                    </div>

                    {instagramVerificationEnabled && (
                      <button
                        type="button"
                        onClick={() => void handleVerifyProfile()}
                        disabled={isVerifyingProfile || !trimmedTarget}
                        className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                          isVerifyingProfile || !trimmedTarget
                            ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                            : verifiedProfile && !verifiedProfile.is_private
                            ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-600/30'
                            : 'bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-950/40'
                        }`}
                      >
                        {isVerifyingProfile ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                            <span>Verificando...</span>
                          </>
                        ) : verifiedProfile && !verifiedProfile.is_private ? (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Verificado</span>
                          </>
                        ) : (
                          <>
                            <Search className="w-3.5 h-3.5" />
                            <span>Verificar Perfil</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {instagramVerificationEnabled ? (
                    !verifiedProfile &&
                    !profileError && (
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {isFollowers
                          ? 'Digite seu @ e clique em "Verificar Perfil" para confirmar que a conta está pública.'
                          : 'Digite seu @ e clique em "Verificar Perfil" para carregar suas publicações e dividir as entregas.'}
                      </p>
                    )
                  ) : (
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {isFollowers
                        ? 'Informe seu @usuário ou link do perfil público para receber os seguidores.'
                        : 'Cole o link da publicação/Reel ou informe seu @perfil público para receber as entregas.'}
                    </p>
                  )}
                </div>

                {/* Profile lookup error */}
                {instagramVerificationEnabled && profileError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold leading-snug">{safeDisplayText(profileError)}</p>
                    </div>
                  </div>
                )}

                {/* Verified Profile Card */}
                {instagramVerificationEnabled && verifiedProfile && (
                  <div
                    className={`p-3.5 rounded-xl border space-y-3 ${
                      verifiedProfile.is_private
                        ? 'bg-amber-950/40 border-amber-500/50'
                        : 'bg-slate-900/90 border-emerald-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {resolvedAvatarSrc ? (
                          <img
                            src={resolvedAvatarSrc}
                            alt={`Foto de @${verifiedProfile.username}`}
                            referrerPolicy="no-referrer"
                            onError={() => {
                              setAvatarUseFallback((prev) =>
                                prev === 'proxy' && verifiedProfile.avatar_url ? 'direct' : 'none'
                              );
                            }}
                            className="w-12 h-12 rounded-full object-cover border border-slate-700 shrink-0 bg-slate-800"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-purple-600/30 to-pink-600/30 border border-slate-700 flex items-center justify-center shrink-0">
                            <Instagram className="w-5 h-5 text-pink-400" />
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">
                            {safeDisplayText(verifiedProfile.full_name, verifiedProfile.username)}
                          </div>
                          <div className="text-xs font-mono text-purple-300 truncate">
                            @{safeDisplayText(verifiedProfile.username)}
                          </div>
                          {typeof verifiedProfile.followers_count === 'number' &&
                            Number.isFinite(verifiedProfile.followers_count) && (
                              isFollowers ? (
                                <div className="mt-1 text-[11px] leading-snug text-slate-300">
                                  Atuais:{' '}
                                  <strong className="text-white font-mono">
                                    {verifiedProfile.followers_count.toLocaleString('pt-BR')} seguidores
                                  </strong>{' '}
                                  <span className="text-slate-500">→</span> Meta estimada:{' '}
                                  <strong className="text-emerald-300 font-mono">
                                    {(
                                      verifiedProfile.followers_count + packageItem.quantity
                                    ).toLocaleString('pt-BR')}{' '}
                                    seguidores
                                  </strong>
                                </div>
                              ) : (
                                <div className="mt-0.5 text-[11px] text-slate-400 font-mono">
                                  {verifiedProfile.followers_count.toLocaleString('pt-BR')} seguidores
                                </div>
                              )
                            )}
                        </div>
                      </div>

                      {verifiedProfile.is_private ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0">
                          <Lock className="w-3 h-3" />
                          <span>Perfil Privado</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                          <Check className="w-3 h-3" />
                          <span>Perfil Público</span>
                        </span>
                      )}
                    </div>

                    {/* Private Account Blocker Warning */}
                    {verifiedProfile.is_private && (
                      <div
                        role="alert"
                        className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-100 text-xs flex items-start gap-2"
                      >
                        <Lock className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-bold text-rose-200">
                            Perfil privado detectado — pagamento bloqueado
                          </p>
                          <p className="text-rose-100/90 leading-snug">
                            Para receber seu pacote, altere sua conta para <strong>Pública</strong> nas configurações do Instagram e clique em <strong>Verificar Perfil</strong> novamente.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Curtidas / Views: 12-post thumbnail grid + real-time split */}
                    {!verifiedProfile.is_private && !isFollowers && (
                      <div className="pt-2 border-t border-slate-800/80 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-white">
                            Selecione 1 ou mais publicações ({selectedPostUrls.length}/
                            {splitInfo.maxSelectablePosts} máx.)
                          </div>
                          <div className="text-[11px] text-cyan-300 font-medium">
                            Mínimo: {minPerPost.toLocaleString('pt-BR')} {unitLabel}/post
                          </div>
                        </div>

                        {fetchedPosts.length === 0 ? (
                          <div className="p-3 rounded-lg bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              Nenhuma publicação pública encontrada neste perfil. Publique ao menos uma foto ou vídeo antes de continuar.
                            </span>
                          </div>
                        ) : (
                          <>
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 items-start max-h-64 overflow-y-auto pr-1">
                              {fetchedPosts.map((post) => {
                                const selectedIdx = selectedPostUrls.indexOf(post.url);
                                const isSelected = selectedIdx >= 0;
                                const canAddAnother =
                                  Math.floor(packageItem.quantity / (selectedPostUrls.length + 1)) >=
                                  minPerPost;
                                const isBlockedFromAdding = !isSelected && !canAddAnother;
                                const allocatedQty = isSelected
                                  ? splitInfo.allocations.find((a) => a.url === post.url)?.quantity || 0
                                  : 0;

                                const thumbFallbackState = failedThumbMap[post.id];
                                const thumbSrc =
                                  thumbFallbackState === 'none'
                                    ? ''
                                    : thumbFallbackState === 'direct'
                                    ? post.thumbnail
                                    : post.thumbnail_proxy || post.thumbnail;

                                return (
                                  <div key={post.id} className="flex flex-col items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleTogglePost(post.url)}
                                      title={
                                        isBlockedFromAdding
                                          ? `Mínimo de ${minPerPost} ${unitLabel} por publicação atingido`
                                          : isSelected
                                          ? 'Clique para remover seleção'
                                          : 'Clique para selecionar publicação'
                                      }
                                      className={`relative w-full aspect-square rounded-xl overflow-hidden border-2 transition-all group cursor-pointer bg-slate-900 ${
                                        isSelected
                                          ? 'border-emerald-400 ring-2 ring-emerald-400/30'
                                          : isBlockedFromAdding
                                          ? 'border-slate-800 opacity-45 hover:border-amber-500/50'
                                          : 'border-slate-800 hover:border-purple-400/70'
                                      }`}
                                    >
                                      {thumbSrc ? (
                                        <img
                                          src={thumbSrc}
                                          alt="Miniatura da publicação"
                                          referrerPolicy="no-referrer"
                                          onError={() => {
                                            setFailedThumbMap((prev) => ({
                                              ...prev,
                                              [post.id]:
                                                !prev[post.id] && post.thumbnail && post.thumbnail_proxy
                                                  ? 'direct'
                                                  : 'none',
                                            }));
                                          }}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center bg-slate-800 text-slate-500">
                                          <ImageIcon className="w-6 h-6" />
                                        </div>
                                      )}

                                      {/* Video badge */}
                                      {post.is_video && (
                                        <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-bold flex items-center gap-0.5">
                                          <Play className="w-2.5 h-2.5 fill-white" />
                                          <span>Vídeo</span>
                                        </div>
                                      )}

                                      {/* Selection check badge */}
                                      {isSelected && (
                                        <div className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center shadow">
                                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                                        </div>
                                      )}
                                    </button>

                                    {/* Real-time per-post allocation badge directly below thumbnail */}
                                    {isSelected && allocatedQty > 0 && (
                                      <span className="w-full py-0.5 px-2 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-extrabold font-mono text-center truncate">
                                        +{allocatedQty.toLocaleString('pt-BR')}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {postSelectionWarning && (
                              <div
                                role="status"
                                className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2"
                              >
                                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                                <span>{safeDisplayText(postSelectionWarning)}</span>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Order Bump (Extra configurável de Curtidas ou Views) */}
                {bumpConfig && (
                  <div
                    className={`rounded-xl border-2 p-3.5 transition-all space-y-3 ${
                      isBumpActive
                        ? 'bg-gradient-to-br from-emerald-950/60 via-slate-900 to-purple-950/40 border-emerald-400 shadow-lg shadow-emerald-950/40'
                        : 'bg-slate-900/90 border-emerald-500/40 hover:border-emerald-400/70'
                    }`}
                  >
                    <label className="flex items-start gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={bumpChecked}
                        onChange={handleToggleBump}
                        className="mt-0.5 w-4 h-4 rounded border-emerald-500/60 bg-slate-950 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0 cursor-pointer shrink-0"
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-white">
                            <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>
                              +{bumpConfig.quantity.toLocaleString('pt-BR')} {bumpTitleLabel}
                            </span>
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-extrabold font-mono shrink-0">
                            +R$ {bumpConfig.price.toFixed(2).replace('.', ',')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                          Aproveite para incluir {bumpConfig.quantity.toLocaleString('pt-BR')}{' '}
                          {bumpUnitLabel} extras em uma ou mais publicações deste mesmo pedido.
                        </p>
                      </div>
                    </label>

                    {/* Auto-expanded post selection grid / target input when Order Bump is checked */}
                    {isBumpActive && (
                      <div className="pt-2.5 border-t border-emerald-500/25 space-y-3">
                        {instagramVerificationEnabled ? (
                          !verifiedProfile ? (
                            <p className="text-xs text-amber-200/90 leading-snug">
                              Digite seu <strong>@perfil</strong> acima e clique em{' '}
                              <strong>Verificar Perfil</strong> para escolher os posts que vão receber os +{bumpConfig.quantity.toLocaleString('pt-BR')} {bumpUnitLabel}.
                            </p>
                          ) : verifiedProfile.is_private ? (
                            <p className="text-xs text-rose-300 leading-snug">
                              Deixe seu perfil público e verifique novamente para selecionar as publicações do extra.
                            </p>
                          ) : fetchedPosts.length === 0 ? (
                            <div className="p-3 rounded-lg bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>
                                Nenhuma publicação pública encontrada para enviar o extra de {bumpTitleLabel}.
                              </span>
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-xs font-bold text-white">
                                  Escolha os posts para o extra ({bumpSelectedPostUrls.length}/
                                  {bumpSplitInfo.maxSelectablePosts} máx.)
                                </div>
                                <div className="text-[11px] text-emerald-300 font-medium">
                                  Mínimo: {bumpMinPerPost.toLocaleString('pt-BR')} {bumpUnitLabel}/post
                                </div>
                              </div>

                              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 items-start max-h-60 overflow-y-auto pr-1">
                                {fetchedPosts.map((post) => {
                                  const selectedIdx = bumpSelectedPostUrls.indexOf(post.url);
                                  const isSelected = selectedIdx >= 0;
                                  const canAddAnother =
                                    Math.floor(
                                      bumpConfig.quantity / (bumpSelectedPostUrls.length + 1)
                                    ) >= bumpMinPerPost;
                                  const isBlockedFromAdding = !isSelected && !canAddAnother;
                                  const allocatedQty = isSelected
                                    ? bumpSplitInfo.allocations.find((a) => a.url === post.url)
                                        ?.quantity || 0
                                    : 0;

                                  const thumbFallbackState = failedThumbMap[post.id];
                                  const thumbSrc =
                                    thumbFallbackState === 'none'
                                      ? ''
                                      : thumbFallbackState === 'direct'
                                      ? post.thumbnail
                                      : post.thumbnail_proxy || post.thumbnail;

                                  return (
                                    <div
                                      key={`bump-${post.id}`}
                                      className="flex flex-col items-center gap-1.5"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => handleToggleBumpPost(post.url)}
                                        title={
                                          isBlockedFromAdding
                                            ? `Mínimo de ${bumpMinPerPost} ${bumpUnitLabel} por publicação atingido`
                                            : isSelected
                                            ? 'Clique para remover seleção'
                                            : 'Clique para selecionar publicação'
                                        }
                                        className={`relative w-full aspect-square rounded-xl overflow-hidden border-2 transition-all group cursor-pointer bg-slate-900 ${
                                          isSelected
                                            ? 'border-emerald-400 ring-2 ring-emerald-400/30'
                                            : isBlockedFromAdding
                                            ? 'border-slate-800 opacity-45 hover:border-amber-500/50'
                                            : 'border-slate-800 hover:border-emerald-400/70'
                                        }`}
                                      >
                                        {thumbSrc ? (
                                          <img
                                            src={thumbSrc}
                                            alt="Miniatura da publicação"
                                            referrerPolicy="no-referrer"
                                            onError={() => {
                                              setFailedThumbMap((prev) => ({
                                                ...prev,
                                                [post.id]:
                                                  !prev[post.id] &&
                                                  post.thumbnail &&
                                                  post.thumbnail_proxy
                                                    ? 'direct'
                                                    : 'none',
                                              }));
                                            }}
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          <div className="w-full h-full flex items-center justify-center bg-slate-800 text-slate-500">
                                            <ImageIcon className="w-6 h-6" />
                                          </div>
                                        )}

                                        {post.is_video && (
                                          <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-bold flex items-center gap-0.5">
                                            <Play className="w-2.5 h-2.5 fill-white" />
                                            <span>Vídeo</span>
                                          </div>
                                        )}

                                        {isSelected && (
                                          <div className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center shadow">
                                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                                          </div>
                                        )}
                                      </button>

                                      {isSelected && allocatedQty > 0 && (
                                        <span className="w-full py-0.5 px-2 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-extrabold font-mono text-center truncate">
                                          +{allocatedQty.toLocaleString('pt-BR')}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              {bumpSelectionWarning && (
                                <div
                                  role="status"
                                  className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2"
                                >
                                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                                  <span>{safeDisplayText(bumpSelectionWarning)}</span>
                                </div>
                              )}
                            </>
                          )
                        ) : (
                          <div>
                            <label className="block text-[11px] font-bold text-emerald-300 uppercase tracking-wider mb-1">
                              Link da Publicação para o Extra ({bumpTitleLabel}) *
                            </label>
                            <input
                              type="text"
                              value={bumpManualPostUrl}
                              onChange={(e) => {
                                setBumpManualPostUrl(e.target.value);
                                setFormValidationError(null);
                              }}
                              placeholder="https://instagram.com/p/..."
                              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-emerald-500/40 text-white text-xs focus:outline-none focus:border-emerald-400"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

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
                  className={`w-full mt-3 flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl font-bold text-sm transition-all ${
                    !canProceedToBuy || isCreatingCharge
                      ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-80'
                      : 'text-white bg-gradient-to-r from-[#10b981] to-emerald-600 hover:from-[#059669] hover:to-emerald-700 border border-emerald-400/40 shadow-lg shadow-emerald-500/30 active:scale-[0.98] cursor-pointer'
                  }`}
                >
                  {isCreatingCharge ? (
                    <>
                      <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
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
                  {isBumpActive && bumpConfig && (
                    <div className="text-[11px] font-semibold text-emerald-300 truncate">
                      + Extra: +{bumpConfig.quantity.toLocaleString('pt-BR')} {bumpTitleLabel}
                    </div>
                  )}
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
                  <span className="font-bold text-white text-right">
                    {packageItem.name}
                    {isBumpActive && bumpConfig
                      ? ` + ${bumpConfig.quantity.toLocaleString('pt-BR')} ${bumpTitleLabel}`
                      : ''}
                  </span>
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
