import React, { useState, useRef, useEffect } from 'react';
import { BumpType, PackageItem, PackageCategory, SmmServiceIdType } from '../../types';
import {
  Package,
  PlusCircle,
  Search,
  Edit2,
  Trash2,
  CheckCircle,
  Eye,
  Sliders,
  Sparkles,
  Tag,
  Clock,
  RotateCcw,
  Users,
  Heart,
  Flame,
  Check,
  X,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Copy
} from 'lucide-react';
import { useToast } from '../Toast';
import { safeDisplayText } from '../../utils/formatError';

export function generateUniquePackageId(
  category: PackageCategory,
  existingPackages: PackageItem[]
): string {
  const existingIds = new Set(existingPackages.map((p) => p.id));
  let candidate = '';
  do {
    const randomSuffix = Math.random().toString(36).slice(2, 7);
    candidate = `pkg-${category}-${Date.now().toString(36)}-${randomSuffix}`;
  } while (existingIds.has(candidate));
  return candidate;
}

export function buildCopiedPackageName(
  originalName: string,
  existingPackages: PackageItem[]
): string {
  const cleanBase = safeDisplayText(originalName, 'Pacote').trim() || 'Pacote';
  const existingNames = new Set(
    existingPackages.map((p) => safeDisplayText(p.name, '').trim().toLowerCase())
  );

  const firstAttempt = `${cleanBase} (Cópia)`;
  if (!existingNames.has(firstAttempt.toLowerCase())) {
    return firstAttempt;
  }

  let copyIndex = 2;
  while (existingNames.has(`${cleanBase} (Cópia ${copyIndex})`.toLowerCase())) {
    copyIndex += 1;
  }
  return `${cleanBase} (Cópia ${copyIndex})`;
}

interface PackagesSectionProps {
  packages: PackageItem[];
  onSavePackage: (pkg: PackageItem) => void;
  onDeletePackage: (id: string) => void;
  onToggleActive: (id: string) => void;
  onResetDefaults: () => void;
  initialOpenForm?: boolean;
}

