import { DigitalProduct, Product } from '../types';
import { getAuthHeaders } from '../lib/supabase';
import { ParsedSearchIntent } from '../utils/smartSearch';

export type AiProviderId = 'gemini' | 'groq' | 'openai';
export type AiEngineType = AiProviderId | 'rule-based' | 'unavailable';

export interface ProviderStatusEntry {
  role: 'primary' | 'backup' | 'optional';
  configured: boolean;
  available: boolean;
  model: string | null;
  fallbackModel?: string | null;
  sttModel?: string | null;
  ttsModel?: string | null;
  unavailableReason?: string | null;
  lastDiagnostic?: {
    status: number | null;
    code: string | null;
    reason: string | null;
    requestId: string | null;
    model: string | null;
    checkedAt: string | null;
  } | null;
}

export interface AiStatusResponse {
  provider: AiProviderId;
  primaryProvider?: 'gemini';
  backupProvider?: 'groq';
  optionalProvider?: 'openai';
  api?: string;
  aiConfigured: boolean;
  aiAvailable?: boolean;
  unavailableReason?:
    | 'not_configured'
    | 'invalid_key'
    | 'model_unavailable'
    | 'invalid_request'
    | 'rate_limited'
    | 'quota_exhausted'
    | 'server_error'
    | 'timeout'
    | 'api_error'
    | null;
  unavailableMessage?: string | null;
  lastDiagnostic?: {
    status: number | null;
    code: string | null;
    reason: string | null;
    requestId: string | null;
    model: string | null;
    checkedAt: string | null;
  } | null;
  visionAvailable: boolean;
  voiceSttAvailable: boolean;
  voiceTtsAvailable: boolean;
  model: string | null;
  fallbackModel?: string | null;
  sttModel?: string | null;
  ttsModel?: string | null;
  fallbackMode: string;
  quotaNote?: string;
  providers?: {
    gemini: ProviderStatusEntry;
    groq: ProviderStatusEntry;
    openai: ProviderStatusEntry;
  };
}

export interface SmartSearchApiResponse {
  success: boolean;
  engine: 'rule-based';
  query: string;
  intent: ParsedSearchIntent;
  physicalProducts: Product[];
  digitalProducts: DigitalProduct[];
  suggestedQueries: string[];
}

export interface AssistantComparisonRow {
  id: string;
  name: string;
  brand: string;
  category: string;
  price: number;
  originalPrice: number;
  inStock: boolean;
  rating: number;
  keyFeatures: string[];
}

export interface AssistantHistoryProductRef {
  id: string;
  type: 'physical' | 'digital';
  name: string;
  position: number;
}

export interface AssistantResponse {
  success: boolean;
  mode: 'auto' | 'general' | 'shopping' | 'support';
  intent?: 'general' | 'shopping' | 'support';
  engine: AiEngineType;
  provider?: AiProviderId | null;
  model?: string | null;
  fallbackUsed?: boolean;
  requestId?: string | null;
  productNotFound?: boolean;
  aiDiagnostic?: {
    provider?: AiProviderId | null;
    reason: string;
    status: number | null;
    code: string | null;
    requestId: string | null;
    attempts?: Array<{
      provider: AiProviderId;
      model: string | null;
      status: number | null;
      code: string | null;
      reason: string;
      requestId: string | null;
    }>;
  };
  aiUnavailableNotice?: string;
  reply: string;
  products: Product[];
  digitalProducts: DigitalProduct[];
  comparisonRows?: AssistantComparisonRow[];
  supportLinks?: Array<{ label: string; page: string }>;
  error?: string;
}

export interface VoiceTranscribeResponse {
  success: boolean;
  available: boolean;
  provider?: AiProviderId;
  model?: string;
  fallbackUsed?: boolean;
  text?: string;
  message?: string;
  error?: string;
}

export interface VoiceSpeakResponse {
  success: boolean;
  available: boolean;
  provider?: AiProviderId;
  model?: string;
  fallbackUsed?: boolean;
  contentType?: string;
  audioBase64?: string;
  message?: string;
  error?: string;
}

export interface ImageSearchResponse {
  success: boolean;
  available: boolean;
  engine?: AiProviderId | 'unavailable';
  provider?: AiProviderId;
  model?: string;
  message?: string;
  detected?: {
    item: string;
    category: string;
    keywords: string[];
  };
  physicalProducts: Product[];
  digitalProducts: DigitalProduct[];
  error?: string;
}

export interface GeneratedProductDescriptionDraft {
  suggestedTitle: string;
  shortDescription: string;
  fullDescription: string;
  highlights: string[];
  specifications: Record<string, string>;
  seoTitle: string;
  seoMetaDescription: string;
}

