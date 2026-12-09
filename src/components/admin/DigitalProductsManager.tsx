import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  Layers,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DigitalCategory, DigitalProduct } from '../../types';
import {
  createAdminDigitalCategory,
  createAdminDigitalProduct,
  deleteAdminDigitalCategory,
  deleteAdminDigitalProduct,
  fetchAdminDigitalCatalog,
  SaveDigitalProductPayload,
  updateAdminDigitalCategory,
  updateAdminDigitalProduct,
  uploadAdminDigitalCoverImage,
} from '../../services/digitalService';
import { formatPrice } from '../../utils/format';
import { useToast } from '../../context/ToastContext';

type ManagerTab = 'products' | 'categories';

const EMPTY_PRODUCT_FORM = {
  title: '',
  categoryId: '',
  tagline: '',
  shortDescription: '',
  fullDescription: '',
  price: '499',
  originalPrice: '799',
  coverImage: '',
  previewImagesText: '',
  fileFormat: 'PDF + Source Files',
  fileSize: '25 MB',
  version: 'v1.0',
  compatibility: 'Desktop & Mobile',
  licenseType: 'Personal & Commercial License',
  deliveryNote: 'Instant access link delivered after purchase.',
  purchaseUrl: '',
  previewSummary: '',
  includedFilesText: '',
  previewHighlightsText: '',
  isFeatured: false,
  isActive: true,
  displayOrder: '0',
};

