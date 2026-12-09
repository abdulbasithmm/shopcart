import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Eye,
  Search,
  MessageCircle,
  Sparkles,
  RefreshCw,
  Loader2,
  AlertCircle,
  FileCode2,
  Video,
  Layers,
  Info,
} from 'lucide-react';
import {
  AnalyticsRange,
  AnalyticsSummaryResponse,
  fetchAdminAnalyticsSummary,
  generateAdminAnalyticsInsights,
} from '../../services/analyticsService';

const RANGES: Array<{ id: AnalyticsRange; label: string }> = [
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
  { id: 'all', label: 'All Time' },
];

export const AdminAnalyticsDashboard: React.FC = () => {
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const [data, setData] = useState<AnalyticsSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isLoadingInsights, setIsLoadingInsights] = useState(false);
  const [insightsData, setInsightsData] = useState<{
    summary?: string;
    insights?: string[];
    engine?: 'gemini' | 'groq' | 'openai' | 'rule-based';
    notice?: string;
  } | null>(null);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const loadAnalytics = async (targetRange: AnalyticsRange) => {
    setIsLoading(true);
    setError(null);
    const res = await fetchAdminAnalyticsSummary(targetRange);
    if (res.error) {
      setError(res.error);
      setData(null);
    } else if (res.data) {
      setData(res.data);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    setInsightsData(null);
    setInsightsError(null);
    loadAnalytics(range);
  }, [range]);

  const handleGenerateInsights = async () => {
    setIsLoadingInsights(true);
    setInsightsError(null);
    const res = await generateAdminAnalyticsInsights(range);
    if (res.error) {
      setInsightsError(res.error);
    } else {
      setInsightsData({
        summary: res.summary,
        insights: res.insights,
        engine: res.engine,
        notice: res.notice,
      });
    }
    setIsLoadingInsights(false);
  };

  const maxDailyTotal = Math.max(
    1,
    ...(data?.dailyTrend || []).map((d) => d.total)
  );

  return (
    <div className="space-y-6">
      {/* Header + Date Range Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#e58400]" />
            <span>Storefront Engagement &amp; AI Insights</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Privacy-conscious aggregate product views, searches, digital interest, reels &amp; WhatsApp enquiry clicks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  range === r.id
                    ? 'bg-[#e58400] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadAnalytics(range)}
            disabled={isLoading}
            className="p-2 rounded-xl bg-white border border-slate-200 hover:border-amber-300 text-slate-700 cursor-pointer"
            title="Refresh analytics"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Explicit Non-Sales Engagement Disclaimer */}
      <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-start gap-2.5 text-xs text-slate-700">
        <Info className="w-4 h-4 text-[#e58400] shrink-0 mt-0.5" />
        <div>
          <strong className="text-slate-900">Engagement Metrics Only (Not Sales Revenue):</strong>{' '}
          {data?.disclaimer ||
            'Shopcart processes customer orders directly on WhatsApp. These numbers reflect real storefront views, searches, and WhatsApp enquiry clicks—not completed payment or sales revenue totals.'}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500 bg-white rounded-2xl border border-slate-200">
          <Loader2 className="w-5 h-5 animate-spin text-[#e58400]" />
          <span>Loading engagement summary...</span>
        </div>
      ) : data ? (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: 'Total Events',
                value: data.totalEvents,
                icon: Activity,
                accent: 'text-[#e58400]',
              },
              {
                label: 'Product Views',
                value: data.countsByType.product_view || 0,
                icon: Eye,
                accent: 'text-slate-800',
              },
              {
                label: 'Digital Views',
                value: data.countsByType.digital_view || 0,
                icon: FileCode2,
                accent: 'text-amber-700',
              },
              {
                label: 'Smart Searches',
                value: data.countsByType.search_query || 0,
                icon: Search,
                accent: 'text-slate-800',
              },
              {
                label: 'WhatsApp Clicks',
                value: data.countsByType.whatsapp_click || 0,
                icon: MessageCircle,
                accent: 'text-emerald-700',
              },
              {
                label: 'Reel Views',
                value: data.countsByType.reel_view || 0,
                icon: Video,
                accent: 'text-slate-800',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-bold text-slate-500">{kpi.label}</span>
                  <kpi.icon className={`w-4 h-4 ${kpi.accent}`} />
                </div>
                <p className="text-xl font-black text-slate-900 tabular-nums">
                  {kpi.value.toLocaleString('en-IN')}
                </p>
              </div>
            ))}
          </div>

          {/* Optional Grounded AI Insights Box */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#2e3338] text-amber-400 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">AI Engagement Insights</h3>
                  <p className="text-[11px] text-slate-500">
                    Generates observations strictly from your collected engagement counts above
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGenerateInsights}
                disabled={isLoadingInsights}
                className="px-3.5 py-2 rounded-xl bg-[#e58400] hover:bg-[#c76f00] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isLoadingInsights ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generate Insights</span>
                  </>
                )}
              </button>
            </div>

            {insightsError && (
              <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                {insightsError}
              </p>
            )}

            {insightsData && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">Observed Summary</span>
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-600">
                    {insightsData.engine === 'gemini'
                      ? 'Gemini AI Analysis'
                      : insightsData.engine === 'groq'
                        ? 'Groq AI Analysis'
                        : insightsData.engine === 'openai'
                          ? 'OpenAI AI Analysis'
                          : 'Rule-Based Summary'}
                  </span>
                </div>
                {insightsData.summary && (
                  <p className="text-slate-700 leading-relaxed">{insightsData.summary}</p>
                )}
                {insightsData.insights && insightsData.insights.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-slate-800">
                    {insightsData.insights.map((bullet, idx) => (
                      <li key={idx}>{bullet}</li>
                    ))}
                  </ul>
                )}
                {insightsData.notice && (
                  <p className="text-[11px] text-slate-500">{insightsData.notice}</p>
                )}
              </div>
            )}
          </div>

          {/* Daily Engagement Activity Chart */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-900">Daily Engagement Trend</h3>
              <span className="text-[11px] text-slate-500">
                Source: {data.storageSource === 'supabase' ? 'Supabase Live' : 'Local Event Store'}
              </span>
            </div>

            {data.dailyTrend.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No storefront engagement events recorded for this date range yet. Browse products or run searches on the storefront to populate live metrics.
              </p>
            ) : (
              <div className="flex items-end gap-1.5 h-36 pt-2 overflow-x-auto pb-1">
                {data.dailyTrend.slice(-21).map((day) => {
                  const pct = Math.max(8, Math.round((day.total / maxDailyTotal) * 100));
                  return (
                    <div
                      key={day.date}
                      className="flex-1 min-w-[26px] flex flex-col items-center gap-1 group"
                      title={`${day.date}: ${day.total} events (${day.productViews} product views, ${day.searches} searches)`}
                    >
                      <span className="text-[10px] font-bold text-slate-600 tabular-nums">
                        {day.total}
                      </span>
                      <div className="w-full bg-slate-100 rounded-t-md h-24 flex items-end overflow-hidden">
                        <div
                          className="w-full bg-[#e58400] group-hover:bg-[#c76f00] rounded-t-md transition-all"
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[9px] text-slate-400 font-mono">
                        {day.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Breakdown Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Top Physical Products */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-[#e58400]" />
                <span>Most Viewed Physical Products</span>
              </h3>
              {data.topProducts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No product views recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.topProducts.map((item) => (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{item.label}</p>
                        {item.category && (
                          <p className="text-[10px] text-slate-500">{item.category}</p>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 font-bold text-slate-800 tabular-nums shrink-0">
                        {item.views} views
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Popular Searches */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Search className="w-4 h-4 text-[#e58400]" />
                <span>Popular Search Queries</span>
              </h3>
              {data.popularSearches.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No searches recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.popularSearches.map((item) => (
                    <div key={item.query} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 truncate">
                        &ldquo;{item.query}&rdquo;
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 font-bold text-amber-800 tabular-nums shrink-0">
                        {item.count}×
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Top Categories */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#e58400]" />
                <span>Top Explored Categories</span>
              </h3>
              {data.topCategories.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No category views recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.topCategories.map((cat) => (
                    <div key={cat.name} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">{cat.name}</span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 font-bold text-slate-800 tabular-nums">
                        {cat.views} views
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Top Digital Products */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <FileCode2 className="w-4 h-4 text-[#e58400]" />
                <span>Most Viewed Digital Products</span>
              </h3>
              {data.topDigitalProducts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No digital product views recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.topDigitalProducts.map((item) => (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{item.label}</p>
                        {item.category && (
                          <p className="text-[10px] text-slate-500">{item.category}</p>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 font-bold text-amber-800 tabular-nums shrink-0">
                        {item.views} views
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