export interface PromotionalOfferItem {
  id: string;
  title: string;
  subtitle: string;
  category: string | null;
  productIds: string[];
  ctaLabel: string;
  displayOrder: number;
  isActive: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
}

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  try {
    const res = await fetch('/api/ai/status', { cache: 'no-store' });
    if (res.ok) return await res.json();
  } catch {
    // ignore
  }
  return {
    provider: 'gemini',
    primaryProvider: 'gemini',
    backupProvider: 'groq',
    optionalProvider: 'openai',
    aiConfigured: false,
    visionAvailable: false,
    voiceSttAvailable: false,
    voiceTtsAvailable: false,
    model: null,
    fallbackMode: 'rule-based',
  };
}

export async function runServerSmartSearch(params: {
  query: string;
  category?: string;
  limitPhysical?: number;
  limitDigital?: number;
  signal?: AbortSignal;
}): Promise<SmartSearchApiResponse | null> {
  try {
    const qp = new URLSearchParams();
    if (params.query) qp.set('q', params.query);
    if (params.category && params.category !== 'all') qp.set('category', params.category);
    if (params.limitPhysical) qp.set('limitPhysical', String(params.limitPhysical));
    if (params.limitDigital) qp.set('limitDigital', String(params.limitDigital));

    const res = await fetch(`/api/search/smart?${qp.toString()}`, {
      signal: params.signal,
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
  }
  return null;
}

export async function sendAssistantMessage(payload: {
  mode?: 'auto' | 'shopping' | 'support';
  message: string;
  history?: Array<{
    role: 'user' | 'assistant';
    text: string;
    hadProducts?: boolean;
    shownProducts?: AssistantHistoryProductRef[];
  }>;
}): Promise<AssistantResponse> {
  try {
    // Capture fresh live timestamp and user's IANA timezone dynamically on every request
    const clientTimestamp = new Date().toISOString();
    let timeZone = '';
    try {
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      timeZone = '';
    }

    const res = await fetch('/api/ai/assistant', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: payload.mode || 'auto',
        message: payload.message,
        history: payload.history || [],
        clientTimestamp,
        timeZone,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        mode: payload.mode || 'auto',
        engine: 'unavailable',
        model: null,
        reply: json.error || `Request failed (HTTP ${res.status}).`,
        products: [],
        digitalProducts: [],
        error: json.error,
      };
    }
    return json;
  } catch (err: any) {
    return {
      success: false,
      mode: payload.mode || 'auto',
      engine: 'unavailable',
      model: null,
      reply: err?.message || 'Unable to reach Shopcart AI right now.',
      products: [],
      digitalProducts: [],
      error: err?.message,
    };
  }
}

export async function transcribeVoiceAudio(
  audioBlob: Blob,
  mimeType: string
): Promise<VoiceTranscribeResponse> {
  if (!audioBlob || audioBlob.size <= 0) {
    return { success: false, available: true, error: 'Recording was empty. Please try again.' };
  }
  if (audioBlob.size > 8 * 1024 * 1024) {
    return {
      success: false,
      available: true,
      error: 'Voice recording is too long (max 8 MB). Please record a shorter message.',
    };
  }

  try {
    const audioBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read recorded audio.'));
      reader.readAsDataURL(audioBlob);
    });

    const res = await fetch('/api/ai/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mimeType: mimeType.split(';')[0].trim() || 'audio/webm',
        audioBase64,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        available: Boolean(json.available),
        error: json.error || `Voice transcription failed (HTTP ${res.status}).`,
      };
    }
    return json;
  } catch (err: any) {
    return {
      success: false,
      available: false,
      error: err?.message || 'Unable to transcribe voice message right now.',
    };
  }
}

export async function synthesizeSpeechAudio(text: string): Promise<VoiceSpeakResponse> {
  const clean = text.trim().slice(0, 1200);
  if (!clean) {
    return { success: false, available: true, error: 'No text to read aloud.' };
  }

  try {
    const res = await fetch('/api/ai/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        available: Boolean(json.available),
        error: json.error || `Voice playback failed (HTTP ${res.status}).`,
      };
    }
    return json;
  } catch (err: any) {
    return {
      success: false,
      available: false,
      error: err?.message || 'Unable to generate voice audio right now.',
    };
  }
}

export async function runImageProductSearch(file: File): Promise<ImageSearchResponse> {
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!allowedMimes.includes(file.type.toLowerCase()) && !['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    return {
      success: false,
      available: true,
      error: 'Only JPG, PNG, and WEBP images are supported.',
      physicalProducts: [],
      digitalProducts: [],
    };
  }
  if (file.size <= 0 || file.size > 4 * 1024 * 1024) {
    return {
      success: false,
      available: true,
      error: 'Please choose an image smaller than 4 MB.',
      physicalProducts: [],
      digitalProducts: [],
    };
  }

  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const resolvedMime = allowedMimes.includes(file.type.toLowerCase())
    ? file.type.toLowerCase()
    : ext === 'png'
      ? 'image/png'
      : ext === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

  const res = await fetch('/api/ai/image-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contentType: resolvedMime, base64Data }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      success: false,
      available: Boolean(json.available),
      error: json.error || `Visual search failed (HTTP ${res.status}).`,
      physicalProducts: [],
      digitalProducts: [],
    };
  }
  return json;
}

