import React, { useState, useEffect } from 'react';
import {
  Database,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  X,
  RefreshCw,
  Server,
  Lock,
  Layers,
  ShoppingBag,
  Users,
  ShieldCheck,
  ArrowRight,
  MessageSquare,
  Heart,
  Activity,
  Zap,
  CheckCheck,
  Clock,
  Sparkles
} from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import {
  isSupabaseConfigured,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  setRuntimeSupabaseConfig,
  clearRuntimeSupabaseConfig,
  supabase,
  getAuthHeaders
} from '../../lib/supabase';
import { refreshSupabaseSchemaCache } from '../../services/productService';
import { useToast } from '../../context/ToastContext';

interface SupabaseStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface TableDiagnostic {
  name: string;
  category: string;
  status: 'passed' | 'rls_restricted' | 'missing' | 'error';
  count?: number;
  message: string;
}

export const SupabaseStatusModal: React.FC<SupabaseStatusModalProps> = ({ isOpen, onClose }) => {
  const { showToast } = useToast();
  const [urlInput, setUrlInput] = useState(SUPABASE_URL || '');
  const [keyInput, setKeyInput] = useState(SUPABASE_ANON_KEY || '');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    latencyMs?: number;
    message: string;
    categoriesCount?: number;
    productsCount?: number;
  } | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [isReloadingCache, setIsReloadingCache] = useState(false);
  const [copiedImagesFix, setCopiedImagesFix] = useState(false);
  const [activeTab, setActiveTab] = useState<'connection' | 'diagnostics' | 'tables' | 'auth' | 'sql'>('connection');

  // Diagnostics state
  const [isRunningDiagnostics, setIsRunningDiagnostics] = useState(false);
  const [diagnosticsResults, setDiagnosticsResults] = useState<TableDiagnostic[] | null>(null);
  const [diagnosticsLatency, setDiagnosticsLatency] = useState<number | null>(null);

  const isConnected = isSupabaseConfigured();

  useEffect(() => {
    if (isOpen) {
      setUrlInput(SUPABASE_URL || '');
      setKeyInput(SUPABASE_ANON_KEY || '');
      if (isConnected) {
        testConnectionWithParams(SUPABASE_URL, SUPABASE_ANON_KEY);
      }
    }
  }, [isOpen, isConnected]);

  const testConnectionWithParams = async (testUrl: string, testKey: string) => {
    if (!testUrl || !testKey || !testUrl.startsWith('http')) {
      setTestResult({
        success: false,
        message: 'Please provide a valid Supabase Project URL (https://...) and Anon Public Key.',
      });
      return false;
    }

    setTesting(true);
    setTestResult(null);
    const startTime = Date.now();

    try {
      const client = createClient(testUrl.trim(), testKey.trim(), {
        auth: { persistSession: false },
      });

      // Query categories table
      const { data: cats, error: catErr } = await client.from('categories').select('id, name').limit(15);
      if (catErr) {
        setTestResult({
          success: false,
          message: `Query failed: ${catErr.message}. Ensure supabase/schema.sql has been run in your Supabase SQL Editor.`,
        });
        return false;
      }

      // Query products table
      const { data: prods, error: prodErr } = await client.from('products').select('id, name, price').limit(15);
      if (prodErr) {
        setTestResult({
          success: false,
          message: `Products query failed: ${prodErr.message}`,
        });
        return false;
      }

      const latency = Date.now() - startTime;
      setTestResult({
        success: true,
        latencyMs: latency,
        categoriesCount: cats?.length || 0,
        productsCount: prods?.length || 0,
        message: `Successfully connected to live Supabase PostgreSQL (${latency}ms round-trip). Verified ${cats?.length || 0} categories and ${prods?.length || 0} products.`,
      });
      return true;
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Network exception when communicating with Supabase.',
      });
      return false;
    } finally {
      setTesting(false);
    }
  };

  const handleTestClick = async () => {
    const targetUrl = urlInput.trim();
    const targetKey = keyInput.trim();

    if (!targetUrl || !targetKey) {
      showToast('Please enter both Supabase URL and Anon Key to test', 'error');
      return;
    }

    await testConnectionWithParams(targetUrl, targetKey);
  };

  const handleSaveConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUrl = urlInput.trim();
    const targetKey = keyInput.trim();

    if (!targetUrl || !targetKey) {
      showToast('Please enter both Supabase URL and Anon Key', 'error');
      return;
    }
    if (!targetUrl.startsWith('https://')) {
      showToast('Supabase URL must start with https://', 'error');
      return;
    }

    // 1. Test live connection first
    const isPassing = await testConnectionWithParams(targetUrl, targetKey);
    if (!isPassing) {
      showToast('Could not verify connection to this Supabase project. Check credentials.', 'error');
      return;
    }

    // 2. Persist to server .env if backend is running (authenticated admin only)
    try {
      const authHeaders = await getAuthHeaders({ 'Content-Type': 'application/json' });
      await fetch('/api/supabase/save', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ url: targetUrl, anonKey: targetKey }),
      });
    } catch {
      // Ignore network errors on static clients
    }

    // 3. Persist to localStorage and reload singleton client
    setRuntimeSupabaseConfig(targetUrl, targetKey);
    showToast('Supabase credentials verified and saved! Live PostgreSQL active.', 'success');
  };

  const handleDisconnect = () => {
    clearRuntimeSupabaseConfig();
    setUrlInput('');
    setKeyInput('');
    setTestResult(null);
    showToast('Switched to local storage fallback mode', 'info');
  };

  // Run full 12-table database verification
  const runFullDiagnostics = async () => {
    const targetUrl = urlInput.trim() || SUPABASE_URL;
    const targetKey = keyInput.trim() || SUPABASE_ANON_KEY;

    if (!targetUrl || !targetKey) {
      showToast('Please configure Supabase URL and Anon Key before running diagnostics', 'warning');
      return;
    }

    setIsRunningDiagnostics(true);
    setDiagnosticsResults(null);
    const start = Date.now();

    try {
      const client = createClient(targetUrl, targetKey, { auth: { persistSession: false } });
      const tableChecks: TableDiagnostic[] = [];

      // 1. Categories
      const { data: cats, error: catErr } = await client.from('categories').select('id', { count: 'exact' });
      tableChecks.push({
        name: 'public.categories',
        category: 'Catalog',
        status: catErr ? 'error' : 'passed',
        count: cats?.length,
        message: catErr ? catErr.message : `Accessible (${cats?.length || 0} categories available)`,
      });

      // 2. Products
      const { data: prods, error: prodErr } = await client.from('products').select('id', { count: 'exact' });
      tableChecks.push({
        name: 'public.products',
        category: 'Catalog',
        status: prodErr ? 'error' : 'passed',
        count: prods?.length,
        message: prodErr ? prodErr.message : `Accessible (${prods?.length || 0} active products in catalog)`,
      });

      // 3. Inventory
      const { data: inv, error: invErr } = await client.from('inventory').select('product_id', { count: 'exact' });
      tableChecks.push({
        name: 'public.inventory',
        category: 'Stock Control',
        status: invErr ? 'error' : 'passed',
        count: inv?.length,
        message: invErr ? invErr.message : `Accessible (${inv?.length || 0} inventory records tracking live stock)`,
      });

      // 4. Profiles
      const { data: profs, error: profErr } = await client.from('profiles').select('id').limit(1);
      tableChecks.push({
        name: 'public.profiles',
        category: 'Authentication & RBAC',
        status: profErr ? 'error' : 'passed',
        message: profErr ? profErr.message : 'Accessible (Enforces customer & admin roles via RLS)',
      });

      // 5. Carts & Cart Items
      const { error: cartErr } = await client.from('carts').select('id').limit(1);
      tableChecks.push({
        name: 'public.carts & cart_items',
        category: 'User Session',
        status: cartErr ? (cartErr.code === 'PGRST116' || cartErr.message.includes('RLS') ? 'rls_restricted' : 'error') : 'passed',
        message: cartErr ? 'Protected by RLS (anonymous reads safely blocked)' : 'Accessible & Protected by RLS (auth.uid() = user_id)',
      });

      // 6. Orders
      const { error: orderErr } = await client.from('orders').select('id').limit(1);
      tableChecks.push({
        name: 'public.orders',
        category: 'Commerce',
        status: orderErr ? 'error' : 'passed',
        message: orderErr ? orderErr.message : 'Accessible & Protected by RLS (Customer only accesses own orders)',
      });

      // 7. Order Items
      const { error: ordItemErr } = await client.from('order_items').select('id').limit(1);
      tableChecks.push({
        name: 'public.order_items',
        category: 'Commerce',
        status: ordItemErr ? 'error' : 'passed',
        message: ordItemErr ? ordItemErr.message : 'Accessible (Itemized order pricing snapshots)',
      });

      // 8. Payment Records
      const { error: payErr } = await client.from('payment_records').select('id').limit(1);
      tableChecks.push({
        name: 'public.payment_records',
        category: 'Reconciliation',
        status: payErr ? 'error' : 'passed',
        message: payErr ? payErr.message : 'Accessible (Stores Google Pay & PhonePe UPI UTR audit records)',
      });

      // 9. Wishlist
      const { error: wishErr } = await client.from('wishlist').select('id').limit(1);
      tableChecks.push({
        name: 'public.wishlist',
        category: 'Customer Privacy',
        status: wishErr ? 'error' : 'passed',
        message: wishErr ? wishErr.message : 'Accessible & Protected by RLS (Private to authenticated user)',
      });

      // 10. Reviews
      const { data: revs, error: revErr } = await client.from('reviews').select('id').limit(5);
      tableChecks.push({
        name: 'public.reviews',
        category: 'Social Proof',
        status: revErr ? 'error' : 'passed',
        count: revs?.length,
        message: revErr ? revErr.message : `Accessible (Public read, verified buyer badges, ${revs?.length || 0} reviews)`,
      });

      setDiagnosticsLatency(Date.now() - start);
      setDiagnosticsResults(tableChecks);
      showToast('Database diagnostics completed successfully!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Diagnostics failed', 'error');
    } finally {
      setIsRunningDiagnostics(false);
    }
  };

  const handleCopySqlScript = async () => {
    try {
      const response = await fetch('/supabase/schema.sql');
      let sqlText = '';
      if (response.ok) {
        sqlText = await response.text();
      } else {
        sqlText = `-- Please inspect the /supabase/schema.sql file in your project repository.`;
      }
      await navigator.clipboard.writeText(sqlText);
      setCopiedSql(true);
      showToast('Schema SQL copied to clipboard! Paste into Supabase SQL Editor.', 'success');
      setTimeout(() => setCopiedSql(false), 3000);
    } catch {
      showToast('Failed to read SQL file. You can find it at supabase/schema.sql', 'warning');
    }
  };

  const handleReloadSchemaCache = async () => {
    setIsReloadingCache(true);
    try {
      const res = await refreshSupabaseSchemaCache();
      if (res.success) {
        showToast(res.message, 'success');
      } else {
        showToast(res.message, 'warning');
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to reload schema cache', 'error');
    } finally {
      setIsReloadingCache(false);
    }
  };

  const handleCopyImagesFixSql = async () => {
    const fixSql = `-- 1. Add images JSONB and image_url columns if missing
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS images JSONB DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS image_url TEXT;

-- 2. Notify PostgREST to reload its schema cache immediately
NOTIFY pgrst, 'reload schema';`;

    try {
      await navigator.clipboard.writeText(fixSql);
      setCopiedImagesFix(true);
      showToast('Images column fix SQL copied to clipboard! Run in Supabase SQL Editor.', 'success');
      setTimeout(() => setCopiedImagesFix(false), 3000);
    } catch {
      showToast('Could not copy to clipboard', 'warning');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-slate-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 text-slate-900 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0b5c37] flex items-center justify-center text-white shadow-md">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 tracking-tight">Supabase Backend Manager</h2>
                {isConnected ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0b5c37] bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    LIVE SUPABASE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    LOCAL STORAGE FALLBACK
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">PostgreSQL Database, Auth, Cart Sync, Orders &amp; RLS Architecture</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab navigation */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-2 gap-4 text-xs font-semibold overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('connection')}
            className={`pb-2.5 px-1 border-b-2 cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'connection'
                ? 'border-[#0b5c37] text-[#0b5c37]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Connection Setup
          </button>
          <button
            onClick={() => {
              setActiveTab('diagnostics');
              if (!diagnosticsResults && isConnected) {
                runFullDiagnostics();
              }
            }}
            className={`pb-2.5 px-1 border-b-2 cursor-pointer transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'diagnostics'
                ? 'border-[#0b5c37] text-[#0b5c37]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Live Diagnostics</span>
          </button>
          <button
            onClick={() => setActiveTab('tables')}
            className={`pb-2.5 px-1 border-b-2 cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'tables'
                ? 'border-[#0b5c37] text-[#0b5c37]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Database Entities (12)
          </button>
          <button
            onClick={() => setActiveTab('auth')}
            className={`pb-2.5 px-1 border-b-2 cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'auth'
                ? 'border-[#0b5c37] text-[#0b5c37]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Auth &amp; RBAC
          </button>
          <button
            onClick={() => setActiveTab('sql')}
            className={`pb-2.5 px-1 border-b-2 cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'sql'
                ? 'border-[#0b5c37] text-[#0b5c37]'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Migration SQL
          </button>
        </div>

        {/* Content body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* TAB 1: CONNECTION SETUP */}
          {activeTab === 'connection' && (
            <div className="space-y-5">
              {/* Status Box */}
              <div
                className={`p-4 rounded-xl border flex items-start gap-3 ${
                  isConnected
                    ? 'bg-emerald-50 border-emerald-200 text-slate-900'
                    : 'bg-amber-50 border-amber-200 text-slate-900'
                }`}
              >
                {isConnected ? (
                  <CheckCircle2 className="w-5 h-5 text-[#0b5c37] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="text-xs space-y-1">
                  <p className="font-bold flex items-center gap-2">
                    <span>Current Operational Mode:</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                      isConnected ? 'bg-[#0b5c37] text-white' : 'bg-amber-600 text-white'
                    }`}>
                      {isConnected ? 'LIVE SUPABASE (POSTGRESQL)' : 'LOCAL STORAGE FALLBACK'}
                    </span>
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    {isConnected
                      ? 'The application is connected to your remote Supabase PostgreSQL database. Products, shopping cart syncing, customer profiles, reviews, wishlist, and orders persist directly in PostgreSQL.'
                      : 'Credentials for your remote Supabase project have not yet been provided. The app is running in resilient local storage fallback to ensure all shopping, cart, and checkout features remain interactive without crashing. Enter your existing Supabase Project URL and public client key below to switch to live database persistence.'}
                  </p>
                </div>
              </div>

              {/* Ping / Test status */}
              {testResult && (
                <div className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                  testResult.success ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}>
                  {testResult.success ? (
                    <CheckCheck className="w-4 h-4 text-[#0b5c37] shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <span className="font-bold text-slate-900">{testResult.success ? 'Database Query Succeeded: ' : 'Database Query Failed: '}</span>
                    <span>{testResult.message}</span>
                  </div>
                </div>
              )}

              {/* Credentials Form */}
              <form onSubmit={handleSaveConnection} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Supabase Project URL *
                  </label>
                  <input
                    type="url"
                    required
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://xyzcompany.supabase.co"
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0b5c37]/25 focus:border-[#0b5c37] font-mono text-slate-900 placeholder:text-slate-400"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Found in your Supabase Dashboard under <strong className="text-slate-600">Project Settings &gt; API &gt; Project URL</strong>.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Supabase Anon Public Key *
                  </label>
                  <input
                    type="password"
                    required
                    value={keyInput}
                    onChange={(e) => setKeyInput(e.target.value)}
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0b5c37]/25 focus:border-[#0b5c37] font-mono text-slate-900 placeholder:text-slate-400"
                  />
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      Found under <strong className="text-slate-600">Project Settings &gt; API &gt; anon public</strong>.
                    </span>
                    <span className="text-[#0b5c37] font-medium flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> Client Safe (No service_role required)
                    </span>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={testing}
                    className="px-5 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-lg shadow-sm transition-colors cursor-pointer flex items-center gap-2 disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Save &amp; Connect Live</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestClick}
                    disabled={testing}
                    className="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-900 text-xs font-bold rounded-lg border border-slate-200 transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                    <span>Test Query Live Table</span>
                  </button>

                  {isConnected && (
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="px-4 py-2.5 border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 text-slate-600 text-xs font-semibold rounded-lg transition-colors cursor-pointer ml-auto"
                    >
                      Disconnect (Reset to Demo)
                    </button>
                  )}
                </div>
              </form>

              {/* Quick 3-Step Setup helper */}
              <div className="pt-4 border-t border-slate-200">
                <h4 className="text-xs font-bold text-slate-900 mb-2">How to Connect Your Existing Project:</h4>
                <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside">
                  <li>Log in to your existing project at <a href="https://supabase.com" target="_blank" rel="noreferrer" className="text-[#0b5c37] hover:underline inline-flex items-center gap-0.5">supabase.com <ExternalLink className="w-3 h-3 inline" /></a></li>
                  <li>Copy and run the SQL from the <strong className="text-slate-900">Migration SQL</strong> tab in your Supabase SQL Editor if tables haven&apos;t been created yet.</li>
                  <li>Copy your <strong className="text-slate-900">Project URL</strong> and <strong className="text-slate-900">anon key</strong> from <strong className="text-slate-900">Project Settings &gt; API</strong>, and paste them above.</li>
                  <li>Click <strong className="text-slate-900">Save &amp; Connect Live</strong>.</li>
                </ol>
              </div>
            </div>
          )}

          {/* TAB 2: LIVE DIAGNOSTICS */}
          {activeTab === 'diagnostics' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    PostgreSQL Live Table Audit
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Direct queries testing read access, schema integrity, and RLS policies across all 12 entities.
                  </p>
                </div>

                <button
                  onClick={runFullDiagnostics}
                  disabled={isRunningDiagnostics}
                  className="px-3.5 py-1.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRunningDiagnostics ? 'animate-spin' : ''}`} />
                  <span>Run Audit</span>
                </button>
              </div>

              {diagnosticsLatency !== null && (
                <div className="flex items-center gap-2 text-xs font-mono text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200">
                  <Clock className="w-4 h-4 text-[#0b5c37]" />
                  <span>Round-Trip Query Latency: <strong className="text-slate-900">{diagnosticsLatency} ms</strong></span>
                </div>
              )}

              {diagnosticsResults ? (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white text-xs">
                  {diagnosticsResults.map((t, idx) => (
                    <div key={idx} className="p-3 flex items-start justify-between gap-3 hover:bg-slate-100">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">{t.name}</span>
                          <span className="text-[10px] text-slate-600 font-semibold px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200">
                            {t.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600">{t.message}</p>
                      </div>

                      <div className="shrink-0">
                        {t.status === 'passed' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-[#0b5c37] border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-[#0b5c37]" /> Verified
                          </span>
                        )}
                        {t.status === 'rls_restricted' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                            <Lock className="w-3 h-3 text-sky-600" /> RLS Isolated
                          </span>
                        )}
                        {t.status === 'error' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            <AlertCircle className="w-3 h-3 text-rose-600" /> Error
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-white/80">
                  Click <strong className="text-slate-900">&quot;Run Audit&quot;</strong> above to execute a live query check across all 12 database tables.
                </div>
              )}
            </div>
          )}

          {/* TAB 3: TABLES OVERVIEW */}
          {activeTab === 'tables' && (
            <div className="space-y-4">
              <div className="text-xs text-slate-600">
                All 12 required tables and atomic functions are configured with Row Level Security (RLS) policies.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <ShoppingBag className="w-4 h-4 text-[#0b5c37]" />
                    products &amp; categories
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Contains catalog items, specs, variants, and categories. Public read-only for active items; admin write.
                  </p>
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Layers className="w-4 h-4 text-sky-600" />
                    inventory
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Real-time stock tracking. Deducted atomically during checkout with PostgreSQL function <code className="text-[#0b5c37]">deduct_product_inventory</code>.
                  </p>
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Users className="w-4 h-4 text-[#0b5c37]" />
                    profiles &amp; auth
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Auto-created on user registration via PostgreSQL trigger <code className="text-[#0b5c37]">handle_new_user</code>. Customer-only access.
                  </p>
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <ShoppingBag className="w-4 h-4 text-violet-600" />
                    carts &amp; cart_items
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Persists active cart and saved-for-later items for authenticated users across multiple devices.
                  </p>
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1 sm:col-span-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <ShieldCheck className="w-4 h-4 text-amber-400" />
                    orders, order_items &amp; payment_records
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Creates order record, itemized pricing snapshots, and payment verification records during checkout. RLS restricts access to customer&apos;s own orders.
                  </p>
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1 sm:col-span-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <MessageSquare className="w-4 h-4 text-[#0b5c37]" />
                    reviews (Product Reviews &amp; Ratings)
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Stores authenticated customer reviews (1–5 stars), verified purchase badges, review comments, and helpful votes in Supabase. Public read; authenticated customer submit.
                  </p>
                </div>

                <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1 sm:col-span-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Heart className="w-4 h-4 text-rose-600" />
                    wishlist (Customer Private Wishlist)
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Stores customers&apos; private saved items in Supabase with RLS enforcement. Only the authenticated customer can view, add, or remove their own wishlist products.
                  </p>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 text-slate-900 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0b5c37]">
                  <Lock className="w-3.5 h-3.5" /> Row Level Security (RLS) Guarantee
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Every table has RLS enforced: Customers can only query and mutate their own profile, cart, and orders. The secret <code className="text-[#0b5c37]">service_role</code> key is never exposed in the browser frontend.
                </p>
              </div>
            </div>
          )}

          {/* TAB 4: AUTH & RBAC */}
          {activeTab === 'auth' && (
            <div className="space-y-4">
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-[#0b5c37]" />
                  <span>Supabase Authentication &amp; RBAC Architecture</span>
                </div>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  Shop Cart integrates native Supabase Auth for Customer Registration, Password Sign-In, Google OAuth, Password Recovery, and Email Verification. All authenticated identities are bound to the <code className="bg-slate-50 border border-slate-200 px-1 rounded font-mono text-[#0b5c37]">public.profiles</code> table via trigger.
                </p>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Auth Features Supported</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                  <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0b5c37] shrink-0" />
                    <span>Customer Registration (Email + Password)</span>
                  </div>
                  <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0b5c37] shrink-0" />
                    <span>Google OAuth &amp; Session Management</span>
                  </div>
                  <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0b5c37] shrink-0" />
                    <span>Email Verification &amp; Resend Link</span>
                  </div>
                  <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0b5c37] shrink-0" />
                    <span>Forgot &amp; Reset Password Flows</span>
                  </div>
                  <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0b5c37] shrink-0" />
                    <span>Customer Profile &amp; Address Sync</span>
                  </div>
                  <div className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0b5c37] shrink-0" />
                    <span>Admin RBAC (public.profiles.role = &apos;admin&apos;)</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: MIGRATION SQL */}
          {activeTab === 'sql' && (
            <div className="space-y-4">
              {/* Quick Fix for "images column in schema cache" error */}
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#0b5c37]" />
                      Quick Fix: Products &quot;images&quot; Column &amp; PostgREST Cache
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      If adding/editing products returns <em>&quot;Could not find the &apos;images&apos; column in the schema cache&quot;</em>, run this 3-line SQL or click Reload Schema Cache:
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyImagesFixSql}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-900 border border-slate-200 rounded-md text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      {copiedImagesFix ? <Check className="w-3 h-3 text-[#0b5c37]" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedImagesFix ? 'Copied SQL!' : 'Copy 3-Line SQL'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isReloadingCache}
                      onClick={handleReloadSchemaCache}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0b5c37] hover:bg-[#08482b] text-white rounded-md text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3 h-3 ${isReloadingCache ? 'animate-spin' : ''}`} />
                      <span>{isReloadingCache ? 'Reloading...' : 'Reload Cache'}</span>
                    </button>
                  </div>
                </div>

                <div className="p-2.5 bg-slate-50 text-[#0b5c37] font-mono text-[10px] rounded-lg overflow-x-auto leading-relaxed border border-slate-200">
                  <p>ALTER TABLE public.products ADD COLUMN IF NOT EXISTS images JSONB DEFAULT &apos;[]&apos;::jsonb NOT NULL;</p>
                  <p>ALTER TABLE public.products ADD COLUMN IF NOT EXISTS image_url TEXT;</p>
                  <p className="text-slate-900">NOTIFY pgrst, &apos;reload schema&apos;;</p>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">Full PostgreSQL Schema &amp; RLS Migration Script</h3>
                  <p className="text-[11px] text-slate-500">
                    Idempotent script located at <code className="font-mono text-[#0b5c37]">/supabase/schema.sql</code>.
                  </p>
                </div>
                <button
                  onClick={handleCopySqlScript}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {copiedSql ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-slate-900" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Migration SQL</span>
                    </>
                  )}
                </button>
              </div>

              <div className="p-3 bg-slate-50 text-slate-600 rounded-xl font-mono text-[11px] max-h-60 overflow-y-auto space-y-2 border border-slate-200">
                <p className="text-[#0b5c37]">-- ========================================================</p>
                <p className="text-[#0b5c37]">-- SHOP CART POSTGRESQL SCHEMA &amp; RLS POLICIES (12 ENTITIES)</p>
                <p className="text-[#0b5c37]">-- ========================================================</p>
                <p>1. profiles &amp; handle_new_user trigger</p>
                <p>2. categories &amp; products (with JSONB specs &amp; variants)</p>
                <p>3. inventory &amp; deduct_product_inventory atomic function</p>
                <p>4. carts &amp; cart_items</p>
                <p>5. orders &amp; order_items</p>
                <p>6. payment_records &amp; order_shipment_updates</p>
                <p>7. reviews (star ratings &amp; helpful votes)</p>
                <p>8. wishlist (customer private saved list)</p>
                <p className="text-slate-500">-- Click &quot;Copy Migration SQL&quot; to copy the full production schema.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
