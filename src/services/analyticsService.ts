import { getAuthHeaders } from '../lib/supabase';

export type AnalyticsEventType =
  | 'product_view'
  | 'digital_view'
  | 'category_view'
  | 'search_query'
  | 'reel_view'
  | 'page_view'
  | 'whatsapp_click';

export interface TrackEventPayload {
  eventType: AnalyticsEventType;
  entityId?: string;
  entityLabel?: string;
  category?: string;
  searchQuery?: string;
  page?: string;
}

/**
 * Privacy-conscious aggregate engagement tracker.
 * Sends non-PII event metadata only — never tracks personal identity or fake order revenue.
 */
export function trackStorefrontEvent(payload: TrackEventPayload): void {
  if (typeof window === 'undefined') return;
  try {
    const body = JSON.stringify({
      eventType: payload.eventType,
      entityId: payload.entityId?.slice(0, 120),
      entityLabel: payload.entityLabel?.slice(0, 140),
      category: payload.category?.slice(0, 80),
      searchQuery: payload.searchQuery?.slice(0, 120),
      page: payload.page?.slice(0, 60),
    });

    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon('/api/analytics/event', blob);
      return;
    }

    fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never interrupt storefront UX for telemetry failures
  }
}

export type AnalyticsRange = '7d' | '30d' | '90d' | 'all';

export interface AnalyticsSummaryResponse {
  range: AnalyticsRange;
  totalEvents: number;
  countsByType: Record<AnalyticsEventType, number>;
  dailyTrend: Array<{ date: string; total: number; productViews: number; searches: number }>;
  topProducts: Array<{ id: string; label: string; category?: string; views: number }>;
  topDigitalProducts: Array<{ id: string; label: string; category?: string; views: number }>;
  topCategories: Array<{ name: string; views: number }>;
  popularSearches: Array<{ query: string; count: number }>;
  topPages: Array<{ page: string; views: number }>;
  storageSource?: 'supabase' | 'local';
  aiConfigured?: boolean;
  disclaimer: string;
}

export async function fetchAdminAnalyticsSummary(
  range: AnalyticsRange = '30d'
): Promise<{ data?: AnalyticsSummaryResponse; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/analytics/summary?range=${encodeURIComponent(range)}`, {
      headers,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { error: json.error || `HTTP ${res.status}` };
    }
    return { data: json };
  } catch (err: any) {
    return { error: err?.message || 'Failed to load engagement analytics.' };
  }
}

export async function generateAdminAnalyticsInsights(
  range: AnalyticsRange = '30d'
): Promise<{
  insights?: string[];
  summary?: string;
  engine?: 'gemini' | 'groq' | 'openai' | 'rule-based';
  notice?: string;
  error?: string;
}> {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/admin/analytics/insights', {
      method: 'POST',
      headers,
      body: JSON.stringify({ range }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { error: json.error || `HTTP ${res.status}` };
    }
    return json;
  } catch (err: any) {
    return { error: err?.message || 'Failed to generate insights.' };
  }
}