export const DigitalProductsManager: React.FC = () => {
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<ManagerTab>('products');
  const [categories, setCategories] = useState<DigitalCategory[]>([]);
  const [products, setProducts] = useState<DigitalProduct[]>([]);
  const [storageSource, setStorageSource] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);

  // Category editor state
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catOrder, setCatOrder] = useState('0');

  // Product modal/drawer state
  const [isProductFormOpen, setIsProductFormOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);

  // In-app delete confirmation modal state (avoids browser window.confirm)
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'product'; item: DigitalProduct }
    | { kind: 'category'; item: DigitalCategory }
    | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const res = await fetchAdminDigitalCatalog();
      setCategories(res.categories);
      setProducts(res.products);
      setStorageSource(res.storageSource || 'local');
      if (res.error) {
        showToast(res.error, 'error');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openNewProductForm = () => {
    setEditingProductId(null);
    setProductForm({
      ...EMPTY_PRODUCT_FORM,
      categoryId: categories[0]?.id || '',
      displayOrder: String(products.length + 1),
    });
    setIsProductFormOpen(true);
  };

  const openEditProductForm = (prod: DigitalProduct) => {
    setEditingProductId(prod.id);
    setProductForm({
      title: prod.title,
      categoryId: prod.categoryId,
      tagline: prod.tagline || '',
      shortDescription: prod.shortDescription || '',
      fullDescription: prod.fullDescription || '',
      price: String(prod.price),
      originalPrice: String(prod.originalPrice),
      coverImage: prod.coverImage,
      previewImagesText: (prod.previewImages || []).join('\n'),
      fileFormat: prod.fileFormat || '',
      fileSize: prod.fileSize || '',
      version: prod.version || '',
      compatibility: prod.compatibility || '',
      licenseType: prod.licenseType || '',
      deliveryNote: prod.deliveryNote || '',
      purchaseUrl: prod.purchaseUrl || '',
      previewSummary: prod.previewSummary || '',
      includedFilesText: (prod.includedFiles || []).join('\n'),
      previewHighlightsText: (prod.previewHighlights || []).join('\n'),
      isFeatured: prod.isFeatured,
      isActive: prod.isActive,
      displayOrder: String(prod.displayOrder || 0),
    });
    setIsProductFormOpen(true);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingCover(true);
    try {
      const res = await uploadAdminDigitalCoverImage(file);
      if (res.url) {
        setProductForm((prev) => ({
          ...prev,
          coverImage: res.url,
          previewImagesText: prev.previewImagesText.trim()
            ? prev.previewImagesText
            : res.url,
        }));
        showToast('Cover image uploaded successfully.', 'success');
      } else {
        showToast(res.error || 'Could not upload image.', 'error');
      }
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.title.trim()) {
      showToast('Product title is required.', 'error');
      return;
    }
    if (!productForm.categoryId) {
      showToast('Select a digital category first.', 'error');
      return;
    }
    if (!productForm.coverImage.trim()) {
      showToast('Upload or paste a cover image URL.', 'error');
      return;
    }

    const trimmedPurchaseUrl = productForm.purchaseUrl.trim();
    if (trimmedPurchaseUrl) {
      try {
        const parsed = new URL(trimmedPurchaseUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          showToast('Purchase URL must start with https:// or http://', 'error');
          return;
        }
      } catch {
        showToast('Please enter a valid Purchase URL (e.g. https://...)', 'error');
        return;
      }
    }

    const cat = categories.find((c) => c.id === productForm.categoryId);
    const payload: SaveDigitalProductPayload = {
      title: productForm.title.trim(),
      categoryId: productForm.categoryId,
      categoryName: cat?.name || 'Digital',
      tagline: productForm.tagline.trim(),
      shortDescription: productForm.shortDescription.trim(),
      fullDescription: productForm.fullDescription.trim() || productForm.shortDescription.trim(),
      price: Math.max(0, Number(productForm.price) || 0),
      originalPrice: Math.max(
        Number(productForm.price) || 0,
        Number(productForm.originalPrice) || 0
      ),
      coverImage: productForm.coverImage.trim(),
      previewImages: productForm.previewImagesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      fileFormat: productForm.fileFormat.trim() || 'Digital Pack',
      fileSize: productForm.fileSize.trim(),
      version: productForm.version.trim() || 'v1.0',
      compatibility: productForm.compatibility.trim(),
      licenseType: productForm.licenseType.trim(),
      deliveryNote: productForm.deliveryNote.trim(),
      purchaseUrl: trimmedPurchaseUrl,
      previewSummary: productForm.previewSummary.trim(),
      includedFiles: productForm.includedFilesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      previewHighlights: productForm.previewHighlightsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      isFeatured: productForm.isFeatured,
      isActive: productForm.isActive,
      displayOrder: Math.max(0, Number(productForm.displayOrder) || 0),
    };

    setIsSaving(true);
    try {
      const res = editingProductId
        ? await updateAdminDigitalProduct(editingProductId, payload)
        : await createAdminDigitalProduct(payload);

      if (res.success) {
        showToast(
          editingProductId ? 'Digital product updated.' : 'Digital product added.',
          'success'
        );
        setIsProductFormOpen(false);
        await loadData();
      } else {
        showToast(res.error || 'Could not save digital product.', 'error');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleProductActive = async (prod: DigitalProduct) => {
    const res = await updateAdminDigitalProduct(prod.id, { isActive: !prod.isActive });
    if (res.success) {
      setProducts((prev) =>
        prev.map((p) => (p.id === prod.id ? { ...p, isActive: !prod.isActive } : p))
      );
      showToast(prod.isActive ? 'Hidden from Digital Storefront.' : 'Published to Digital Storefront.', 'success');
    } else {
      showToast(res.error || 'Update failed.', 'error');
    }
  };

  const handleToggleProductFeatured = async (prod: DigitalProduct) => {
    const res = await updateAdminDigitalProduct(prod.id, { isFeatured: !prod.isFeatured });
    if (res.success) {
      setProducts((prev) =>
        prev.map((p) => (p.id === prod.id ? { ...p, isFeatured: !prod.isFeatured } : p))
      );
      showToast(prod.isFeatured ? 'Removed featured highlight.' : 'Marked as featured release.', 'success');
    } else {
      showToast(res.error || 'Update failed.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      if (confirmDelete.kind === 'product') {
        const prod = confirmDelete.item;
        const res = await deleteAdminDigitalProduct(prod.id);
        if (res.success) {
          setProducts((prev) => prev.filter((p) => p.id !== prod.id));
          showToast(`Deleted "${prod.title}".`, 'success');
          setConfirmDelete(null);
        } else {
          showToast(res.error || 'Delete failed.', 'error');
        }
      } else {
        const cat = confirmDelete.item;
        const res = await deleteAdminDigitalCategory(cat.id);
        if (res.success) {
          setCategories((prev) => prev.filter((c) => c.id !== cat.id));
          showToast(`Deleted category "${cat.name}".`, 'success');
          setConfirmDelete(null);
        } else {
          showToast(res.error || 'Could not delete category.', 'error');
        }
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) {
      showToast('Category name is required.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        name: catName.trim(),
        description: catDescription.trim(),
        displayOrder: Math.max(0, Number(catOrder) || 0),
        isActive: true,
      };
      const res = editingCatId
        ? await updateAdminDigitalCategory(editingCatId, payload)
        : await createAdminDigitalCategory(payload);
      if (res.success) {
        showToast(editingCatId ? 'Digital category updated.' : 'Digital category created.', 'success');
        setEditingCatId(null);
        setCatName('');
        setCatDescription('');
        setCatOrder('0');
        await loadData();
      } else {
        showToast(res.error || 'Could not save category.', 'error');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleCategoryActive = async (cat: DigitalCategory) => {
    const res = await updateAdminDigitalCategory(cat.id, { isActive: !cat.isActive });
    if (res.success) {
      setCategories((prev) =>
        prev.map((c) => (c.id === cat.id ? { ...c, isActive: !cat.isActive } : c))
      );
      showToast(cat.isActive ? 'Category hidden.' : 'Category activated.', 'success');
    } else {
      showToast(res.error || 'Could not update category.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#c77000]">
            <Layers className="w-4 h-4" />
            <span>Shopcart Digital Storefront Manager</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-1">
            Digital Products &amp; Dynamic Categories
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Managed separately from physical Shop products. Storage: {storageSource || 'loading'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('products');
              openNewProductForm();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#e58400] hover:bg-[#cf7700] text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Digital Product</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'products'
              ? 'bg-[#2e3338] text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Digital Products ({products.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('categories')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'categories'
              ? 'bg-[#2e3338] text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Digital Categories ({categories.length})
        </button>
      </div>

      {/* TAB 1: DIGITAL PRODUCTS LIST */}
      {activeTab === 'products' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {products.map((prod) => (
            <div
              key={prod.id}
              className={`bg-white rounded-2xl border overflow-hidden flex flex-col ${
                prod.isActive ? 'border-slate-200' : 'border-slate-200 opacity-65'
              }`}
            >
              <div className="relative aspect-[4/3] bg-slate-900 overflow-hidden">
                <img
                  src={prod.coverImage}
                  alt={prod.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c77000]">
                  {prod.categoryName} · {prod.fileFormat}
                  {prod.isFeatured ? ' · Featured' : ''}
                </p>
                <h3 className="text-base font-bold text-slate-900 mt-1 line-clamp-1">
                  {prod.title}
                </h3>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2 flex-1">
                  {prod.shortDescription}
                </p>
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 tabular-nums">
                  <span className="text-base font-bold text-slate-900">
                    {formatPrice(prod.price)}
                  </span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold ${
                        prod.purchaseUrl
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      <Link2 className="w-3 h-3" />
                      <span>{prod.purchaseUrl ? 'Link Set' : 'No Purchase URL'}</span>
                    </span>
                    <span className="text-slate-500">{prod.includedFiles.length} files</span>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditProductForm(prod)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleProductFeatured(prod)}
                    title={prod.isFeatured ? 'Remove featured' : 'Mark as featured'}
                    className={`p-2 rounded-lg border cursor-pointer ${
                      prod.isFeatured
                        ? 'bg-amber-50 border-amber-300 text-[#c77000]'
                        : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleProductActive(prod)}
                    title={prod.isActive ? 'Hide product' : 'Show product'}
                    className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    {prod.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete({ kind: 'product', item: prod })}
                    title="Delete digital product"
                    className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: DYNAMIC DIGITAL CATEGORIES */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveCategory}
            className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-[#e58400]" />
                <span>{editingCatId ? 'Edit Digital Category' : 'Add Digital Category'}</span>
              </h3>
              {editingCatId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCatId(null);
                    setCatName('');
                    setCatDescription('');
                    setCatOrder('0');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Category Name *
              </label>
              <input
                type="text"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g., Audio Packs, UI Kits, Presets"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={3}
                value={catDescription}
                onChange={(e) => setCatDescription(e.target.value)}
                placeholder="Short summary shown in admin & category info"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Display Order
              </label>
              <input
                type="number"
                min={0}
                value={catOrder}
                onChange={(e) => setCatOrder(e.target.value)}
                className="w-28 px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
              />
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2e3338] hover:bg-[#1f2328] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{editingCatId ? 'Update Category' : 'Create Category'}</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {categories.map((cat) => {
              const count = products.filter((p) => p.categoryId === cat.id).length;
              return (
                <div
                  key={cat.id}
                  className="p-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#e58400] shrink-0" />
                      <span className="font-bold text-sm text-slate-900">{cat.name}</span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        · {count} {count === 1 ? 'item' : 'items'}
                      </span>
                      {!cat.isActive && (
                        <span className="text-xs font-semibold text-slate-400">(Hidden)</span>
                      )}
                    </div>
                    {cat.description && (
                      <p className="text-xs text-slate-500 mt-1 line-clamp-1">{cat.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setCatName(cat.name);
                        setCatDescription(cat.description || '');
                        setCatOrder(String(cat.displayOrder || 0));
                      }}
                      className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      title="Edit category"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleCategoryActive(cat)}
                      className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      title={cat.isActive ? 'Hide category' : 'Show category'}
                    >
                      {cat.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ kind: 'category', item: cat })}
                      className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Delete category"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PRODUCT CREATE / EDIT MODAL */}
      {isProductFormOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 z-10 bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingProductId ? 'Edit Digital Product' : 'Add Digital Product'}
              </h3>
              <button
                type="button"
                onClick={() => setIsProductFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Product Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.title}
                    onChange={(e) => setProductForm({ ...productForm, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Digital Category *
                  </label>
                  <select
                    required
                    value={productForm.categoryId}
                    onChange={(e) => setProductForm({ ...productForm, categoryId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#e58400]"
                  >
                    <option value="">Select category</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    File Format *
                  </label>
                  <input
                    type="text"
                    value={productForm.fileFormat}
                    onChange={(e) => setProductForm({ ...productForm, fileFormat: e.target.value })}
                    placeholder="PDF + EPUB, Figma + Notion, 4K MP4..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Price (INR) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    required
                    value={productForm.price}
                    onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Original Price (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={productForm.originalPrice}
                    onChange={(e) =>
                      setProductForm({ ...productForm, originalPrice: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cover Image URL * (or Upload below)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      required
                      value={productForm.coverImage}
                      onChange={(e) =>
                        setProductForm({ ...productForm, coverImage: e.target.value })
                      }
                      placeholder="/assets/digital/... or https://..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                    />
                    <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploadingCover ? 'Uploading...' : 'Upload Image'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleCoverUpload}
                        className="hidden"
                        disabled={isUploadingCover}
                      />
                    </label>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Purchase / Download Destination URL (https://...)
                  </label>
                  <div className="relative">
                    <ExternalLink className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="url"
                      value={productForm.purchaseUrl}
                      onChange={(e) =>
                        setProductForm({ ...productForm, purchaseUrl: e.target.value })
                      }
                      placeholder="https://your-checkout-or-download-page.com/item"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Connected directly to the customer &ldquo;Purchase / Get Product&rdquo; button. Only valid http:// or https:// links are allowed. Leave blank to display &ldquo;Purchase link unavailable&rdquo;.
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tagline
                  </label>
                  <input
                    type="text"
                    value={productForm.tagline}
                    onChange={(e) => setProductForm({ ...productForm, tagline: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Short Description *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={productForm.shortDescription}
                    onChange={(e) =>
                      setProductForm({ ...productForm, shortDescription: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Description
                  </label>
                  <textarea
                    rows={3}
                    value={productForm.fullDescription}
                    onChange={(e) =>
                      setProductForm({ ...productForm, fullDescription: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    File Size
                  </label>
                  <input
                    type="text"
                    value={productForm.fileSize}
                    onChange={(e) => setProductForm({ ...productForm, fileSize: e.target.value })}
                    placeholder="42 MB"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Version
                  </label>
                  <input
                    type="text"
                    value={productForm.version}
                    onChange={(e) => setProductForm({ ...productForm, version: e.target.value })}
                    placeholder="v2.0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Compatibility
                  </label>
                  <input
                    type="text"
                    value={productForm.compatibility}
                    onChange={(e) =>
                      setProductForm({ ...productForm, compatibility: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    License Type
                  </label>
                  <input
                    type="text"
                    value={productForm.licenseType}
                    onChange={(e) =>
                      setProductForm({ ...productForm, licenseType: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Included Files (one file per line)
                  </label>
                  <textarea
                    rows={3}
                    value={productForm.includedFilesText}
                    onChange={(e) =>
                      setProductForm({ ...productForm, includedFilesText: e.target.value })
                    }
                    placeholder={'Guide_HiRes.pdf\nEditable_Templates.fig'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Preview Highlights (one bullet per line)
                  </label>
                  <textarea
                    rows={3}
                    value={productForm.previewHighlightsText}
                    onChange={(e) =>
                      setProductForm({ ...productForm, previewHighlightsText: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#e58400]"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-wrap items-center gap-6 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={productForm.isFeatured}
                      onChange={(e) =>
                        setProductForm({ ...productForm, isFeatured: e.target.checked })
                      }
                      className="rounded border-slate-300 text-[#e58400] focus:ring-[#e58400]"
                    />
                    <span>Featured on Digital Hero Spotlight</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={productForm.isActive}
                      onChange={(e) =>
                        setProductForm({ ...productForm, isActive: e.target.checked })
                      }
                      className="rounded border-slate-300 text-[#e58400] focus:ring-[#e58400]"
                    />
                    <span>Active &amp; Visible</span>
                  </label>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsProductFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#e58400] hover:bg-[#cf7700] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSaving ? 'Saving...' : 'Save Digital Product'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IN-APP DELETE CONFIRMATION MODAL */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete"
          onClick={() => !isDeleting && setConfirmDelete(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  {confirmDelete.kind === 'product'
                    ? 'Delete Digital Product?'
                    : 'Delete Digital Category?'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 break-words">
                  Are you sure you want to permanently remove{' '}
                  <strong className="text-slate-900">
                    {confirmDelete.kind === 'product'
                      ? confirmDelete.item.title
                      : confirmDelete.item.name}
                  </strong>
                  ? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
