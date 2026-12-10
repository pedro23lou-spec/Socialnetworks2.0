import React from 'react';
import { PackageItem } from '../types';
import { Clock, ArrowRight } from 'lucide-react';

interface PackageCardProps {
  packageItem: PackageItem;
  onBuy: (packageItem: PackageItem) => void;
}

function buildPackageDifferential(pkg: PackageItem): string {
  const rawName = (pkg.name || '').trim();

  // Remove leading quantity (e.g. "500", "1.000", "25,000") and repeated category word
  const stripped = rawName
    .replace(/^\s*\d[\d.,]*\s*/i, '')
    .replace(/^(seguidores?|curtidas?|views?|visualiza[çc][õo]es?)\b/i, '')
    .replace(/^(em|para|de|no|na)\s+/i, '')
    .trim();

  const key = stripped.toLowerCase();

  if (pkg.category === 'seguidores') {
    if (key.includes('brasileir')) return 'Perfis Brasileiros · Reposição 30 dias';
    if (key.includes('vip')) return 'Qualidade VIP · Reposição 30 dias';
    if (key.includes('premium')) return 'Perfis ativos · Reposição 30 dias';
    if (key.includes('turbo')) return 'Entrega gradual · Reposição 30 dias';
    if (stripped) return `${stripped} · Reposição 30 dias`;
    return pkg.features?.[0] || 'Sem senha · Reposição 30 dias';
  }

  if (pkg.category === 'curtidas') {
    if (key.includes('rea')) return 'Perfis reais · Fotos ou Reels';
    if (key.includes('vip')) return 'Qualidade VIP · Reposição 30 dias';
    if (key.includes('bomb')) return 'Entrega acelerada · Reposição 30 dias';
    if (stripped) return `${stripped} · Fotos ou Reels`;
    return pkg.features?.[0] || 'Perfis reais · Sem senha';
  }

  if (pkg.category === 'views') {
    if (key.includes('reel')) return 'Reels e Vídeos · Alta retenção';
    if (key.includes('vira')) return 'Alta retenção · Impulso viral';
    if (key.includes('turbo')) return 'Alta retenção · Visualização completa';
    if (stripped) return `${stripped} · Alta retenção`;
    return pkg.features?.[0] || 'Reels e Vídeos · Sem senha';
  }

  return stripped || pkg.features?.[0] || 'Entrega automática · Sem senha';
}

export const PackageCard: React.FC<PackageCardProps> = ({ packageItem, onBuy }) => {
  const getCategoryMeta = () => {
    switch (packageItem.category) {
      case 'seguidores':
        return {
          label: 'Seguidores',
          textColor: 'text-purple-400',
        };
      case 'curtidas':
        return {
          label: 'Curtidas',
          textColor: 'text-pink-400',
        };
      case 'views':
        return {
          label: 'Views',
          textColor: 'text-cyan-400',
        };
      default:
        return {
          label: 'Engajamento',
          textColor: 'text-purple-400',
        };
    }
  };

  const cat = getCategoryMeta();
  const differential = buildPackageDifferential(packageItem);
  const isBestSeller = packageItem.highlightTag?.toLowerCase().includes('mais vendido');
  const hasDiscount = Boolean(
    packageItem.originalPrice && packageItem.originalPrice > packageItem.price
  );
  const discountPercent =
    hasDiscount && packageItem.originalPrice
      ? Math.round(
          ((packageItem.originalPrice - packageItem.price) / packageItem.originalPrice) * 100
        )
      : null;

  return (
    <article
      className={`group flex flex-col justify-between rounded-xl p-4 sm:p-5 border transition-all duration-200 hover:-translate-y-0.5 ${
        isBestSeller
          ? 'bg-gradient-to-b from-purple-950/35 to-[#0F1424] border-purple-500/60 hover:border-purple-400/80'
          : 'bg-[#0F1424] border-slate-800/90 hover:border-purple-500/50'
      }`}
    >
      {/* Top Info: single prominent quantity+category heading, highlight tag, differential & delivery time */}
      <div>
        <div className="flex items-start justify-between gap-2 min-w-0">
          <h2 className="flex items-baseline gap-1.5 text-white group-hover:text-purple-100 transition-colors leading-none shrink-0">
            <span className="text-2xl sm:text-[26px] font-extrabold tracking-tight font-mono tabular-nums">
              {packageItem.quantity.toLocaleString('pt-BR')}
            </span>
            <span className={`text-sm font-bold ${cat.textColor}`}>
              {cat.label}
            </span>
          </h2>

          {packageItem.highlightTag && (
            <span
              className={`text-[11px] font-semibold truncate pt-0.5 text-right ${
                isBestSeller ? 'text-purple-300' : 'text-slate-400'
              }`}
            >
              {packageItem.highlightTag}
            </span>
          )}
        </div>

        <p className="mt-2 text-xs font-medium text-slate-300 leading-snug truncate">
          {differential}
        </p>

        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-400">
          <Clock className="w-3.5 h-3.5 text-purple-400 shrink-0" />
          <span className="truncate">Início em {packageItem.deliveryTime}</span>
        </div>
      </div>

      {/* Bottom Price & Buy CTA */}
      <div className="mt-4 pt-3.5 border-t border-slate-800/80">
        <div className="min-h-[18px] flex items-center gap-2 text-xs">
          {hasDiscount && packageItem.originalPrice && (
            <>
              <span className="text-slate-500 line-through font-mono tabular-nums">
                R$ {packageItem.originalPrice.toFixed(2).replace('.', ',')}
              </span>
              {discountPercent !== null && discountPercent > 0 && (
                <span className="text-emerald-400 font-semibold font-mono tabular-nums">
                  -{discountPercent}%
                </span>
              )}
            </>
          )}
        </div>

        <div className="flex items-baseline justify-between gap-2 mt-0.5">
          <div className="flex items-baseline gap-1">
            <span className="text-xs font-semibold text-slate-400">R$</span>
            <span className="text-2xl font-extrabold text-white tracking-tight font-mono tabular-nums">
              {packageItem.price.toFixed(2).replace('.', ',')}
            </span>
          </div>
          <span className="text-[11px] text-slate-400 whitespace-nowrap">via Pix</span>
        </div>

        <button
          type="button"
          onClick={() => onBuy(packageItem)}
          className="mt-3 w-full min-h-[42px] flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg font-bold text-sm text-slate-950 bg-emerald-400 hover:bg-emerald-300 active:scale-[0.99] transition-all duration-150 cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        >
          <span>Comprar agora</span>
          <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
        </button>
      </div>
    </article>
  );
};
