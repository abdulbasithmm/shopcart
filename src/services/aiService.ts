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

export interface ImageSearchContext {
  detectedItem: string;
  productType: string;
  category: string;
  colors: string[];
  shape: string;
  materials: string[];
  visibleFeatures: string[];
  visualDescription: string;
  keywords: string[];
  matchedProductIds: string[];
}

export interface ShoppingPreferenceMemory {
  maxBudget?: number | null;
  minBudget?: number | null;
  preferredCategory?: string | null;
  shoppingNeeds?: string[];
  prioritizeBudget?: boolean;
  prioritizeBestValue?: boolean;
  preferDigital?: boolean;
}

export interface RecommendationMeta {
  reasonsByProductId?: Record<string, string>;
  isAlternativeRecommendation?: boolean;
  alternativeReason?:
    | 'over_budget'
    | 'out_of_stock'
    | 'category_unavailable'
    | 'cheaper_followup'
    | 'no_cheaper_exists'
    | null;
  activePreferences?: ShoppingPreferenceMemory | null;
}

export interface ProductComparisonItem {
  id: string;
  name: string;
  brand: string;
  category: string;
  image: string;
  images: string[];
  price: number;
  originalPrice: number;
  discountAmount: number;
  discountPercent: number;
  inStock: boolean;
  stockCount: number;
  verifiedRating: number | null;
  reviewsCount: number;
  shortDescription: string;
  verifiedDetails: string[];
  specifications: Record<string, string>;
  variantsSummary: string;
  sku: string;
  isBestSeller: boolean;
  isNewArrival: boolean;
  fitsUserBudget: boolean | null;
}

export interface ProductComparisonAttributeRow {
  key: string;
  label: string;
  values: string[];
  hasDifference: boolean;
}

export interface ProductComparisonSummary {
  cheaperProductId: string | null;
  cheaperProductName: string | null;
  priceDifferenceInr: number;
  bestValueProductId: string | null;
  bestValueProductName: string | null;
  bestValueReason: string;
  keyDifferences: string[];
  budgetNote: string | null;
}

export interface ProductComparisonData {
  products: Product[];
  items: ProductComparisonItem[];
  attributeRows: ProductComparisonAttributeRow[];
  summary: ProductComparisonSummary;
}

export type SupportIssueTopic =
  | 'delivery_shipping'
  | 'returns_refunds'
  | 'order_status_cancel'
  | 'product_stock_info'
  | 'account_auth'
  | 'cart_checkout'
  | 'whatsapp_ordering'
  | 'payment_billing'
  | 'general_store'
  | 'human_escalation';

export type SupportLanguage = 'en' | 'ml' | 'manglish';

export interface SupportIssueMemory {
  activeTopic: SupportIssueTopic;
  topicLabel: string;
  issueSummary: string;
  relatedProductId?: string | null;
  relatedProductName?: string | null;
  lastUserQuery: string;
  needsHumanEscalation: boolean;
  language: SupportLanguage;
}

export interface SupportActionButton {
  label: string;
  page: string;
}

export interface SupportEscalationPayload {
  recommended: boolean;
  label: string;
  phoneDisplay: string;
  whatsappUrl: string;
  prefilledMessage: string;
  reason: string;
}

export interface SupportPayload {
  topic: SupportIssueTopic;
  topicLabel: string;
  language: SupportLanguage;
  escalation: SupportEscalationPayload;
  actions: SupportActionButton[];
  suggestedFollowUps: string[];
  privacyWarning?: string | null;
}

export interface AssistantMemoryState {
  selectedProduct: AssistantHistoryProductRef | null;
  lastProductList: AssistantHistoryProductRef[];
  lastImageSearch?: ImageSearchContext | null;
  userPreferences?: ShoppingPreferenceMemory | null;
  comparedProductIds?: string[];
  supportIssue?: SupportIssueMemory | null;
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
  comparisonData?: ProductComparisonData;
  recommendationMeta?: RecommendationMeta;
  supportLinks?: Array<{ label: string; page: string }>;
  supportData?: SupportPayload;
  memoryState?: AssistantMemoryState;
  error?: string;
}

export type VoiceLanguageMode = 'auto' | 'ml' | 'en' | 'mixed';

