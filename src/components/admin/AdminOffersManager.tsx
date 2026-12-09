import React, { useEffect, useState } from 'react';
import { Tag, Plus, Edit, Trash2, Check, X, Loader2, AlertCircle } from 'lucide-react';
import {
  deleteAdminPromotionalOffer,
  fetchAdminPromotionalOffers,
  PromotionalOfferItem,
  saveAdminPromotionalOffer,
} from '../../services/aiService';

interface AdminOffersManagerProps {
  categories: Array<{ id?: string; name: string }>;
}

const EMPTY_FORM = {
  title: '',
  subtitle: '',
  category: '',
  ctaLabel: 'Explore Offer',
  displayOrder: 0,
  isActive: true,
};

export const AdminOffersManager: React.FC<AdminOffersManagerProps> = ({ categories }) => {
  const [offers, setOffers] = useState<PromotionalOfferItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadOffers = async () => {
    setIsLoading(true);
    setError(null);
    const res = await fetchAdminPromotionalOffers();
    if (res.error) setError(res.error);
    setOffers(res.offers || []);
    setIsLoading(false);
  };

  useEffect(() => {
    loadOffers();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (offer: PromotionalOfferItem) => {
    setEditingId(offer.id);
    setForm({
      title: offer.title,
      subtitle: offer.subtitle || '',
      category: offer.category || '',
      ctaLabel: offer.ctaLabel || 'Explore Offer',
      displayOrder: offer.displayOrder || 0,
      isActive: offer.isActive !== false,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setIsSaving(true);
    setError(null);

    const res = await saveAdminPromotionalOffer(
      {
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        category: form.category.trim() || null,
        ctaLabel: form.ctaLabel.trim() || 'Explore Offer',
        displayOrder: Number(form.displayOrder) || 0,
        isActive: form.isActive,
      },
      editingId
    );

    setIsSaving(false);
    if (!res.success) {
      setError(res.error || 'Failed to save campaign.');
      return;
    }

    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    await loadOffers();
  };

  const handleToggleActive = async (offer: PromotionalOfferItem) => {
    const res = await saveAdminPromotionalOffer(
      { title: offer.title, isActive: !offer.isActive },
      offer.id
    );
    if (res.success) {
      await loadOffers();
    } else if (res.error) {
      setError(res.error);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await deleteAdminPromotionalOffer(id);
    if (res.success) {
      setOffers((prev) => prev.filter((o) => o.id !== id));
    } else if (res.error) {
      setError(res.error);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Tag className="w-5 h-5 text-[#e58400]" />
            <span>Personalized Promotional Offers</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Highlight verified catalog deals &amp; category campaigns on the homepage without changing product prices
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 rounded-xl bg-[#e58400] hover:bg-[#c76f00] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Offer Campaign</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-amber-200 p-4 sm:p-5 space-y-3.5 text-xs shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              {editingId ? 'Edit Offer Campaign' : 'Create Offer Campaign'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Campaign Headline *</label>
              <input
                type="text"
                required
                placeholder="e.g. Verified Audio Markdowns in Electronics"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#e58400] focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Subtitle / Description</label>
              <input
                type="text"
                placeholder="e.g. Browse in-stock headphones and speakers with verified catalog savings."
                value={form.subtitle}
                onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#e58400] focus:bg-white"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Target Category (Optional)</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#e58400]"
              >
                <option value="">All Deals / General Storefront</option>
                {categories
                  .filter((c) => c.name && c.name.toLowerCase() !== 'all')
                  .map((c) => (
                    <option key={c.id || c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">CTA Button Label</label>
              <input
                type="text"
                value={form.ctaLabel}
                onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#e58400] focus:bg-white"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Display Order</label>
              <input
                type="number"
                value={form.displayOrder}
                onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#e58400] focus:bg-white font-mono"
              />
            </div>

            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="accent-[#e58400] w-4 h-4 cursor-pointer"
                />
                <span>Active on Homepage</span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{editingId ? 'Save Changes' : 'Create Campaign'}</span>
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">
          <Loader2 className="w-4 h-4 animate-spin text-[#e58400]" />
          <span>Loading promotional campaigns...</span>
        </div>
      ) : offers.length === 0 ? (
        <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 space-y-2">
          <Tag className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-900">No promotional campaigns yet</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Create an approved campaign to spotlight specific categories or deals. The storefront automatically pairs your campaigns with products that have real catalog markdowns.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {offers.map((offer) => (
            <div
              key={offer.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                      offer.isActive
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border border-slate-200'
                    }`}
                  >
                    {offer.isActive ? 'Active' : 'Paused'}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {offer.category || 'All Deals'} · Order #{offer.displayOrder}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-2">{offer.title}</h3>
                {offer.subtitle && (
                  <p className="text-xs text-slate-600 mt-1">{offer.subtitle}</p>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => handleToggleActive(offer)}
                  className="font-bold text-slate-700 hover:text-[#e58400] cursor-pointer"
                >
                  {offer.isActive ? 'Pause' : 'Activate'}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(offer)}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-[#e58400] cursor-pointer"
                    title="Edit campaign"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(offer.id)}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 cursor-pointer"
                    title="Delete campaign"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