export async function generateAdminProductDescription(payload: {
  name: string;
  brand?: string;
  category?: string;
  price?: number;
  notes?: string;
  features?: string[];
}): Promise<{
  success: boolean;
  engine?: AiProviderId | 'rule-based';
  provider?: AiProviderId | null;
  model?: string | null;
  fallbackUsed?: boolean;
  notice?: string;
  draft?: GeneratedProductDescriptionDraft;
  error?: string;
}> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/ai/generate-description', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: json.error || `HTTP ${res.status}` };
    }
    return json;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to generate product description.' };
  }
}

export async function fetchPublicPromotionalOffers(): Promise<PromotionalOfferItem[]> {
  try {
    const res = await fetch('/api/offers');
    if (res.ok) {
      const json = await res.json();
      return Array.isArray(json.offers) ? json.offers : [];
    }
  } catch {
    // ignore
  }
  return [];
}

export async function fetchAdminPromotionalOffers(): Promise<{
  offers: PromotionalOfferItem[];
  storageSource?: string;
  error?: string;
}> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/offers', { headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { offers: [], error: json.error || `HTTP ${res.status}` };
    return { offers: Array.isArray(json.offers) ? json.offers : [], storageSource: json.storageSource };
  } catch (err: any) {
    return { offers: [], error: err?.message || 'Failed to load offers.' };
  }
}

export async function saveAdminPromotionalOffer(
  payload: Partial<PromotionalOfferItem> & { title: string },
  editingId?: string | null
): Promise<{ success: boolean; offer?: PromotionalOfferItem; error?: string }> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const url = editingId ? `/api/admin/offers/${encodeURIComponent(editingId)}` : '/api/admin/offers';
    const res = await fetch(url, {
      method: editingId ? 'PATCH' : 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: json.error || `HTTP ${res.status}` };
    return { success: true, offer: json.offer };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to save campaign.' };
  }
}

export async function deleteAdminPromotionalOffer(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/offers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: json.error || `HTTP ${res.status}` };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to delete campaign.' };
  }
}

export interface SavedAiConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  intent?: 'general' | 'shopping' | 'support';
  imagePreviewName?: string;
  products?: Product[];
  digitalProducts?: DigitalProduct[];
  comparisonRows?: AssistantComparisonRow[];
  supportLinks?: Array<{ label: string; page: string }>;
  timestamp: string;
}

export interface SavedAiConversation {
  id: string;
  title: string;
  messages: SavedAiConversationMessage[];
  createdAt: string;
  updatedAt: string;
}

export async function fetchSavedAiConversations(): Promise<{
  success: boolean;
  conversations: SavedAiConversation[];
  migrationRequired?: boolean;
  error?: string;
}> {
  try {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) {
      return { success: false, conversations: [], error: 'Sign in required.' };
    }
    const res = await fetch('/api/ai/conversations', { headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        conversations: [],
        migrationRequired: Boolean(json.migrationRequired),
        error: json.error || `HTTP ${res.status}`,
      };
    }
    return {
      success: true,
      conversations: Array.isArray(json.conversations) ? json.conversations : [],
    };
  } catch (err: any) {
    return {
      success: false,
      conversations: [],
      error: err?.message || 'Unable to load saved conversations.',
    };
  }
}

export async function saveAiConversation(payload: {
  conversationId?: string | null;
  title?: string;
  messages: SavedAiConversationMessage[];
  consentGiven: boolean;
}): Promise<{
  success: boolean;
  conversation?: SavedAiConversation;
  migrationRequired?: boolean;
  error?: string;
}> {
  if (!payload.consentGiven) {
    return {
      success: false,
      error: 'Explicit consent is required to save this conversation.',
    };
  }
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    if (!headers.Authorization) {
      return {
        success: false,
        error: 'Please sign in to securely save your conversations.',
      };
    }
    const res = await fetch('/api/ai/conversations', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        conversationId: payload.conversationId || undefined,
        title: payload.title,
        messages: payload.messages,
        consentGiven: true,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        migrationRequired: Boolean(json.migrationRequired),
        error: json.error || `Failed to save conversation (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      conversation: json.conversation,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Could not save conversation right now.',
    };
  }
}

export async function deleteAiConversation(conversationId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) {
      return { success: false, error: 'Sign in required.' };
    }
    const res = await fetch(`/api/ai/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
      headers,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: json.error || `Failed to delete conversation (HTTP ${res.status}).` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Could not delete conversation.' };
  }
}