export const PackagesSection: React.FC<PackagesSectionProps> = ({
  packages,
  onSavePackage,
  onDeletePackage,
  onToggleActive,
  onResetDefaults,
  initialOpenForm = false,
}) => {
  const { showToast } = useToast();
  const formRef = useRef<HTMLDivElement>(null);

  // Form State
  const [isFormOpen, setIsFormOpen] = useState(initialOpenForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<PackageCategory>('seguidores');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState<number>(1000);
  const [price, setPrice] = useState<string>('19.90');
  const [originalPrice, setOriginalPrice] = useState<string>('34.90');
  const [highlightTag, setHighlightTag] = useState('Mais Vendido');
  const [deliveryTime, setDeliveryTime] = useState('5 a 15 minutos');
  const [serviceId, setServiceId] = useState<string>('101');
  const [serviceIdType, setServiceIdType] = useState<'' | SmmServiceIdType>('');
  const [minPerPost, setMinPerPost] = useState<number>(50);
  const [bumpEnabled, setBumpEnabled] = useState<boolean>(false);
  const [bumpType, setBumpType] = useState<BumpType>('curtidas');
  const [bumpQuantity, setBumpQuantity] = useState<number>(500);
  const [bumpPrice, setBumpPrice] = useState<string>('2.00');
  const [bumpServiceId, setBumpServiceId] = useState<string>('201');
  const [sortOrder, setSortOrder] = useState<string>('100');
  const [featuresText, setFeaturesText] = useState(
    'Perfis Reais & Brasileiros\nInício Automático em Minutos\nSem necessidade de senha\nGarantia de reposição 30 dias'
  );

  const getDefaultMinPerPost = (cat: PackageCategory): number => (cat === 'views' ? 100 : 50);

  // Filter & Search
  const [categoryFilter, setCategoryFilter] = useState<PackageCategory | 'all'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [deletingPackage, setDeletingPackage] = useState<PackageItem | null>(null);

  useEffect(() => {
    if (initialOpenForm) {
      setIsFormOpen(true);
      setTimeout(() => {
        formRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [initialOpenForm]);

  const resetForm = () => {
    setEditingId(null);
    setCategory('seguidores');
    setName('');
    setQuantity(1000);
    setPrice('19.90');
    setOriginalPrice('34.90');
    setHighlightTag('Mais Vendido');
    setDeliveryTime('5 a 15 minutos');
    setServiceId('101');
    setServiceIdType('');
    setMinPerPost(50);
    setBumpEnabled(false);
    setBumpType('curtidas');
    setBumpQuantity(500);
    setBumpPrice('2.00');
    setBumpServiceId('201');
    setSortOrder('100');
    setFeaturesText(
      'Perfis Reais & Brasileiros\nInício Automático em Minutos\nSem necessidade de senha\nGarantia de reposição 30 dias'
    );
  };

  const handleStartEdit = (pkg: PackageItem) => {
    setEditingId(pkg.id);
    setCategory(pkg.category);
    setName(pkg.name);
    setQuantity(pkg.quantity);
    setPrice(pkg.price.toFixed(2));
    setOriginalPrice(pkg.originalPrice ? pkg.originalPrice.toFixed(2) : '');
    setHighlightTag(pkg.highlightTag || '');
    setDeliveryTime(pkg.deliveryTime || '5 a 15 minutos');
    setServiceId(pkg.serviceId ? String(pkg.serviceId) : '');
    setServiceIdType(
      pkg.serviceIdType === 'provider'
        ? 'provider'
        : pkg.serviceIdType === 'internal'
        ? 'internal'
        : ''
    );
    setMinPerPost(
      pkg.minPerPost && Number(pkg.minPerPost) > 0
        ? Number(pkg.minPerPost)
        : getDefaultMinPerPost(pkg.category)
    );
    if (pkg.bump) {
      setBumpEnabled(pkg.bump.enabled === true);
      setBumpType(pkg.bump.type === 'views' ? 'views' : 'curtidas');
      setBumpQuantity(Number(pkg.bump.quantity) || 500);
      setBumpPrice(
        Number.isFinite(Number(pkg.bump.price)) ? Number(pkg.bump.price).toFixed(2) : '2.00'
      );
      setBumpServiceId(pkg.bump.serviceId ? String(pkg.bump.serviceId) : '');
    } else {
      setBumpEnabled(false);
      setBumpType('curtidas');
      setBumpQuantity(500);
      setBumpPrice('2.00');
      setBumpServiceId('201');
    }
    setSortOrder(
      typeof pkg.sortOrder === 'number' && Number.isFinite(pkg.sortOrder)
        ? String(Math.round(pkg.sortOrder))
        : '100'
    );
    setFeaturesText([...(Array.isArray(pkg.features) ? pkg.features : [])].join('\n'));
    setIsFormOpen(true);

    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  };

  const handleDuplicatePackage = (pkg: PackageItem) => {
    const resolvedMin =
      pkg.category === 'curtidas' || pkg.category === 'views'
        ? pkg.minPerPost && Number(pkg.minPerPost) > 0
          ? Number(pkg.minPerPost)
          : getDefaultMinPerPost(pkg.category)
        : undefined;

    const duplicatedPkg: PackageItem = {
      id: generateUniquePackageId(pkg.category, packages),
      name: buildCopiedPackageName(pkg.name, packages),
      category: pkg.category,
      quantity: Number(pkg.quantity) || 1000,
      price: Number(pkg.price) || 1,
      originalPrice:
        pkg.originalPrice !== undefined && Number(pkg.originalPrice) > 0
          ? Number(pkg.originalPrice)
          : undefined,
      highlightTag: pkg.highlightTag ? String(pkg.highlightTag) : undefined,
      deliveryTime: pkg.deliveryTime ? String(pkg.deliveryTime) : '5 a 15 minutos',
      serviceId: pkg.serviceId ? String(pkg.serviceId) : undefined,
      ...(pkg.serviceIdType ? { serviceIdType: pkg.serviceIdType } : {}),
      ...(resolvedMin !== undefined ? { minPerPost: resolvedMin } : {}),
      ...(pkg.bump ? { bump: { ...pkg.bump } } : {}),
      sortOrder:
        typeof pkg.sortOrder === 'number' && Number.isFinite(pkg.sortOrder)
          ? Math.round(pkg.sortOrder)
          : 100,
      active: pkg.active !== false,
      features: Array.isArray(pkg.features) ? [...pkg.features] : [],
      createdAt: Date.now(),
    };

    onSavePackage(duplicatedPkg);
    handleStartEdit(duplicatedPkg);
    showToast(`Pacote "${duplicatedPkg.name}" duplicado com sucesso!`, 'success');
  };

  const handleCancelEdit = () => {
    resetForm();
    setIsFormOpen(false);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      showToast('O nome do pacote é obrigatório.', 'error');
      return;
    }

    const numPrice = parseFloat(price.replace(',', '.'));
    if (isNaN(numPrice) || numPrice <= 0) {
      showToast('Digite um preço válido.', 'error');
      return;
    }

    const numOriginal = originalPrice ? parseFloat(originalPrice.replace(',', '.')) : undefined;

    const parsedFeatures = featuresText
      .split('\n')
      .map((f) => f.trim())
      .filter((f) => f.length > 0);

    const existingPkg = editingId ? packages.find((p) => p.id === editingId) : undefined;
    const resolvedMinPerPost =
      category === 'curtidas' || category === 'views'
        ? Math.max(1, Math.round(Number(minPerPost) || getDefaultMinPerPost(category)))
        : undefined;

    const numBumpPrice = parseFloat(bumpPrice.replace(',', '.'));
    const cleanBumpQty = Math.round(Number(bumpQuantity));
    const cleanBumpServiceId = bumpServiceId.trim();

    if (bumpEnabled) {
      if (!Number.isFinite(cleanBumpQty) || cleanBumpQty <= 0) {
        showToast('Informe uma quantidade válida para o Extra do pacote.', 'error');
        return;
      }
      if (isNaN(numBumpPrice) || numBumpPrice <= 0) {
        showToast('Informe um valor adicional válido (maior que R$ 0,00) para o Extra.', 'error');
        return;
      }
      if (!cleanBumpServiceId) {
        showToast('Informe o ID do serviço SMM para o Extra do pacote.', 'error');
        return;
      }
    }

    const bumpPayload =
      bumpEnabled ||
      (Number.isFinite(cleanBumpQty) &&
        cleanBumpQty > 0 &&
        !isNaN(numBumpPrice) &&
        numBumpPrice >= 0)
        ? {
            enabled: bumpEnabled,
            type: bumpType,
            quantity: Math.max(1, cleanBumpQty || 500),
            price: !isNaN(numBumpPrice) && numBumpPrice >= 0 ? Number(numBumpPrice.toFixed(2)) : 2,
            ...(cleanBumpServiceId ? { serviceId: cleanBumpServiceId } : {}),
          }
        : undefined;

    const trimmedSort = sortOrder.trim();
    const parsedSortOrder = trimmedSort === '' ? 100 : Math.round(Number(trimmedSort));
    if (!Number.isFinite(parsedSortOrder) || parsedSortOrder < 0 || parsedSortOrder > 999_999) {
      showToast('Informe uma Ordem / Prioridade válida (número inteiro a partir de 0).', 'error');
      return;
    }

    const targetPkg: PackageItem = {
      id: editingId || generateUniquePackageId(category, packages),
      name: name.trim(),
      category,
      quantity: Number(quantity) || 1000,
      price: numPrice,
      originalPrice: numOriginal && !isNaN(numOriginal) ? numOriginal : undefined,
      highlightTag: highlightTag.trim() || undefined,
      deliveryTime: deliveryTime.trim() || '5 a 15 minutos',
      serviceId: serviceId.trim() || undefined,
      ...(serviceIdType ? { serviceIdType } : {}),
      ...(resolvedMinPerPost !== undefined ? { minPerPost: resolvedMinPerPost } : {}),
      ...(bumpPayload ? { bump: bumpPayload } : {}),
      sortOrder: parsedSortOrder,
      active: existingPkg ? existingPkg.active !== false : true,
      features: parsedFeatures.length > 0 ? parsedFeatures : ['Entrega Rápida', 'Qualidade Garantida'],
      createdAt: existingPkg?.createdAt || Date.now(),
    };

    onSavePackage(targetPkg);
    showToast(editingId ? 'Pacote atualizado com sucesso!' : 'Novo pacote criado com sucesso!', 'success');
    resetForm();
    setIsFormOpen(false);
  };

  const confirmDelete = () => {
    if (deletingPackage) {
      onDeletePackage(deletingPackage.id);
      showToast(`Pacote "${deletingPackage.name}" removido!`, 'info');
      setDeletingPackage(null);
    }
  };

  // Filtered & sorted packages (by sortOrder ASC, id ASC)
  const filteredPackages = packages
    .filter((pkg) => {
      const matchesCategory = categoryFilter === 'all' || pkg.category === categoryFilter;
      const term = searchTerm.trim().toLowerCase();
      const matchesSearch =
        term === '' ||
        safeDisplayText(pkg.name).toLowerCase().includes(term) ||
        safeDisplayText(pkg.id).toLowerCase().includes(term) ||
        safeDisplayText(pkg.serviceId).toLowerCase().includes(term) ||
        safeDisplayText(pkg.highlightTag).toLowerCase().includes(term);
      return matchesCategory && matchesSearch;
    })
    .sort((a, b) => (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || a.id.localeCompare(b.id));

  const countSeguidores = packages.filter((p) => p.category === 'seguidores').length;
  const countCurtidas = packages.filter((p) => p.category === 'curtidas').length;
  const countViews = packages.filter((p) => p.category === 'views').length;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header & Toggle Form Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-[#0B0F1E] border border-slate-800/90 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <Package className="w-6 h-6 text-purple-400" />
            <span>Gerenciar Pacotes</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure preços, descontos, categorias e vincule o ID do serviço Up Mídias.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onResetDefaults}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-900 border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer"
            title="Restaurar pacotes originais de Seguidores, Curtidas e Views"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Restaurar Padrões</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isFormOpen && editingId) {
                resetForm();
              } else {
                setIsFormOpen(!isFormOpen);
              }
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer ${
              isFormOpen
                ? 'bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700'
                : 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-purple-950/40 hover:from-purple-500 hover:to-indigo-500'
            }`}
          >
            {isFormOpen ? (
              <>
                <ChevronUp className="w-4 h-4" />
                <span>Ocultar Formulário</span>
              </>
            ) : (
              <>
                <PlusCircle className="w-4 h-4" />
                <span>➕ Novo Pacote</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* ==========================================
          FORMULÁRIO RETRÁTIL (Criação / Edição)
          ========================================== */}
      {isFormOpen && (
        <div
          ref={formRef}
          className="p-5 sm:p-7 rounded-2xl bg-gradient-to-br from-[#0D1222] to-[#0A0E1A] border border-purple-500/30 shadow-xl space-y-5 animate-in slide-in-from-top-4 duration-200"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <Sliders className="w-4 h-4 text-purple-400" />
                <span>{editingId ? 'Editar Pacote' : 'Cadastrar Novo Pacote'}</span>
              </h2>
              <p className="text-xs text-slate-400">
                {editingId
                  ? 'Modifique os detalhes abaixo para atualizar a vitrine em tempo real.'
                  : 'Preencha os dados para disponibilizar o pacote imediatamente aos clientes.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleCancelEdit}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmitForm} className="space-y-4">
            {/* Categoria Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                Categoria do Pacote
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['seguidores', 'curtidas', 'views'] as PackageCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat);
                      if (cat === 'curtidas' || cat === 'views') {
                        setMinPerPost((prev) => {
                          if (!editingId || prev === 50 || prev === 100) {
                            return getDefaultMinPerPost(cat);
                          }
                          return prev;
                        });
                      }
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      category === cat
                        ? 'bg-purple-600 text-white shadow-md shadow-purple-950/40 border border-purple-400/40'
                        : 'bg-slate-900/90 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {cat === 'seguidores' && <Users className="w-3.5 h-3.5" />}
                    {cat === 'curtidas' && <Heart className="w-3.5 h-3.5" />}
                    {cat === 'views' && <Eye className="w-3.5 h-3.5" />}
                    <span>{cat}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Row 1: Nome, Quantidade & Ordem / Prioridade */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Nome do Pacote
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: 1.000 Seguidores Brasileiros Reais"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Quantidade
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(parseInt(e.target.value, 10) || 0)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <label
                    htmlFor="package-sort-order-input"
                    className="block text-xs font-bold text-slate-300 uppercase tracking-wider"
                  >
                    Ordem / Prioridade
                  </label>
                  <span className="text-[10px] text-slate-400">1, 2, 3...</span>
                </div>
                <input
                  id="package-sort-order-input"
                  type="number"
                  min={0}
                  max={999999}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  placeholder="100"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                />
              </div>
            </div>

            {/* Row 2: Preço com Desconto, Preço Original & ID Up Mídias */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Preço de Venda (R$)
                </label>
                <input
                  type="text"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="19.90"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Preço Original Riscado (R$)
                </label>
                <input
                  type="text"
                  value={originalPrice}
                  onChange={(e) => setOriginalPrice(e.target.value)}
                  placeholder="34.90"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-purple-300 uppercase tracking-wider">
                    ID Serviço Up Mídias (SMM)
                  </label>
                  <span className="text-[10px] text-slate-400">serviceId + tipo</span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={serviceId}
                    onChange={(e) => setServiceId(e.target.value)}
                    placeholder="Ex: 101 ou 1042"
                    className="col-span-3 w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-purple-500/40 text-purple-200 text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-400"
                  />
                  <select
                    aria-label="Tipo de ID do serviço na Up Mídias"
                    value={serviceIdType}
                    onChange={(e) => {
                      const val = e.target.value;
                      setServiceIdType(val === 'provider' ? 'provider' : val === 'internal' ? 'internal' : '');
                    }}
                    className="col-span-2 w-full px-2.5 py-2.5 rounded-xl bg-slate-900 border border-purple-500/40 text-purple-100 text-xs font-mono focus:outline-none focus:border-purple-400"
                    title="service_id_type enviado para a Up Mídias"
                  >
                    <option value="">Padrão global</option>
                    <option value="internal">internal</option>
                    <option value="provider">provider</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Row 3: Tag de Destaque, Tempo de Entrega & Mínimo por publicação */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Tag de Destaque (Badge)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={highlightTag}
                    onChange={(e) => setHighlightTag(e.target.value)}
                    placeholder="Mais Vendido, Promoção, etc."
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                  />
                  <select
                    onChange={(e) => setHighlightTag(e.target.value)}
                    className="px-2 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-300 focus:outline-none"
                    value=""
                  >
                    <option value="" disabled>Tags Rápidas</option>
                    <option value="Mais Vendido">Mais Vendido</option>
                    <option value="Promoção">Promoção</option>
                    <option value="Super Desconto">Super Desconto</option>
                    <option value="Entrega Rápida">Entrega Rápida</option>
                    <option value="VIP">VIP</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Tempo Estimado de Entrega
                </label>
                <input
                  type="text"
                  value={deliveryTime}
                  onChange={(e) => setDeliveryTime(e.target.value)}
                  placeholder="5 a 15 minutos"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="min-per-post-input"
                    className="block text-xs font-bold text-cyan-300 uppercase tracking-wider"
                  >
                    Mínimo por publicação
                  </label>
                  <span className="text-[10px] text-slate-400">
                    {category === 'views' ? 'Padrão: 100' : category === 'curtidas' ? 'Padrão: 50' : 'Curtidas/Views'}
                  </span>
                </div>
                <input
                  id="min-per-post-input"
                  type="number"
                  min={1}
                  disabled={category === 'seguidores'}
                  value={category === 'seguidores' ? '' : minPerPost}
                  onChange={(e) => setMinPerPost(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  placeholder={category === 'seguidores' ? 'Não aplicável (Perfil @)' : category === 'views' ? '100' : '50'}
                  className={`w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border text-xs sm:text-sm font-mono focus:outline-none ${
                    category === 'seguidores'
                      ? 'border-slate-800 text-slate-500 opacity-60 cursor-not-allowed'
                      : 'border-cyan-500/40 text-cyan-100 focus:border-cyan-400'
                  }`}
                />
              </div>
            </div>

            {/* Row 4: Extra / Order Bump do Pacote */}
            <div className="p-4 rounded-xl bg-slate-900/75 border border-emerald-500/25 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-bold text-white uppercase tracking-wider">
                      Extra do Pacote (Order Bump no Checkout)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Ofereça Curtidas ou Views extras com seleção direta de publicações no checkout.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-300">
                    {bumpEnabled ? 'Ativo' : 'Inativo'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={bumpEnabled}
                    onClick={() => setBumpEnabled(!bumpEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      bumpEnabled ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                    aria-label="Ativar ou desativar extra do pacote"
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        bumpEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {bumpEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                      Tipo do Extra
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['curtidas', 'views'] as BumpType[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setBumpType(t);
                            if (t === 'views' && (bumpServiceId === '201' || !bumpServiceId)) {
                              setBumpServiceId('301');
                            } else if (t === 'curtidas' && (bumpServiceId === '301' || !bumpServiceId)) {
                              setBumpServiceId('201');
                            }
                          }}
                          className={`py-2 px-2.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer flex items-center justify-center gap-1 ${
                            bumpType === t
                              ? 'bg-emerald-600 text-white border border-emerald-400/50'
                              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-700'
                          }`}
                        >
                          {t === 'curtidas' ? (
                            <Heart className="w-3 h-3" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                          <span>{t}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                      Quantidade Extra
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={bumpQuantity}
                      onChange={(e) => setBumpQuantity(parseInt(e.target.value, 10) || 0)}
                      placeholder="500"
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                      Valor Adicional (R$)
                    </label>
                    <input
                      type="text"
                      value={bumpPrice}
                      onChange={(e) => setBumpPrice(e.target.value)}
                      placeholder="2.00"
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700/80 text-emerald-300 text-xs sm:text-sm font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-purple-300 uppercase tracking-wider">
                      ID SMM do Extra
                    </label>
                    <input
                      type="text"
                      value={bumpServiceId}
                      onChange={(e) => setBumpServiceId(e.target.value)}
                      placeholder={bumpType === 'views' ? '301' : '201'}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-purple-500/40 text-purple-200 text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-400"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Row 5: Benefícios / Features */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                Lista de Benefícios (1 por linha)
              </label>
              <textarea
                rows={3}
                value={featuresText}
                onChange={(e) => setFeaturesText(e.target.value)}
                placeholder="Perfis Reais & Brasileiros&#10;Início Automático em Minutos&#10;Sem necessidade de senha"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-white text-xs focus:outline-none focus:border-purple-500 leading-relaxed font-sans"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-purple-950/40 transition-all cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{editingId ? 'Salvar Alterações' : 'Criar Pacote Agora'}</span>
              </button>

              <button
                type="button"
                onClick={handleCancelEdit}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==========================================
          FILTRO POR CATEGORIA E BUSCA
          ========================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#0B0F1E] border border-slate-800/90">
        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Todos ({packages.length})
          </button>

          <button
            type="button"
            onClick={() => setCategoryFilter('seguidores')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              categoryFilter === 'seguidores'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Seguidores ({countSeguidores})</span>
          </button>

          <button
            type="button"
            onClick={() => setCategoryFilter('curtidas')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              categoryFilter === 'curtidas'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Heart className="w-3.5 h-3.5" />
            <span>Curtidas ({countCurtidas})</span>
          </button>

          <button
            type="button"
            onClick={() => setCategoryFilter('views')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              categoryFilter === 'views'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Views ({countViews})</span>
          </button>
        </div>

        {/* Live Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nome ou ID..."
            className="w-full pl-9 pr-3.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white text-xs"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* ==========================================
          GRADE DE CARTÕES EMPILHADOS (STACKED CARDS)
          Responsivo, sem quebra de tela ou tabelas largas!
          ========================================== */}
      {filteredPackages.length === 0 ? (
        <div className="p-8 text-center rounded-2xl bg-[#0B0F1E] border border-slate-800">
          <Package className="w-8 h-8 text-slate-500 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-300">Nenhum pacote encontrado</p>
          <p className="text-xs text-slate-500 mt-1">
            Tente mudar o filtro de categoria ou o termo de busca.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredPackages.map((pkg) => {
            const hasDiscount = pkg.originalPrice && pkg.originalPrice > pkg.price;
            const discountPercent = hasDiscount
              ? Math.round(((pkg.originalPrice! - pkg.price) / pkg.originalPrice!) * 100)
              : 0;

            return (
              <div
                key={pkg.id}
                className={`p-4 sm:p-5 rounded-2xl border transition-all flex flex-col justify-between gap-4 ${
                  pkg.active
                    ? 'bg-[#0B0F1E] border-slate-800/90 hover:border-purple-500/40 shadow-sm'
                    : 'bg-[#080B14] border-slate-800/50 opacity-60'
                }`}
              >
                {/* Card Top: Badges & Status Switch */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      title="Ordem / Prioridade na vitrine (menor número aparece primeiro)"
                      className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-800/90 text-slate-300 border border-slate-700/80"
                    >
                      Ordem #{typeof pkg.sortOrder === 'number' && Number.isFinite(pkg.sortOrder) ? pkg.sortOrder : 100}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider bg-purple-500/15 text-purple-300 border border-purple-500/30">
                      {safeDisplayText(pkg.category, 'seguidores')}
                    </span>
                    {pkg.highlightTag && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                        <Flame className="w-3 h-3 text-amber-400" />
                        <span>{safeDisplayText(pkg.highlightTag)}</span>
                      </span>
                    )}
                  </div>

                  {/* Switch Ativar / Pausar */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-400">
                      {pkg.active ? 'Ativo' : 'Pausado'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleActive(pkg.id)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        pkg.active ? 'bg-emerald-500' : 'bg-slate-700'
                      }`}
                      aria-label={pkg.active ? 'Pausar pacote' : 'Ativar pacote'}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          pkg.active ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Card Content: Title, Quantidade & Service ID */}
                <div className="space-y-1.5">
                  <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
                    {safeDisplayText(pkg.name, 'Pacote')}
                  </h3>

                  <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap">
                    <span className="font-mono tabular-nums font-semibold text-slate-200">
                      {(Number(pkg.quantity) || 0).toLocaleString('pt-BR')} unidades
                    </span>
                    <span>·</span>
                    <span className="flex items-center gap-1 text-[11px] font-mono text-purple-300 bg-purple-950/50 px-2 py-0.5 rounded border border-purple-800/40">
                      <span>ID SMM: #{safeDisplayText(pkg.serviceId, '101')}</span>
                    </span>
                    <span>·</span>
                    <span className="text-[11px] flex items-center gap-1 text-slate-400">
                      <Clock className="w-3 h-3" />
                      <span>{safeDisplayText(pkg.deliveryTime, '5 a 15 min')}</span>
                    </span>
                    {(pkg.category === 'curtidas' || pkg.category === 'views') && (
                      <>
                        <span>·</span>
                        <span className="text-[11px] font-mono text-cyan-300 bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-800/40">
                          Mín/post: {pkg.minPerPost ?? getDefaultMinPerPost(pkg.category)}
                        </span>
                      </>
                    )}
                    {pkg.bump?.enabled && (
                      <>
                        <span>·</span>
                        <span className="text-[11px] font-mono text-emerald-300 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-700/40">
                          Extra: +{Number(pkg.bump.quantity).toLocaleString('pt-BR')}{' '}
                          {pkg.bump.type === 'views' ? 'Views' : 'Curtidas'} (+R${' '}
                          {Number(pkg.bump.price).toFixed(2).replace('.', ',')})
                          {pkg.bump.serviceId ? ` · SMM #${safeDisplayText(pkg.bump.serviceId)}` : ''}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Price display */}
                  <div className="flex items-baseline gap-2 pt-1">
                    <span className="text-xl font-extrabold text-white font-mono tabular-nums tracking-tight">
                      R$ {(Number(pkg.price) || 0).toFixed(2)}
                    </span>
                    {hasDiscount && (
                      <>
                        <span className="text-xs text-slate-500 line-through font-mono tabular-nums">
                          R$ {(Number(pkg.originalPrice) || 0).toFixed(2)}
                        </span>
                        <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/15 px-1.5 py-0.2 rounded">
                          -{discountPercent}%
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Features Preview */}
                <div className="space-y-1 text-[11px] text-slate-400 border-t border-slate-800/80 pt-2.5">
                  {(Array.isArray(pkg.features) ? pkg.features : []).slice(0, 2).map((feat, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 truncate">
                      <Check className="w-3 h-3 text-purple-400 shrink-0" />
                      <span className="truncate">{safeDisplayText(feat)}</span>
                    </div>
                  ))}
                </div>

                {/* Card Bottom: Duplicate, Edit & Delete Buttons */}
                <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-800/60 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleDuplicatePackage(pkg)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-cyan-300 hover:text-white bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-800/50 transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Duplicar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleStartEdit(pkg)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-purple-300 hover:text-white bg-purple-950/40 hover:bg-purple-900/60 border border-purple-800/50 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeletingPackage(pkg)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-300 hover:text-white bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingPackage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => setDeletingPackage(null)}
          />
          <div className="relative w-full max-w-sm rounded-2xl bg-[#0D1222] border border-slate-800 p-6 shadow-2xl z-10 text-slate-100 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">Excluir Pacote?</h4>
                <p className="text-xs text-slate-400">Esta ação não pode ser desfeita.</p>
              </div>
            </div>

            <p className="text-xs text-slate-300">
              Tem certeza que deseja excluir o pacote <strong className="text-white">"{safeDisplayText(deletingPackage.name, 'Pacote')}"</strong>?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingPackage(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 shadow-md"
              >
                Sim, Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