export interface VoiceTranscribeResponse {
  success: boolean;
  available: boolean;
  provider?: AiProviderId;
  model?: string;
  fallbackUsed?: boolean;
  text?: string;
  detectedLanguage?: 'ml' | 'en' | 'mixed';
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
  detectedLanguage?: 'ml' | 'en' | 'mixed';
  message?: string;
  error?: string;
}

export interface ImageSearchResponse {
  success: boolean;
  available: boolean;
  engine?: AiProviderId | 'unavailable';
  provider?: AiProviderId;
  model?: string;
  fallbackUsed?: boolean;
  reply?: string;
  noMatchMessage?: string;
  message?: string;
  detected?: {
    item: string;
    productType?: string;
    category: string;
    colors?: string[];
    shape?: string;
    materials?: string[];
    visibleFeatures?: string[];
    visualDescription?: string;
    keywords: string[];
  };
  imageSearchContext?: ImageSearchContext;
  memoryState?: AssistantMemoryState;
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
  memoryContext?: AssistantMemoryState;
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
        memoryContext: payload.memoryContext,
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
  mimeType: string,
  language: VoiceLanguageMode = 'auto'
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
        language,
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

export async function synthesizeSpeechAudio(
  text: string,
  language: VoiceLanguageMode = 'auto'
): Promise<VoiceSpeakResponse> {
  const clean = text.trim().slice(0, 1200);
  if (!clean) {
    return { success: false, available: true, error: 'No text to read aloud.' };
  }

  try {
    const res = await fetch('/api/ai/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, language }),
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

export async function runImageProductSearch(
  file: File,
  options?: {
    caption?: string;
    onProgress?: (stage: 'uploading' | 'analyzing', percent: number) => void;
  }
): Promise<ImageSearchResponse> {
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (
    !allowedMimes.includes(file.type.toLowerCase()) &&
    !['jpg', 'jpeg', 'png', 'webp'].includes(ext)
  ) {
    return {
      success: false,
      available: true,
      error: 'Only JPG, JPEG, PNG, and WEBP images are supported.',
      physicalProducts: [],
      digitalProducts: [],
    };
  }
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    return {
      success: false,
      available: true,
      error: 'Please choose an image smaller than 5 MB.',
      physicalProducts: [],
      digitalProducts: [],
    };
  }

  options?.onProgress?.('uploading', 25);

  let base64Data = '';
  try {
    base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          const pct = Math.min(55, Math.max(25, Math.round((ev.loaded / ev.total) * 55)));
          options?.onProgress?.('uploading', pct);
        }
      };
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read the selected image.'));
      reader.readAsDataURL(file);
    });
  } catch (err: any) {
    return {
      success: false,
      available: true,
      error: err?.message || 'Could not read the selected image.',
      physicalProducts: [],
      digitalProducts: [],
    };
  }

  const resolvedMime = allowedMimes.includes(file.type.toLowerCase())
    ? file.type.toLowerCase()
    : ext === 'png'
      ? 'image/png'
      : ext === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

  options?.onProgress?.('analyzing', 75);

  try {
    const res = await fetch('/api/ai/image-search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentType: resolvedMime,
        base64Data,
        caption: options?.caption?.trim() || undefined,
      }),
    });

    const json = await res.json().catch(() => ({}));
    options?.onProgress?.('analyzing', 100);

    if (!res.ok) {
      return {
        success: false,
        available: json.available !== false,
        error: json.error || `Visual search failed (HTTP ${res.status}).`,
        physicalProducts: [],
        digitalProducts: [],
      };
    }
    return json;
  } catch (err: any) {
    return {
      success: false,
      available: false,
      error: err?.message || 'Unable to connect for visual search right now.',
      physicalProducts: [],
      digitalProducts: [],
    };
  }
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
  comparisonData?: ProductComparisonData;
  recommendationMeta?: RecommendationMeta;
  supportLinks?: Array<{ label: string; page: string }>;
  supportData?: SupportPayload;
  selectedProductRef?: AssistantHistoryProductRef | null;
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

export interface CompareProductsResponse {
  success: boolean;
  reply?: string;
  products?: Product[];
  comparisonData?: ProductComparisonData;
  memoryState?: AssistantMemoryState;
  error?: string;
}

/**
 * Sends ONLY product IDs (2 or 3) to the backend `/api/ai/compare` route.
 * The server validates every ID directly against active Supabase records and
 * computes verified comparison rows + multilingual AI analysis.
 */
