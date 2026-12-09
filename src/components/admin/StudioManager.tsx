import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Edit,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DigitalProduct,
  StudioAiBuilder,
  StudioService,
  StudioServiceCategory,
  StudioTemplate,
  StudioTemplateCategory,
  StudioTemplateTier,
} from '../../types';
import { STUDIO_TEMPLATE_CATEGORIES } from '../../data/studioDefaults';
import {
  createAdminStudioBuilder,
  createAdminStudioService,
  createAdminStudioTemplate,
  deleteAdminStudioBuilder,
  deleteAdminStudioService,
  deleteAdminStudioTemplate,
  fetchAdminStudioCatalog,
  updateAdminStudioBuilder,
  updateAdminStudioService,
  updateAdminStudioTemplate,
  uploadAdminStudioPreviewImage,
} from '../../services/studioService';
import { fetchAdminDigitalCatalog } from '../../services/digitalService';
import { formatPrice } from '../../utils/format';
import { useToast } from '../../context/ToastContext';

type StudioAdminTab = 'services' | 'templates' | 'builders';

const EMPTY_SERVICE_FORM = {
  title: '',
  category: 'website' as StudioServiceCategory,
  shortDescription: '',
  deliverablesText: '',
  whatsappMessage: '',
  isFeatured: false,
  isActive: true,
  displayOrder: '1',
};

const EMPTY_TEMPLATE_FORM = {
  title: '',
  category: 'Business Website' as StudioTemplateCategory,
  shortDescription: '',
  previewImage: '',
  previewUrl: '',
  previewHtml: '',
  pricingTier: 'free' as StudioTemplateTier,
  promptContent: '',
  downloadUrl: '',
  digitalProductId: '',
  isFeatured: false,
  isActive: true,
  displayOrder: '1',
};

const EMPTY_BUILDER_FORM = {
  name: '',
  tagline: '',
  description: '',
  launchUrl: '',
  usageNote:
    'Third-party platform. Check the provider for current account terms and usage limits.',
  displayOrder: '1',
  isActive: true,
};

