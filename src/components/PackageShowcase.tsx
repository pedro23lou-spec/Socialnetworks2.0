import React from 'react';
import { PackageItem, PackageCategory } from '../types';
import { PackageCard } from './PackageCard';
import { SlidersHorizontal, Users, Heart, Eye, ShieldCheck } from 'lucide-react';

interface PackageShowcaseProps {
  packages: PackageItem[];
  selectedCategory: PackageCategory | 'all';
  onSelectCategory: (category: PackageCategory | 'all') => void;
  onBuyPackage: (item: PackageItem) => void;
  onResetFilters: () => void;
}

export const PackageShowcase: React.FC<PackageShowcaseProps> = ({
  packages,
  selectedCategory,
  onSelectCategory,
  onBuyPackage,
  onResetFilters,
}) => {
  // Only display active packages in the customer store, ordered by sortOrder ASC, id ASC
  const activePackages = packages
    .filter((pkg) => pkg.active)
    .sort((a, b) => (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || a.id.localeCompare(b.id));

  const countByCategory = {
    all: activePackages.length,
    seguidores: activePackages.filter((p) => p.category === 'seguidores').length,
    curtidas: activePackages.filter((p) => p.category === 'curtidas').length,
    views: activePackages.filter((p) => p.category === 'views').length,
  };

  // Filter by category: seguidores, curtidas, views
  const filteredPackages = activePackages.filter(
    (pkg) => selectedCategory === 'all' || pkg.category === selectedCategory
  );

  const filterTabs: {
    id: PackageCategory | 'all';
    label: string;
    count: number;
    icon?: React.ReactNode;
  }[] = [
    { id: 'all', label: 'Todos', count: countByCategory.all },
    {
      id: 'seguidores',
      label: 'Seguidores',
      count: countByCategory.seguidores,
      icon: <Users className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'curtidas',
      label: 'Curtidas',
      count: countByCategory.curtidas,
      icon: <Heart className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'views',
      label: 'Views',
      count: countByCategory.views,
      icon: <Eye className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  return (
    <section
      id="pacotes"
      className="relative pt-4 pb-12 sm:pt-7 sm:pb-16 overflow-x-clip"
    >
      {/* Subtle purple ambient glow keeping dark storefront identity */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[640px] h-[220px] bg-purple-600/12 blur-[110px] rounded-full -z-10"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Single discrete trust line on small mobile screens (shown in Header on sm+) */}
        <div className="sm:hidden flex items-center gap-1.5 text-[11px] text-slate-400 mb-3 whitespace-nowrap overflow-x-auto no-scrollbar">
          <ShieldCheck className="w-3.5 h-3.5 text-purple-400 shrink-0" />
          <span>Sem senha</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>Pix 24h</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>Entrega automática</span>
        </div>

        {/* Compact Top Bar: Single H1 + Single Category Filter Group */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 mb-5 sm:mb-6">
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-extrabold tracking-tight text-white text-balance">
            Alavanque suas{' '}
            <span className="bg-gradient-to-r from-purple-400 to-indigo-300 bg-clip-text text-transparent">
              Redes Sociais
            </span>
          </h1>

          <div
            role="tablist"
            aria-label="Filtrar pacotes por categoria"
            className="flex items-center gap-1 p-1 rounded-xl bg-[#0D1221] border border-slate-700/80 w-full sm:w-auto"
          >
            {filterTabs.map((tab) => {
              const isActive = selectedCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onSelectCategory(tab.id)}
                  className={`flex-auto sm:flex-initial min-h-[40px] px-2 sm:px-4 py-2 rounded-lg text-[11px] min-[360px]:text-xs sm:text-sm transition-all duration-150 cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${
                    isActive
                      ? 'bg-purple-600 text-white font-bold shadow-md shadow-purple-900/60 ring-1 ring-purple-400/60'
                      : 'text-slate-400 font-medium hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {tab.icon && <span className="hidden sm:inline-flex">{tab.icon}</span>}
                  <span>{tab.label}</span>
                  <span
                    className={`hidden sm:inline text-[11px] font-mono tabular-nums ${
                      isActive ? 'text-purple-100' : 'text-slate-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Direct Package Grid */}
        {filteredPackages.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredPackages.map((pkg) => (
              <PackageCard key={pkg.id} packageItem={pkg} onBuy={onBuyPackage} />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-xl bg-[#0F1424] border border-slate-800">
            <div className="w-12 h-12 rounded-xl bg-slate-800/80 flex items-center justify-center text-slate-400 mb-3.5">
              <SlidersHorizontal className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-white mb-1.5">
              Nenhum pacote disponível nesta categoria
            </h2>
            <p className="text-sm text-slate-400 max-w-md mb-5">
              Veja todas as opções ativas ou escolha outra categoria acima.
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-purple-600 hover:bg-purple-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Ver todos os pacotes
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