export async function compareProductsByIds(payload: {
  productIds: string[];
  memoryContext?: AssistantMemoryState;
  languageHint?: 'en' | 'ml' | 'manglish';
}): Promise<CompareProductsResponse> {
  try {
    let timeZone = '';
    try {
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      timeZone = '';
    }
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/ai/compare', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        productIds: payload.productIds,
        memoryContext: payload.memoryContext,
        languageHint: payload.languageHint,
        clientTimestamp: new Date().toISOString(),
        timeZone,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: json.error || `Could not update comparison (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      reply: typeof json.reply === 'string' ? json.reply : undefined,
      products: Array.isArray(json.products) ? json.products : undefined,
      comparisonData: json.comparisonData as ProductComparisonData | undefined,
      memoryState: json.memoryState as AssistantMemoryState | undefined,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Unable to compare products right now.',
    };
  }
}

/**
 * Fetches active physical products from the backend `/api/products` route
 * for the comparison card's Replace / Add Product picker, normalizing raw
 * Supabase snake_case rows into frontend `Product` objects.
 */
export async function fetchActiveCatalogForCompare(): Promise<Product[]> {
  try {
    const res = await fetch('/api/products');
    if (!res.ok) return [];
    const json = await res.json().catch(() => []);
    const list = Array.isArray(json) ? json : Array.isArray(json?.products) ? json.products : [];
    return list
      .filter((raw: any) => raw && typeof raw.id === 'string' && raw.is_active !== false && raw.isActive !== false)
      .map((raw: any): Product => {
        const gallery: string[] = Array.isArray(raw.images)
          ? raw.images.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
          : [];
        const primaryImage =
          (typeof raw.image === 'string' && raw.image.trim()) ||
          (typeof raw.image_url === 'string' && raw.image_url.trim()) ||
          gallery[0] ||
          '';
        const stockCount =
          typeof raw.stockCount === 'number'
            ? raw.stockCount
            : typeof raw.stock_count === 'number'
              ? raw.stock_count
              : typeof raw.inventory?.stock_count === 'number'
                ? raw.inventory.stock_count
                : 0;
        const inStock =
          typeof raw.inStock === 'boolean'
            ? raw.inStock
            : typeof raw.in_stock === 'boolean'
              ? raw.in_stock
              : stockCount > 0;
        const price = Number(raw.price ?? 0);
        const originalPrice = Number(raw.originalPrice ?? raw.original_price ?? price);
        return {
          id: String(raw.id),
          name: String(raw.name || ''),
          brand: String(raw.brand || 'Shopcart'),
          category: String(raw.category || raw.category_name || 'General'),
          price,
          originalPrice,
          rating: Number(raw.rating ?? 0),
          reviewsCount: Number(raw.reviewsCount ?? raw.reviews_count ?? 0),
          inStock,
          stockCount,
          isActive: raw.is_active !== false && raw.isActive !== false,
          isFeatured: Boolean(raw.isFeatured ?? raw.is_featured),
          isBestSeller: Boolean(raw.isBestSeller ?? raw.is_bestseller),
          isSpecialOffer: Boolean(raw.isSpecialOffer ?? raw.is_special_offer),
          isNewArrival: Boolean(raw.isNewArrival ?? raw.is_new_arrival),
          claimedPercentage: Number(raw.claimedPercentage ?? raw.claimed_percentage ?? 0),
          badge: raw.badge || undefined,
          shortDescription: String(raw.shortDescription ?? raw.short_description ?? ''),
          fullDescription: String(raw.fullDescription ?? raw.full_description ?? ''),
          features: Array.isArray(raw.features) ? raw.features : [],
          specs: raw.specs && typeof raw.specs === 'object' ? raw.specs : {},
          colors: Array.isArray(raw.colors) ? raw.colors : [],
          sizes: Array.isArray(raw.sizes) ? raw.sizes : [],
          visualType: raw.visualType || raw.visual_type || 'watch',
          accentColor: raw.accentColor || raw.accent_color || '#e58400',
          tags: Array.isArray(raw.tags) ? raw.tags : [],
          image: primaryImage || undefined,
          images: gallery.length > 0 ? gallery : primaryImage ? [primaryImage] : [],
          gstRate: typeof raw.gstRate === 'number' ? raw.gstRate : Number(raw.gst_rate ?? 0),
          sku: raw.sku || undefined,
        };
      });
  } catch {
    return [];
  }
}



