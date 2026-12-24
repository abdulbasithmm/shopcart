import {
  DEFAULT_STUDIO_AI_BUILDERS,
  DEFAULT_STUDIO_SERVICES,
  DEFAULT_STUDIO_TEMPLATES,
} from '../data/studioDefaults';
import { getAuthHeaders, isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  GeneratedProjectBundle,
  StudioAiBuilder,
  StudioBuilderProjectType,
  StudioService,
  StudioServiceCategory,
  StudioTemplate,
  StudioTemplateCategory,
  StudioTemplateTier,
} from '../types';

export interface StudioCatalogResponse {
  services: StudioService[];
  templates: StudioTemplate[];
  builders: StudioAiBuilder[];
  storageSource?: 'supabase' | 'local' | 'fallback';
  error?: string;
}

export interface StudioPromptChatResponse {
  success: boolean;
  stage: 'clarifying' | 'prompt_ready';
  reply: string;
  suggestedQuestions: string[];
  generatedPrompt: string | null;
  provider?: string;
  model?: string | null;
  error?: string;
}

export interface SaveStudioServicePayload {
  title: string;
  category: StudioServiceCategory;
  shortDescription: string;
  deliverables: string[];
  whatsappMessage: string;
  isFeatured: boolean;
  isActive: boolean;
  displayOrder: number;
}

export interface StudioBuilderChatResponse {
  success: boolean;
  stage: 'clarifying' | 'generated';
  reply: string;
  suggestedQuestions: string[];
  project: GeneratedProjectBundle | null;
  provider?: string;
  model?: string | null;
  error?: string;
}

export interface SaveStudioTemplatePayload {
  title: string;
  category: StudioTemplateCategory;
  shortDescription: string;
  previewImage: string;
  previewUrl?: string;
  previewHtml?: string;
  pricingTier: StudioTemplateTier;
  promptContent: string;
  downloadUrl?: string;
  digitalProductId?: string;
  isFeatured: boolean;
  isActive: boolean;
  displayOrder: number;
}

export interface SaveStudioBuilderPayload {
  name: string;
  tagline: string;
  description: string;
  launchUrl: string;
  usageNote: string;
  displayOrder: number;
  isActive: boolean;
}

export async function fetchStudioCatalog(): Promise<StudioCatalogResponse> {
  try {
    const res = await fetch('/api/studio', {
      headers: { Accept: 'application/json' },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Failed to load Studio catalog');
    }
    return {
      services: Array.isArray(data.services) ? data.services : DEFAULT_STUDIO_SERVICES,
      templates: Array.isArray(data.templates) ? data.templates : DEFAULT_STUDIO_TEMPLATES,
      builders: Array.isArray(data.builders) ? data.builders : DEFAULT_STUDIO_AI_BUILDERS,
      storageSource: data.storageSource || 'local',
    };
  } catch (err: any) {
    return {
      services: DEFAULT_STUDIO_SERVICES,
      templates: DEFAULT_STUDIO_TEMPLATES,
      builders: DEFAULT_STUDIO_AI_BUILDERS,
      storageSource: 'fallback',
      error: err?.message,
    };
  }
}

async function safeReadJson(res: Response): Promise<any> {
  const raw = await res.text();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function sendStudioPromptChat(params: {
  projectMode: 'website' | 'app';
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  generateNow?: boolean;
}): Promise<StudioPromptChatResponse> {
  try {
    const res = await fetch('/api/studio/prompt-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        projectMode: params.projectMode,
        messages: params.messages,
        generateNow: Boolean(params.generateNow),
      }),
    });
    const data = await safeReadJson(res);
    if (!res.ok || !data?.success) {
      const fallbackError =
        res.status === 504 || res.status === 502
          ? 'The server took too long to respond. Please try a shorter prompt or retry.'
          : data?.error || 'Could not reach the Studio Prompt Architect right now. Please try again.';
      return {
        success: false,
        stage: 'clarifying',
        reply: fallbackError,
        suggestedQuestions: [],
        generatedPrompt: null,
        error: fallbackError,
      };
    }
    return {
      success: true,
      stage: data.stage === 'prompt_ready' ? 'prompt_ready' : 'clarifying',
      reply: String(data.reply || ''),
      suggestedQuestions: Array.isArray(data.suggestedQuestions) ? data.suggestedQuestions : [],
      generatedPrompt: typeof data.generatedPrompt === 'string' ? data.generatedPrompt : null,
      provider: data.provider,
      model: data.model ?? null,
    };
  } catch (err: any) {
    return {
      success: false,
      stage: 'clarifying',
      reply: 'Network error while generating your prompt. Please try again.',
      suggestedQuestions: [],
      generatedPrompt: null,
      error: err?.message || 'Network error',
    };
  }
}