export const StudioManager: React.FC = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<StudioAdminTab>('services');
  const [services, setServices] = useState<StudioService[]>([]);
  const [templates, setTemplates] = useState<StudioTemplate[]>([]);
  const [builders, setBuilders] = useState<StudioAiBuilder[]>([]);
  const [digitalProducts, setDigitalProducts] = useState<DigitalProduct[]>([]);
  const [storageSource, setStorageSource] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Service Form State
  const [isServiceFormOpen, setIsServiceFormOpen] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [serviceForm, setServiceForm] = useState(EMPTY_SERVICE_FORM);

  // Template Form State
  const [isTemplateFormOpen, setIsTemplateFormOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [templateForm, setTemplateForm] = useState(EMPTY_TEMPLATE_FORM);

  // Builder Form State
  const [isBuilderFormOpen, setIsBuilderFormOpen] = useState(false);
  const [editingBuilderId, setEditingBuilderId] = useState<string | null>(null);
  const [builderForm, setBuilderForm] = useState(EMPTY_BUILDER_FORM);

  // In-app delete confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'service'; item: StudioService }
    | { kind: 'template'; item: StudioTemplate }
    | { kind: 'builder'; item: StudioAiBuilder }
    | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [studioRes, digitalRes] = await Promise.all([
        fetchAdminStudioCatalog(),
        fetchAdminDigitalCatalog(),
      ]);
      setServices(studioRes.services);
      setTemplates(studioRes.templates);
      setBuilders(studioRes.builders);
      setStorageSource(studioRes.storageSource || 'local');
      setDigitalProducts(digitalRes.products || []);
      if (studioRes.error) {
        showToast(studioRes.error, 'error');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // ---------------- SERVICE HANDLERS ----------------
  const openNewService = () => {
    setEditingServiceId(null);
    setServiceForm({
      ...EMPTY_SERVICE_FORM,
      displayOrder: String(services.length + 1),
    });
    setIsServiceFormOpen(true);
  };

  const openEditService = (svc: StudioService) => {
    setEditingServiceId(svc.id);
    setServiceForm({
      title: svc.title,
      category: svc.category,
      shortDescription: svc.shortDescription,
      deliverablesText: (svc.deliverables || []).join('\n'),
      whatsappMessage: svc.whatsappMessage || '',
      isFeatured: svc.isFeatured,
      isActive: svc.isActive,
      displayOrder: String(svc.displayOrder || 0),
    });
    setIsServiceFormOpen(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceForm.title.trim()) {
      showToast('Service title is required.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        title: serviceForm.title.trim(),
        category: serviceForm.category,
        shortDescription: serviceForm.shortDescription.trim(),
        deliverables: serviceForm.deliverablesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        whatsappMessage: serviceForm.whatsappMessage.trim(),
        isFeatured: serviceForm.isFeatured,
        isActive: serviceForm.isActive,
        displayOrder: Number(serviceForm.displayOrder) || 0,
      };

      const res = editingServiceId
        ? await updateAdminStudioService(editingServiceId, payload)
        : await createAdminStudioService(payload);

      if (res.error) {
        showToast(res.error, 'error');
      } else {
        showToast(editingServiceId ? 'Studio service updated.' : 'Studio service added.', 'success');
        setIsServiceFormOpen(false);
        await loadData();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleServiceActive = async (svc: StudioService) => {
    const res = await updateAdminStudioService(svc.id, { isActive: !svc.isActive });
    if (res.error) {
      showToast(res.error, 'error');
    } else {
      setServices((prev) =>
        prev.map((item) => (item.id === svc.id ? { ...item, isActive: !svc.isActive } : item))
      );
      showToast(`Service ${!svc.isActive ? 'activated' : 'hidden'}.`, 'success');
    }
  };

  const handleToggleServiceFeatured = async (svc: StudioService) => {
    const res = await updateAdminStudioService(svc.id, { isFeatured: !svc.isFeatured });
    if (res.error) {
      showToast(res.error, 'error');
    } else {
      setServices((prev) =>
        prev.map((item) => (item.id === svc.id ? { ...item, isFeatured: !svc.isFeatured } : item))
      );
      showToast(`Service featured status updated.`, 'success');
    }
  };

  // ---------------- TEMPLATE HANDLERS ----------------
  const openNewTemplate = () => {
    setEditingTemplateId(null);
    setTemplateForm({
      ...EMPTY_TEMPLATE_FORM,
      displayOrder: String(templates.length + 1),
    });
    setIsTemplateFormOpen(true);
  };

  const openEditTemplate = (tpl: StudioTemplate) => {
    setEditingTemplateId(tpl.id);
    setTemplateForm({
      title: tpl.title,
      category: tpl.category,
      shortDescription: tpl.shortDescription,
      previewImage: tpl.previewImage || '',
      previewUrl: tpl.previewUrl || '',
      previewHtml: tpl.previewHtml || '',
      pricingTier: tpl.pricingTier,
      promptContent: tpl.promptContent || '',
      downloadUrl: tpl.downloadUrl || '',
      digitalProductId: tpl.digitalProductId || '',
      isFeatured: tpl.isFeatured,
      isActive: tpl.isActive,
      displayOrder: String(tpl.displayOrder || 0),
    });
    setIsTemplateFormOpen(true);
  };

  const handlePreviewImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingImage(true);
    try {
      const res = await uploadAdminStudioPreviewImage(file);
      if (res.url) {
        setTemplateForm((prev) => ({ ...prev, previewImage: res.url! }));
        showToast('Preview image uploaded.', 'success');
      } else {
        showToast(res.error || 'Failed to upload image.', 'error');
      }
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateForm.title.trim()) {
      showToast('Template title is required.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        title: templateForm.title.trim(),
        category: templateForm.category,
        shortDescription: templateForm.shortDescription.trim(),
        previewImage: templateForm.previewImage.trim(),
        previewUrl: templateForm.previewUrl.trim(),
        previewHtml: templateForm.previewHtml.trim(),
        pricingTier: templateForm.pricingTier,
        promptContent: templateForm.promptContent.trim(),
        downloadUrl: templateForm.downloadUrl.trim(),
        digitalProductId:
          templateForm.pricingTier === 'premium' ? templateForm.digitalProductId.trim() : '',
        isFeatured: templateForm.isFeatured,
        isActive: templateForm.isActive,
        displayOrder: Number(templateForm.displayOrder) || 0,
      };

      const res = editingTemplateId
        ? await updateAdminStudioTemplate(editingTemplateId, payload)
        : await createAdminStudioTemplate(payload);

      if (res.error) {
        showToast(res.error, 'error');
      } else {
        showToast(
          editingTemplateId ? 'Studio template updated.' : 'Studio template published.',
          'success'
        );
        setIsTemplateFormOpen(false);
        await loadData();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleTemplateActive = async (tpl: StudioTemplate) => {
    const res = await updateAdminStudioTemplate(tpl.id, { isActive: !tpl.isActive });
    if (res.error) {
      showToast(res.error, 'error');
    } else {
      setTemplates((prev) =>
        prev.map((item) => (item.id === tpl.id ? { ...item, isActive: !tpl.isActive } : item))
      );
      showToast(`Template ${!tpl.isActive ? 'published' : 'hidden'}.`, 'success');
    }
  };

  // ---------------- BUILDER HANDLERS ----------------
  const openNewBuilder = () => {
    setEditingBuilderId(null);
    setBuilderForm({
      ...EMPTY_BUILDER_FORM,
      displayOrder: String(builders.length + 1),
    });
    setIsBuilderFormOpen(true);
  };

  const openEditBuilder = (bld: StudioAiBuilder) => {
    setEditingBuilderId(bld.id);
    setBuilderForm({
      name: bld.name,
      tagline: bld.tagline || '',
      description: bld.description || '',
      launchUrl: bld.launchUrl,
      usageNote: bld.usageNote || '',
      displayOrder: String(bld.displayOrder || 0),
      isActive: bld.isActive,
    });
    setIsBuilderFormOpen(true);
  };

  const handleSaveBuilder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!builderForm.name.trim() || !builderForm.launchUrl.trim()) {
      showToast('Builder name and a valid https:// URL are required.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        name: builderForm.name.trim(),
        tagline: builderForm.tagline.trim(),
        description: builderForm.description.trim(),
        launchUrl: builderForm.launchUrl.trim(),
        usageNote: builderForm.usageNote.trim(),
        displayOrder: Number(builderForm.displayOrder) || 0,
        isActive: builderForm.isActive,
      };
      const res = editingBuilderId
        ? await updateAdminStudioBuilder(editingBuilderId, payload)
        : await createAdminStudioBuilder(payload);

      if (res.error) {
        showToast(res.error, 'error');
      } else {
        showToast(
          editingBuilderId ? 'External AI builder updated.' : 'External AI builder added.',
          'success'
        );
        setIsBuilderFormOpen(false);
        await loadData();
      }
    } finally {
      setIsSaving(false);
    }
  };

  // ---------------- DELETE CONFIRMATION ----------------
  const executeDelete = async () => {
    if (!confirmDelete) return;
    setIsDeleting(true);
    try {
      let res: { success: boolean; error?: string };
      if (confirmDelete.kind === 'service') {
        res = await deleteAdminStudioService(confirmDelete.item.id);
      } else if (confirmDelete.kind === 'template') {
        res = await deleteAdminStudioTemplate(confirmDelete.item.id);
      } else {
        res = await deleteAdminStudioBuilder(confirmDelete.item.id);
      }

      if (!res.success) {
        showToast(res.error || 'Delete failed.', 'error');
      } else {
        showToast('Item deleted from Shopcart Studio.', 'success');
        setConfirmDelete(null);
        await loadData();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action & Tabs Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#F28C28] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Shopcart Studio Management</span>
            {storageSource && (
              <span className="text-slate-400 font-mono normal-case">· {storageSource}</span>
            )}
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Manage Studio development services, Free/Premium templates &amp; prompts, and external
            AI builder links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
            {(
              [
                { id: 'services', label: `Services (${services.length})`, icon: Briefcase },
                { id: 'templates', label: `Templates (${templates.length})`, icon: Layers },
                { id: 'builders', label: `AI Builders (${builders.length})`, icon: ExternalLink },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[#222222] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
            title="Refresh Studio data"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#F28C28]' : ''}`} />
          </button>

          {activeTab === 'services' && (
            <button
              type="button"
              onClick={openNewService}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Service</span>
            </button>
          )}
          {activeTab === 'templates' && (
            <button
              type="button"
              onClick={openNewTemplate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Template / Prompt</span>
            </button>
          )}
          {activeTab === 'builders' && (
            <button
              type="button"
              onClick={openNewBuilder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add AI Builder</span>
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#F28C28]" />
          <span>Loading Shopcart Studio configuration...</span>
        </div>
      ) : (
        <>
          {/* TAB 1: SERVICES */}
          {activeTab === 'services' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {services.map((svc) => (
                <div
                  key={svc.id}
                  className={`bg-white rounded-2xl border p-4 space-y-3 ${
                    svc.isActive ? 'border-slate-200' : 'border-slate-200 opacity-65'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#F28C28]">
                        {svc.category === 'website' ? 'Website Development' : 'App Development'} · #
                        {svc.displayOrder}
                      </p>
                      <h3 className="text-sm font-extrabold text-slate-900 mt-0.5">{svc.title}</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleServiceFeatured(svc)}
                        title={svc.isFeatured ? 'Unmark featured' : 'Mark featured'}
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          svc.isFeatured
                            ? 'bg-amber-50 border-amber-300 text-[#F28C28]'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${svc.isFeatured ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleServiceActive(svc)}
                        title={svc.isActive ? 'Hide service' : 'Show service'}
                        className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {svc.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditService(svc)}
                        className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'service', item: svc })}
                        className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{svc.shortDescription}</p>
                </div>
              ))}
            </div>
          )}

          {/* TAB 2: TEMPLATES & PROMPTS */}
          {activeTab === 'templates' && (
            <div className="space-y-4">
              {templates.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
                  <Layers className="w-8 h-8 text-[#F28C28] mx-auto" />
                  <h3 className="text-sm font-bold text-slate-900">
                    No Studio Templates or Prompts Published Yet
                  </h3>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Add Free templates/prompts or Premium packages linked to your real Digital
                    Products. Nothing fabricated is ever shown to customers.
                  </p>
                  <button
                    type="button"
                    onClick={openNewTemplate}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add First Template</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className={`bg-white rounded-2xl border overflow-hidden flex flex-col justify-between ${
                        tpl.isActive ? 'border-slate-200' : 'border-slate-200 opacity-65'
                      }`}
                    >
                      <div>
                        {tpl.previewImage && (
                          <img
                            src={tpl.previewImage}
                            alt={tpl.title}
                            className="w-full h-36 object-cover border-b border-slate-200 bg-slate-100"
                          />
                        )}
                        <div className="p-4 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider">
                            <span className="text-slate-500 truncate">{tpl.category}</span>
                            <span className={tpl.pricingTier === 'premium' ? 'text-[#F28C28]' : 'text-slate-800'}>
                              {tpl.pricingTier === 'premium'
                                ? tpl.linkedDigitalProduct
                                  ? `Premium · ${formatPrice(tpl.linkedDigitalProduct.price)}`
                                  : 'Premium'
                                : 'Free'}
                            </span>
                          </div>
                          <h3 className="text-sm font-extrabold text-slate-900">{tpl.title}</h3>
                          <p className="text-xs text-slate-600 line-clamp-2">{tpl.shortDescription}</p>
                        </div>
                      </div>
                      <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">
                          {tpl.isActive ? 'Published' : 'Hidden'}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggleTemplateActive(tpl)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 cursor-pointer"
                          >
                            {tpl.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditTemplate(tpl)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete({ kind: 'template', item: tpl })}
                            className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 cursor-pointer"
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
          )}

          {/* TAB 3: EXTERNAL AI BUILDERS */}
          {activeTab === 'builders' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {builders.map((bld) => (
                <div
                  key={bld.id}
                  className={`bg-white rounded-2xl border p-4 flex flex-col justify-between space-y-3 ${
                    bld.isActive ? 'border-slate-200' : 'border-slate-200 opacity-65'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">{bld.name}</h3>
                        <p className="text-xs text-slate-500">{bld.tagline}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditBuilder(bld)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete({ kind: 'builder', item: bld })}
                          className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600">{bld.description}</p>
                    <p className="text-[11px] text-slate-500">{bld.usageNote}</p>
                  </div>
                  <a
                    href={bld.launchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#F28C28] hover:underline truncate"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{bld.launchUrl}</span>
                  </a>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* SERVICE MODAL */}
      {isServiceFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveService}
            className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 border border-slate-200 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-black text-slate-900">
                {editingServiceId ? 'Edit Studio Service' : 'Add Studio Service'}
              </h3>
              <button
                type="button"
                onClick={() => setIsServiceFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Service Title *</label>
                <input
                  type="text"
                  required
                  value={serviceForm.title}
                  onChange={(e) => setServiceForm((p) => ({ ...p, title: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  placeholder="e.g. Business Websites"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Category *</label>
                <select
                  value={serviceForm.category}
                  onChange={(e) =>
                    setServiceForm((p) => ({
                      ...p,
                      category: e.target.value as StudioServiceCategory,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="website">Website Development</option>
                  <option value="app">App Development</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Short Description</label>
              <textarea
                rows={3}
                value={serviceForm.shortDescription}
                onChange={(e) => setServiceForm((p) => ({ ...p, shortDescription: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Deliverables (one per line)
              </label>
              <textarea
                rows={3}
                value={serviceForm.deliverablesText}
                onChange={(e) => setServiceForm((p) => ({ ...p, deliverablesText: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                placeholder="Responsive mobile-first design&#10;WhatsApp lead capture"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Prefilled WhatsApp Message
              </label>
              <input
                type="text"
                value={serviceForm.whatsappMessage}
                onChange={(e) => setServiceForm((p) => ({ ...p, whatsappMessage: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                placeholder="Hello Shopcart Studio, I want to build..."
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={serviceForm.isFeatured}
                  onChange={(e) => setServiceForm((p) => ({ ...p, isFeatured: e.target.checked }))}
                />
                <span>Featured</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={serviceForm.isActive}
                  onChange={(e) => setServiceForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                <span>Visible on Studio</span>
              </label>
              <div className="flex items-center gap-1.5 ml-auto">
                <span className="text-xs font-semibold text-slate-600">Order:</span>
                <input
                  type="number"
                  value={serviceForm.displayOrder}
                  onChange={(e) => setServiceForm((p) => ({ ...p, displayOrder: e.target.value }))}
                  className="w-16 px-2 py-1 rounded border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsServiceFormOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save Service'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TEMPLATE MODAL */}
      {isTemplateFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTemplate}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 border border-slate-200 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-black text-slate-900">
                {editingTemplateId ? 'Edit Studio Template / Prompt' : 'Add Studio Template / Prompt'}
              </h3>
              <button
                type="button"
                onClick={() => setIsTemplateFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={templateForm.title}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, title: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  placeholder="e.g. Modern Agency Landing Prompt"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Category *</label>
                <select
                  value={templateForm.category}
                  onChange={(e) =>
                    setTemplateForm((p) => ({
                      ...p,
                      category: e.target.value as StudioTemplateCategory,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {STUDIO_TEMPLATE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Access Tier *</label>
                <select
                  value={templateForm.pricingTier}
                  onChange={(e) =>
                    setTemplateForm((p) => ({
                      ...p,
                      pricingTier: e.target.value as StudioTemplateTier,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="free">Free Resource (Copy / Download)</option>
                  <option value="premium">Premium (Digital Products Checkout)</option>
                </select>
              </div>

              {templateForm.pricingTier === 'premium' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Link to Digital Product
                  </label>
                  <select
                    value={templateForm.digitalProductId}
                    onChange={(e) =>
                      setTemplateForm((p) => ({ ...p, digitalProductId: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="">WhatsApp Purchase (No Linked Digital Product)</option>
                    {digitalProducts.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.title} ({formatPrice(dp.price)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Short Description</label>
              <textarea
                rows={2}
                value={templateForm.shortDescription}
                onChange={(e) => setTemplateForm((p) => ({ ...p, shortDescription: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            {/* Preview Image Upload + URL */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Preview Image</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={templateForm.previewImage}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, previewImage: e.target.value }))}
                  placeholder="https://... or upload image"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingImage ? 'Uploading...' : 'Upload'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePreviewImageUpload}
                    disabled={isUploadingImage}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Live Preview URL (optional)
                </label>
                <input
                  type="url"
                  value={templateForm.previewUrl}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, previewUrl: e.target.value }))}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Free Download URL (optional)
                </label>
                <input
                  type="url"
                  value={templateForm.downloadUrl}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, downloadUrl: e.target.value }))}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Prompt Content (used for Copy Prompt &amp; Create Similar Website)
              </label>
              <textarea
                rows={4}
                value={templateForm.promptContent}
                onChange={(e) => setTemplateForm((p) => ({ ...p, promptContent: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                placeholder="Paste the structured build prompt here..."
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Interactive Preview HTML (optional — rendered inside isolated sandbox modal)
              </label>
              <textarea
                rows={4}
                value={templateForm.previewHtml}
                onChange={(e) => setTemplateForm((p) => ({ ...p, previewHtml: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                placeholder="Optional responsive HTML/CSS snippet for the live template preview modal..."
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={templateForm.isFeatured}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, isFeatured: e.target.checked }))}
                />
                <span>Featured</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={templateForm.isActive}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                <span>Published on Studio</span>
              </label>
              <div className="flex items-center gap-1.5 ml-auto">
                <span className="text-xs font-semibold text-slate-600">Order:</span>
                <input
                  type="number"
                  value={templateForm.displayOrder}
                  onChange={(e) => setTemplateForm((p) => ({ ...p, displayOrder: e.target.value }))}
                  className="w-16 px-2 py-1 rounded border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsTemplateFormOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save Template'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EXTERNAL AI BUILDER MODAL */}
      {isBuilderFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBuilder}
            className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 border border-slate-200 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-black text-slate-900">
                {editingBuilderId ? 'Edit External AI Builder' : 'Add External AI Builder'}
              </h3>
              <button
                type="button"
                onClick={() => setIsBuilderFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={builderForm.name}
                  onChange={(e) => setBuilderForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  placeholder="e.g. Google AI Studio"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Launch URL *</label>
                <input
                  type="url"
                  required
                  value={builderForm.launchUrl}
                  onChange={(e) => setBuilderForm((p) => ({ ...p, launchUrl: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  placeholder="https://..."
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tagline</label>
              <input
                type="text"
                value={builderForm.tagline}
                onChange={(e) => setBuilderForm((p) => ({ ...p, tagline: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
              <textarea
                rows={2}
                value={builderForm.description}
                onChange={(e) => setBuilderForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Honest Usage / Terms Note
              </label>
              <input
                type="text"
                value={builderForm.usageNote}
                onChange={(e) => setBuilderForm((p) => ({ ...p, usageNote: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={builderForm.isActive}
                  onChange={(e) => setBuilderForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                <span>Active</span>
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-600">Order:</span>
                <input
                  type="number"
                  value={builderForm.displayOrder}
                  onChange={(e) => setBuilderForm((p) => ({ ...p, displayOrder: e.target.value }))}
                  className="w-16 px-2 py-1 rounded border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsBuilderFormOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F28C28] hover:bg-[#D97716] text-white text-xs font-bold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save Builder'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* IN-APP DELETE CONFIRMATION MODAL */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
            <h3 className="text-base font-black text-slate-900">Confirm Deletion</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Remove{' '}
              <strong>
                {'title' in confirmDelete.item ? confirmDelete.item.title : confirmDelete.item.name}
              </strong>{' '}
              from Shopcart Studio? This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={executeDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
