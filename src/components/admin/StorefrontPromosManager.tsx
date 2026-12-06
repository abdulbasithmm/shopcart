import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Image as ImageIcon,
  Plus,
  Edit,
  Trash2,
  Upload,
  RefreshCw,
  X,
  Link2,
  ExternalLink,
  CheckCircle2,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  LayoutTemplate,
  Sparkles,
} from 'lucide-react';
import { Product, PromoPlacement, StorefrontPromoItem } from '../../types';
import {
  fetchAdminPromos,
  createAdminPromo,
  updateAdminPromo,
  deleteAdminPromo,
  uploadAdminPromoImage,
} from '../../services/promoService';
import { formatPrice } from '../../utils/format';
import { useToast } from '../../context/ToastContext';

interface StorefrontPromosManagerProps {
  products: Product[];
  categories: Array<{ id: string; name: string }>;
  initialTab?: PromoPlacement;
  onCountChange?: (counts: { banners: number; posters: number }) => void;
}

interface PromoFormState {
  id: string | null;
  placement: PromoPlacement;
  title: string;
  imageUrl: string;
  productId: string;
  category: string;
  fit: 'cover' | 'ambient-contain';
  displayOrder: number;
  isActive: boolean;
}

export const StorefrontPromosManager: React.FC<StorefrontPromosManagerProps> = ({
  products,
  categories,
  initialTab = 'ad_poster',
  onCountChange,
}) => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<PromoPlacement>(initialTab);
  const [banners, setBanners] = useState<StorefrontPromoItem[]>([]);
  const [posters, setPosters] = useState<StorefrontPromoItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);

  // Modal & Form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState<PromoFormState>({
    id: null,
    placement: 'ad_poster',
    title: '',
    imageUrl: '',
    productId: '',
    category: '',
    fit: 'cover',
    displayOrder: 1,
    isActive: true,
  });

  const loadPromos = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchAdminPromos();
      if (res.error) {
        showToast(res.error, 'error');
      }
      setBanners(res.banners || []);
      setPosters(res.posters || []);
      setMigrationPending(Boolean(res.migrationPending));
      onCountChange?.({
        banners: (res.banners || []).length,
        posters: (res.posters || []).length,
      });
    } finally {
      setIsLoading(false);
    }
  }, [onCountChange, showToast]);

  useEffect(() => {
    loadPromos();
  }, [loadPromos]);

  const currentItems = activeTab === 'ad_poster' ? posters : banners;

  const selectableCategories = categories.filter(
    (c) => c.id !== 'all' && c.name.toLowerCase() !== 'all categories'
  );

  const openCreateModal = (placement: PromoPlacement) => {
    const existingList = placement === 'ad_poster' ? posters : banners;
    const nextOrder =
      existingList.length > 0
        ? Math.max(...existingList.map((i) => Number(i.displayOrder) || 0)) + 1
        : 1;

    setForm({
      id: null,
      placement,
      title: '',
      imageUrl: '',
      productId: '',
      category: '',
      fit: 'cover',
      displayOrder: nextOrder,
      isActive: true,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: StorefrontPromoItem) => {
    setForm({
      id: item.id,
      placement: item.placement,
      title: item.title || '',
      imageUrl: item.imageUrl || '',
      productId: item.productId || '',
      category: item.category || '',
      fit: item.fit === 'ambient-contain' ? 'ambient-contain' : 'cover',
      displayOrder: Number(item.displayOrder) || 1,
      isActive: item.isActive !== false,
    });
    setIsModalOpen(true);
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingImage(true);
    try {
      const res = await uploadAdminPromoImage(file, form.placement);
      if (res.error || !res.url) {
        showToast(res.error || 'Could not upload image.', 'error');
        return;
      }
      setForm((prev) => ({
        ...prev,
        imageUrl: res.url,
        title:
          prev.title ||
          file.name
            .replace(/\.[^.]+$/, '')
            .replace(/[_-]+/g, ' ')
            .trim(),
      }));
      showToast('Image uploaded successfully!', 'success');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      showToast('Please enter a title.', 'error');
      return;
    }
    if (!form.imageUrl.trim()) {
      showToast('Please upload an image or enter an image URL.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        placement: form.placement,
        title: form.title.trim(),
        imageUrl: form.imageUrl.trim(),
        productId: form.productId.trim() || null,
        category: form.category.trim() || null,
        fit: form.fit,
        displayOrder: Number(form.displayOrder) || 1,
        isActive: form.isActive,
      };

      const res = form.id
        ? await updateAdminPromo(form.id, payload)
        : await createAdminPromo(payload);

      if (!res.success) {
        showToast(res.error || 'Could not save item.', 'error');
        return;
      }

      showToast(
        form.id
          ? `${form.placement === 'ad_poster' ? 'Advertising poster' : 'Hero banner'} updated.`
          : `${form.placement === 'ad_poster' ? 'Advertising poster' : 'Hero banner'} added to homepage!`,
        'success'
      );
      setIsModalOpen(false);
      setActiveTab(form.placement);
      await loadPromos();
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickLinkProduct = async (item: StorefrontPromoItem, nextProductId: string) => {
    setSavingRowId(item.id);
    try {
      const matched = products.find((p) => p.id === nextProductId);
      const res = await updateAdminPromo(item.id, {
        productId: nextProductId || null,
        ...(matched?.category && !item.category ? { category: matched.category } : {}),
      });
      if (!res.success) {
        showToast(res.error || 'Failed to update product link.', 'error');
        return;
      }
      showToast(
        matched
          ? `Linked "${item.title}" → ${matched.name}`
          : `Removed direct product link from "${item.title}"`,
        'success'
      );
      await loadPromos();
    } finally {
      setSavingRowId(null);
    }
  };

  const handleToggleActive = async (item: StorefrontPromoItem) => {
    setSavingRowId(item.id);
    try {
      const res = await updateAdminPromo(item.id, { isActive: !item.isActive });
      if (!res.success) {
        showToast(res.error || 'Could not update visibility.', 'error');
        return;
      }
      showToast(
        !item.isActive ? 'Now visible on homepage.' : 'Hidden from homepage.',
        'info'
      );
      await loadPromos();
    } finally {
      setSavingRowId(null);
    }
  };

  const handleMoveOrder = async (item: StorefrontPromoItem, direction: -1 | 1) => {
    const list = item.placement === 'ad_poster' ? posters : banners;
    const currentIndex = list.findIndex((x) => x.id === item.id);
    const swapIndex = currentIndex + direction;
    if (currentIndex < 0 || swapIndex < 0 || swapIndex >= list.length) return;

    const neighbor = list[swapIndex];
    setSavingRowId(item.id);
    try {
      const currentOrder = Number(item.displayOrder) || currentIndex + 1;
      const neighborOrder = Number(neighbor.displayOrder) || swapIndex + 1;
      const nextCurrentOrder = currentOrder === neighborOrder ? swapIndex + 1 : neighborOrder;
      const nextNeighborOrder = currentOrder === neighborOrder ? currentIndex + 1 : currentOrder;

      await Promise.all([
        updateAdminPromo(item.id, { displayOrder: nextCurrentOrder }),
        updateAdminPromo(neighbor.id, { displayOrder: nextNeighborOrder }),
      ]);
      await loadPromos();
    } finally {
      setSavingRowId(null);
    }
  };

  const handleDelete = async (item: StorefrontPromoItem) => {
    setSavingRowId(item.id);
    try {
      const res = await deleteAdminPromo(item.id);
      if (!res.success) {
        showToast(res.error || 'Failed to delete item.', 'error');
        return;
      }
      showToast(`Deleted "${item.title}"`, 'info');
      await loadPromos();
    } finally {
      setSavingRowId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Quick Add Actions */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#e58400] border border-amber-300 flex items-center justify-center shrink-0">
            <LayoutTemplate className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm sm:text-base text-slate-900">
              Homepage Banners &amp; Advertising Posters
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload homepage slider banners and horizontal advertising posters, and link each poster directly to any product.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={loadPromos}
            className="px-3 py-2 bg-slate-50 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModal('hero_banner')}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5 shadow-2xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-[#e58400]" />
            <span>Add Hero Banner</span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModal('ad_poster')}
            className="px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Ad Poster</span>
          </button>
        </div>
      </div>

      {/* Segmented Placement Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-2xs self-start">
          <button
            type="button"
            onClick={() => setActiveTab('ad_poster')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'ad_poster'
                ? 'bg-[#e58400] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Advertising Posters ({posters.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('hero_banner')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'hero_banner'
                ? 'bg-[#e58400] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Hero Slider Banners ({banners.length})</span>
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {activeTab === 'ad_poster'
            ? 'Displayed in the draggable & swipeable Featured Campaigns rail on the homepage.'
            : 'Displayed in the top auto-sliding Hero Banner carousel on the homepage.'}
        </p>
      </div>

      {/* Helpful SQL Migration Notice (non-blocking — local store already works!) */}
      {migrationPending && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-[#e58400] shrink-0 mt-0.5" />
          <div>
            <strong>Instant Persistence Active:</strong> Your changes save right away. To also sync banners &amp; posters into your Supabase PostgreSQL table, run{' '}
            <code className="px-1.5 py-0.5 bg-white/80 rounded border border-amber-200 font-mono text-[11px]">
              supabase/storefront_promos_migration.sql
            </code>{' '}
            in the Supabase SQL Editor.
          </div>
        </div>
      )}

      {/* Items Grid */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          Loading {activeTab === 'ad_poster' ? 'advertising posters' : 'hero banners'}...
        </div>
      ) : currentItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
          <ImageIcon className="w-9 h-9 text-slate-400 mx-auto" />
          <div>
            <p className="text-sm font-bold text-slate-900">
              No {activeTab === 'ad_poster' ? 'advertising posters' : 'hero banners'} yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Upload your first {activeTab === 'ad_poster' ? 'poster' : 'banner'} and link it to a product or category.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openCreateModal(activeTab)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold rounded-xl cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>
              Add {activeTab === 'ad_poster' ? 'Advertising Poster' : 'Hero Banner'}
            </span>
          </button>
        </div>
      ) : (
        <div
          className={
            activeTab === 'ad_poster'
              ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'
              : 'grid grid-cols-1 md:grid-cols-2 gap-4'
          }
        >
          {currentItems.map((item, idx) => {
            const matchedProduct = item.productId
              ? products.find((p) => p.id === item.productId) || null
              : null;
            const isRowBusy = savingRowId === item.id;

            return (
              <div
                key={item.id}
                className={`bg-white rounded-2xl border overflow-hidden shadow-xs flex flex-col transition-all ${
                  item.isActive ? 'border-slate-200' : 'border-slate-200 opacity-70'
                }`}
              >
                {/* Preview Canvas */}
                <div
                  className={`relative w-full overflow-hidden bg-slate-900 ${
                    activeTab === 'ad_poster' ? 'aspect-[4/5]' : 'aspect-[16/9]'
                  }`}
                >
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className={`w-full h-full ${
                      item.fit === 'ambient-contain' ? 'object-contain' : 'object-cover'
                    } object-center block`}
                  />

                  {/* Order & Visibility Top Overlay */}
                  <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                    <span className="px-2 py-1 rounded-lg bg-slate-950/75 text-white font-mono text-[11px] font-bold backdrop-blur-xs">
                      #{idx + 1}
                    </span>

                    <button
                      type="button"
                      disabled={isRowBusy}
                      onClick={() => handleToggleActive(item)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 backdrop-blur-xs cursor-pointer transition-colors ${
                        item.isActive
                          ? 'bg-emerald-600/90 hover:bg-emerald-700 text-white'
                          : 'bg-slate-900/80 hover:bg-slate-800 text-slate-200'
                      }`}
                    >
                      {item.isActive ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      <span>{item.isActive ? 'Active' : 'Hidden'}</span>
                    </button>
                  </div>
                </div>

                {/* Details & Quick Product Linker */}
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2.5">
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-1">
                        {item.title}
                      </h4>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                        {matchedProduct ? (
                          <span className="text-[#e58400] font-semibold truncate">
                            Product: {matchedProduct.name} ({formatPrice(matchedProduct.price)})
                          </span>
                        ) : item.category ? (
                          <span>Fallback Category · {item.category}</span>
                        ) : (
                          <span>No product linked yet</span>
                        )}
                      </div>
                    </div>

                    {/* Inline Quick Product Link Dropdown */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                        <Link2 className="w-3 h-3 text-[#e58400]" />
                        <span>Click Destination Product</span>
                      </label>
                      <select
                        value={item.productId || ''}
                        disabled={isRowBusy}
                        onChange={(e) => handleQuickLinkProduct(item, e.target.value)}
                        className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#e58400]/30 focus:border-[#e58400] cursor-pointer"
                      >
                        <option value="">
                          {products.length === 0
                            ? 'Add products first to link directly'
                            : '— Link to a specific product —'}
                        </option>
                        {products.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.name} — {formatPrice(prod.price)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Card Action Bar */}
                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isRowBusy || idx === 0}
                        onClick={() => handleMoveOrder(item, -1)}
                        title="Move earlier"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 cursor-pointer transition-colors"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isRowBusy || idx === currentItems.length - 1}
                        onClick={() => handleMoveOrder(item, 1)}
                        title="Move later"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 cursor-pointer transition-colors"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => openEditModal(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Edit className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleDelete(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ===================================================================== */}
      {/* ADD / EDIT BANNER OR ADVERTISING POSTER MODAL                         */}
      {/* ===================================================================== */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {form.id ? 'Edit' : 'Add'}{' '}
                  {form.placement === 'ad_poster' ? 'Advertising Poster' : 'Hero Banner'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload an image and select the product customers open when they tap it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-5 space-y-4">
              {/* Placement Switcher */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 block">Placement</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, placement: 'ad_poster' }))}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                      form.placement === 'ad_poster'
                        ? 'bg-amber-50 border-[#e58400] text-[#c76f00]'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Advertising Poster (Portrait Rail)
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, placement: 'hero_banner' }))}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                      form.placement === 'hero_banner'
                        ? 'bg-amber-50 border-[#e58400] text-[#c76f00]'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Hero Banner (Top Slider)
                  </button>
                </div>
              </div>

              {/* Image Upload + Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    {form.placement === 'ad_poster' ? 'Poster Image (4:5 Portrait Recommended)' : 'Banner Image (16:9 Landscape Recommended)'}
                  </label>
                  <button
                    type="button"
                    disabled={isUploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-[#2e3338] hover:bg-[#1d2125] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {isUploadingImage ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{isUploadingImage ? 'Uploading...' : 'Upload File'}</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    className="hidden"
                    onChange={handleImageFileSelect}
                  />
                </div>

                {form.imageUrl ? (
                  <div
                    className={`relative w-full rounded-xl overflow-hidden bg-slate-900 border border-slate-200 ${
                      form.placement === 'ad_poster' ? 'max-w-[220px] aspect-[4/5] mx-auto' : 'aspect-[16/9]'
                    }`}
                  >
                    <img
                      src={form.imageUrl}
                      alt="Preview"
                      className={`w-full h-full ${
                        form.fit === 'ambient-contain' ? 'object-contain' : 'object-cover'
                      } object-center`}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-8 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#e58400] bg-slate-50 hover:bg-amber-50/40 flex flex-col items-center justify-center gap-1.5 text-slate-500 cursor-pointer transition-colors"
                  >
                    <Upload className="w-6 h-6 text-[#e58400]" />
                    <span className="text-xs font-bold text-slate-700">
                      Click to upload JPG, PNG, or WEBP (up to 8 MB)
                    </span>
                  </button>
                )}

                <div className="relative">
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={form.imageUrl}
                    onChange={(e) => setForm((prev) => ({ ...prev, imageUrl: e.target.value }))}
                    placeholder="Or paste image URL (https://... or /assets/...)"
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#e58400]/30 focus:border-[#e58400]"
                    required
                  />
                </div>
              </div>

              {/* Title */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-800 block">
                  Title / Campaign Label
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder={
                    form.placement === 'ad_poster'
                      ? 'e.g. UGREEN 100W Power Bank Special'
                      : 'e.g. Winter Collection Arrivals'
                  }
                  className="w-full px-3 py-2.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#e58400]/30 focus:border-[#e58400]"
                  required
                />
              </div>

              {/* Direct Product Link */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#e58400]" />
                  <span>Linked Product (opens directly on click)</span>
                </label>
                <select
                  value={form.productId}
                  onChange={(e) => {
                    const selectedId = e.target.value;
                    const matched = products.find((p) => p.id === selectedId);
                    setForm((prev) => ({
                      ...prev,
                      productId: selectedId,
                      category: matched?.category || prev.category,
                    }));
                  }}
                  className="w-full px-3 py-2.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#e58400]/30 focus:border-[#e58400]"
                >
                  <option value="">— No specific product linked yet —</option>
                  {products.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.name} ({prod.category}) — {formatPrice(prod.price)}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">
                  When a product is selected, tapping this {form.placement === 'ad_poster' ? 'poster' : 'banner'} navigates directly to that product page.
                </p>
              </div>

              {/* Fallback Category & Order */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">
                    Fallback Category (Optional)
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                    className="w-full px-3 py-2.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#e58400]/30 focus:border-[#e58400]"
                  >
                    <option value="">All Products</option>
                    {selectableCategories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Display Order</label>
                  <input
                    type="number"
                    min={1}
                    value={form.displayOrder}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        displayOrder: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="w-full px-3 py-2.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#e58400]/30 focus:border-[#e58400]"
                  />
                </div>
              </div>

              {/* Fit Mode (for Hero Banners) & Active Toggle */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                {form.placement === 'hero_banner' ? (
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-700">Banner Fit:</label>
                    <select
                      value={form.fit}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          fit: e.target.value === 'ambient-contain' ? 'ambient-contain' : 'cover',
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                    >
                      <option value="cover">Full Cover (Standard 16:9 / 2:1)</option>
                      <option value="ambient-contain">Wide Fit (No Crop for 3:1 Banners)</option>
                    </select>
                  </div>
                ) : (
                  <div />
                )}

                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                    className="w-4 h-4 rounded accent-[#e58400]"
                  />
                  <span>Show on Homepage</span>
                </label>
              </div>

              {/* Footer Buttons */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isUploadingImage}
                  className="px-5 py-2.5 rounded-xl bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  {isSaving
                    ? 'Saving...'
                    : form.id
                      ? 'Save Changes'
                      : `Publish ${form.placement === 'ad_poster' ? 'Poster' : 'Banner'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