export async function sendStudioBuilderChat(params: {
  projectType: StudioBuilderProjectType;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  currentProject?: GeneratedProjectBundle | null;
  forceGenerate?: boolean;
  signal?: AbortSignal;
}): Promise<StudioBuilderChatResponse> {
  try {
    const res = await fetch('/api/studio/builder-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        projectType: params.projectType,
        messages: params.messages,
        currentProject: params.currentProject || null,
        forceGenerate: Boolean(params.forceGenerate),
      }),
    });
    const data = await safeReadJson(res);
    if (!res.ok || !data?.success) {
      const fallbackError =
        res.status === 504
          ? 'Generation timed out on the server. Please try again or shorten your request.'
          : data?.error ||
            'Could not generate code right now. Please try again in a moment.';
      return {
        success: false,
        stage: 'clarifying',
        reply: fallbackError,
        suggestedQuestions: [],
        project: null,
        error: fallbackError,
      };
    }
    return {
      success: true,
      stage: data.stage === 'generated' ? 'generated' : 'clarifying',
      reply: String(data.reply || ''),
      suggestedQuestions: Array.isArray(data.suggestedQuestions) ? data.suggestedQuestions : [],
      project: data.project || null,
      provider: data.provider,
      model: data.model ?? null,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return {
        success: false,
        stage: 'clarifying',
        reply: 'Generation cancelled. You can adjust your prompt and run it again anytime.',
        suggestedQuestions: [],
        project: null,
        error: 'Cancelled',
      };
    }
    return {
      success: false,
      stage: 'clarifying',
      reply: 'Network error while reaching Shopcart AI Builder. Please try again.',
      suggestedQuestions: [],
      project: null,
      error: err?.message || 'Network error',
    };
  }
}

export async function fetchAdminStudioCatalog(): Promise<StudioCatalogResponse> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/studio', { headers });
    const data = await res.json();
    if (!res.ok) {
      return {
        services: [],
        templates: [],
        builders: [],
        error: data?.error || 'Failed to load Shopcart Studio admin data.',
      };
    }
    return {
      services: Array.isArray(data.services) ? data.services : [],
      templates: Array.isArray(data.templates) ? data.templates : [],
      builders: Array.isArray(data.builders) ? data.builders : [],
      storageSource: data.storageSource || 'local',
    };
  } catch (err: any) {
    return {
      services: [],
      templates: [],
      builders: [],
      error: err?.message || 'Failed to load Shopcart Studio admin data.',
    };
  }
}

export async function createAdminStudioService(
  payload: SaveStudioServicePayload
): Promise<{ service?: StudioService; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/studio/services', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data?.error || 'Failed to create Studio service.' };
    return { service: data.service };
  } catch (err: any) {
    return { error: err?.message || 'Failed to create Studio service.' };
  }
}

export async function updateAdminStudioService(
  id: string,
  payload: Partial<SaveStudioServicePayload>
): Promise<{ service?: StudioService; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/studio/services/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data?.error || 'Failed to update Studio service.' };
    return { service: data.service };
  } catch (err: any) {
    return { error: err?.message || 'Failed to update Studio service.' };
  }
}

export async function deleteAdminStudioService(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/studio/services/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json();
    if (!res.ok) return { success: false, error: data?.error || 'Failed to delete Studio service.' };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete Studio service.' };
  }
}

export async function createAdminStudioTemplate(
  payload: SaveStudioTemplatePayload
): Promise<{ template?: StudioTemplate; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/studio/templates', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data?.error || 'Failed to create Studio template.' };
    return { template: data.template };
  } catch (err: any) {
    return { error: err?.message || 'Failed to create Studio template.' };
  }
}

export async function updateAdminStudioTemplate(
  id: string,
  payload: Partial<SaveStudioTemplatePayload>
): Promise<{ template?: StudioTemplate; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/studio/templates/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data?.error || 'Failed to update Studio template.' };
    return { template: data.template };
  } catch (err: any) {
    return { error: err?.message || 'Failed to update Studio template.' };
  }
}

export async function deleteAdminStudioTemplate(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/studio/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json();
    if (!res.ok) return { success: false, error: data?.error || 'Failed to delete Studio template.' };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete Studio template.' };
  }
}

export async function createAdminStudioBuilder(
  payload: SaveStudioBuilderPayload
): Promise<{ builder?: StudioAiBuilder; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/studio/builders', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data?.error || 'Failed to add external AI builder.' };
    return { builder: data.builder };
  } catch (err: any) {
    return { error: err?.message || 'Failed to add external AI builder.' };
  }
}

export async function updateAdminStudioBuilder(
  id: string,
  payload: Partial<SaveStudioBuilderPayload>
): Promise<{ builder?: StudioAiBuilder; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/studio/builders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data?.error || 'Failed to update external AI builder.' };
    return { builder: data.builder };
  } catch (err: any) {
    return { error: err?.message || 'Failed to update external AI builder.' };
  }
}

export async function deleteAdminStudioBuilder(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/studio/builders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = await res.json();
    if (!res.ok) return { success: false, error: data?.error || 'Failed to delete external AI builder.' };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete external AI builder.' };
  }
}

export async function uploadAdminStudioPreviewImage(
  file: File
): Promise<{ url?: string; error?: string }> {
  const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!validTypes.includes(file.type.toLowerCase())) {
    return { error: 'Please upload a JPG, PNG, or WEBP image.' };
  }
  if (file.size > 8 * 1024 * 1024) {
    return { error: 'Image must be smaller than 8MB.' };
  }

  if (isSupabaseConfigured()) {
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const filePath = `studio/templates/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('product-images')
        .upload(filePath, file, { cacheControl: '3600', upsert: false });

      if (!uploadErr) {
        const { data: pub } = supabase.storage.from('product-images').getPublicUrl(filePath);
        if (pub?.publicUrl) return { url: pub.publicUrl };
      }
    } catch {
      // Fallback to server upload endpoint
    }
  }

  try {
    const imageBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });

    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/studio/upload-image', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        imageBase64,
        mimeType: file.type,
        fileName: file.name,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.url) {
      return { error: data?.error || 'Failed to upload preview image.' };
    }
    return { url: data.url };
  } catch (err: any) {
    return { error: err?.message || 'Failed to upload preview image.' };
  }
}
