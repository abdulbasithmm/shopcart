import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://kciglyawyagwtgkwsxau.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_9KTWhKGnHHGRmtmkaYz1eg_ib2A0bUp';

export interface AdminAuthDeps {
  supabaseAnon?: SupabaseClient | null;
  supabaseAdmin?: SupabaseClient | null;
  createUserSupabaseClient?: (accessToken: string) => SupabaseClient | null;
}

export interface VerifiedProfileRecord {
  id: string;
  email: string;
  full_name?: string | null;
  role: string;
}

export interface BearerVerificationResult {
  user: any | null;
  profile: VerifiedProfileRecord | null;
  token: string | null;
  userClient: SupabaseClient | null;
  effectiveAdminClient?: SupabaseClient | null;
  verificationSource?: 'service_role' | 'user_rls';
  errorStatus?: number;
  errorCode?: string;
  errorMessage?: string;
}

export function cleanEnvValue(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getSafeSupabaseHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'invalid-url';
  }
}

export function resolveSupabaseServerConfig() {
  const rawUrl =
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(process.env.VITE_SUPABASE_URL) ||
    DEFAULT_SUPABASE_URL;

  const supabaseUrl = isValidHttpUrl(rawUrl) ? rawUrl : DEFAULT_SUPABASE_URL;

  const supabaseAnonKey =
    cleanEnvValue(process.env.SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY) ||
    DEFAULT_SUPABASE_ANON_KEY;

  // Strictly server-only — never read from VITE_* variables
  const supabaseServiceRoleKey =
    cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    cleanEnvValue(process.env.SUPABASE_SERVICE_KEY) ||
    '';

  return {
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    urlIsFallback: !cleanEnvValue(process.env.SUPABASE_URL) && !cleanEnvValue(process.env.VITE_SUPABASE_URL),
    hasServiceRoleKey: Boolean(supabaseServiceRoleKey),
    hasAnonKey: Boolean(supabaseAnonKey),
    host: getSafeSupabaseHost(supabaseUrl),
  };
}

function safeCreateClient(
  url: string,
  key: string,
  extraHeaders?: Record<string, string>
): SupabaseClient | null {
  if (!url || !key || !isValidHttpUrl(url)) return null;
  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      ...(extraHeaders ? { global: { headers: extraHeaders } } : {}),
    });
  } catch (err: any) {
    console.error('[ADMIN_AUTH] Failed to initialize Supabase client:', {
      host: getSafeSupabaseHost(url),
      error: err?.message || 'Unknown client initialization error',
    });
    return null;
  }
}

let cachedClientsKey = '';
let cachedAnonClient: SupabaseClient | null = null;
let cachedAdminClient: SupabaseClient | null = null;

export function getServerSupabaseClients(): {
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  supabaseAnon: SupabaseClient | null;
  supabaseAdmin: SupabaseClient | null;
  diagnostics: {
    host: string;
    hasAnonKey: boolean;
    hasServiceRoleKey: boolean;
  };
} {
  const cfg = resolveSupabaseServerConfig();
  // Fingerprint without storing secrets in logs
  const cacheKey = `${cfg.supabaseUrl}|${cfg.supabaseAnonKey.length}|${cfg.supabaseServiceRoleKey.length}`;
  if (cacheKey !== cachedClientsKey) {
    cachedClientsKey = cacheKey;
    cachedAnonClient = safeCreateClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    cachedAdminClient = cfg.supabaseServiceRoleKey
      ? safeCreateClient(cfg.supabaseUrl, cfg.supabaseServiceRoleKey)
      : null;
  }

  return {
    supabaseUrl: cfg.supabaseUrl,
    supabaseAnonKey: cfg.supabaseAnonKey,
    supabaseServiceRoleKey: cfg.supabaseServiceRoleKey,
    supabaseAnon: cachedAnonClient,
    supabaseAdmin: cachedAdminClient,
    diagnostics: {
      host: cfg.host,
      hasAnonKey: cfg.hasAnonKey,
      hasServiceRoleKey: cfg.hasServiceRoleKey,
    },
  };
}

export function createUserSupabaseClientFromEnv(accessToken: string): SupabaseClient | null {
  const { supabaseUrl, supabaseAnonKey } = resolveSupabaseServerConfig();
  if (!accessToken) return null;
  return safeCreateClient(supabaseUrl, supabaseAnonKey, {
    Authorization: `Bearer ${accessToken}`,
  });
}

function isLikelyApiKeyConfigError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '').toLowerCase();
  const status = Number(err?.status || err?.statusCode || 0);
  return (
    msg.includes('invalid api key') ||
    msg.includes('apikey') ||
    msg.includes('no api key') ||
    msg.includes('invalid signature') ||
    code === 'pgrst301' ||
    (status === 401 && msg.includes('key'))
  );
}

export async function verifySupabaseBearerHeader(
  authHeader: string | string[] | undefined,
  deps?: AdminAuthDeps
): Promise<BearerVerificationResult> {
  const serverClients = getServerSupabaseClients();
  const activeAdmin =
    deps && 'supabaseAdmin' in deps ? (deps.supabaseAdmin ?? null) : serverClients.supabaseAdmin;
  const activeAnon =
    deps && 'supabaseAnon' in deps ? (deps.supabaseAnon ?? null) : serverClients.supabaseAnon;
  const activeUserClientFactory =
    deps?.createUserSupabaseClient || createUserSupabaseClientFromEnv;

  const rawHeader = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  const bearerMatch = typeof rawHeader === 'string' ? rawHeader.match(/^Bearer\s+(.+)$/i) : null;
  if (!bearerMatch) {
    return {
      user: null,
      profile: null,
      token: null,
      userClient: null,
      errorStatus: 401,
      errorCode: 'MISSING_AUTH_TOKEN',
      errorMessage: 'Unauthorized: Missing authentication token.',
    };
  }

  const token = bearerMatch[1].trim();
  if (!token) {
    return {
      user: null,
      profile: null,
      token: null,
      userClient: null,
      errorStatus: 401,
      errorCode: 'EMPTY_AUTH_TOKEN',
      errorMessage: 'Unauthorized: Empty authentication token.',
    };
  }

  // Prefer anon client for auth.getUser(jwt) so a misconfigured service_role key
  // cannot break standard Supabase JWT verification, with automatic fallback to admin client.
  const primaryAuthClient = activeAnon || activeAdmin;
  const fallbackAuthClient =
    activeAnon && activeAdmin && primaryAuthClient !== activeAdmin ? activeAdmin : null;

  if (!primaryAuthClient) {
    console.error('[ADMIN_AUTH] No Supabase client configured for JWT verification', serverClients.diagnostics);
    return {
      user: null,
      profile: null,
      token: null,
      userClient: null,
      errorStatus: 500,
      errorCode: 'AUTH_CLIENT_UNCONFIGURED',
      errorMessage: 'Authentication service is not configured on the server.',
    };
  }

  try {
    let authRes = await primaryAuthClient.auth.getUser(token);
    if ((authRes.error || !authRes.data?.user) && fallbackAuthClient && isLikelyApiKeyConfigError(authRes.error)) {
      console.warn('[ADMIN_AUTH] Primary auth client returned key error; retrying with secondary client', {
        host: serverClients.diagnostics.host,
        error: authRes.error?.message,
      });
      authRes = await fallbackAuthClient.auth.getUser(token);
    }

    const authUser = authRes.data?.user || null;
    const authError = authRes.error || null;

    if (authError || !authUser) {
      console.warn('[ADMIN_AUTH] Supabase auth.getUser() rejected bearer token', {
        host: serverClients.diagnostics.host,
        status: (authError as any)?.status || 401,
        message: authError?.message || 'No user returned',
      });
      return {
        user: null,
        profile: null,
        token: null,
        userClient: null,
        errorStatus: 401,
        errorCode: 'INVALID_ACCESS_TOKEN',
        errorMessage: 'Unauthorized: Invalid or expired access token.',
      };
    }

    const userClient = activeUserClientFactory(token);
    let profile: VerifiedProfileRecord | null = null;
    let profError: any = null;
    let verificationSource: 'service_role' | 'user_rls' = 'user_rls';
    let effectiveAdminClient: SupabaseClient | null = userClient;

    // 1. Try service_role client first if present
    if (activeAdmin) {
      const adminLookup = await activeAdmin
        .from('profiles')
        .select('id, email, full_name, role')
        .eq('id', authUser.id)
        .maybeSingle();

      if (!adminLookup.error) {
        profile = adminLookup.data as VerifiedProfileRecord | null;
        verificationSource = 'service_role';
        effectiveAdminClient = activeAdmin;
      } else {
        profError = adminLookup.error;
        console.warn('[ADMIN_AUTH] Service-role profile lookup failed; attempting RLS user-scoped fallback', {
          host: serverClients.diagnostics.host,
          userId: authUser.id,
          code: adminLookup.error.code,
          message: adminLookup.error.message,
        });
      }
    }

    // 2. Fallback (or primary when service_role is absent) using the authenticated user's JWT under PostgreSQL RLS
    if (!profile && userClient && (!activeAdmin || profError)) {
      const userLookup = await userClient
        .from('profiles')
        .select('id, email, full_name, role')
        .eq('id', authUser.id)
        .maybeSingle();

      if (!userLookup.error) {
        profile = userLookup.data as VerifiedProfileRecord | null;
        profError = null;
        verificationSource = 'user_rls';
        effectiveAdminClient = userClient;
      } else {
        profError = userLookup.error;
        console.error('[ADMIN_AUTH] RLS user-scoped profile lookup failed', {
          host: serverClients.diagnostics.host,
          userId: authUser.id,
          code: userLookup.error.code,
          message: userLookup.error.message,
        });
      }
    }

    if (!activeAdmin && !userClient) {
      console.error('[ADMIN_AUTH] No database client available for profile verification', serverClients.diagnostics);
      return {
        user: authUser,
        profile: null,
        token,
        userClient: null,
        errorStatus: 500,
        errorCode: 'DB_CLIENT_UNCONFIGURED',
        errorMessage: 'Database client configuration error while verifying profile.',
      };
    }

    if (profError) {
      console.error('[ADMIN_AUTH] Authoritative public.profiles lookup failed', {
        host: serverClients.diagnostics.host,
        userId: authUser.id,
        code: profError.code,
        message: profError.message,
        hasServiceRoleKey: serverClients.diagnostics.hasServiceRoleKey,
      });
      return {
        user: authUser,
        profile: null,
        token,
        userClient,
        errorStatus: 500,
        errorCode: 'PROFILE_QUERY_ERROR',
        errorMessage: `Unable to verify account profile: ${profError.message}`,
      };
    }

    if (!profile || profile.id !== authUser.id) {
      console.warn('[ADMIN_AUTH] No matching public.profiles row for authenticated user', {
        userId: authUser.id,
        verificationSource,
      });
      return {
        user: authUser,
        profile: null,
        token,
        userClient,
        errorStatus: 403,
        errorCode: 'PROFILE_NOT_FOUND',
        errorMessage: 'Forbidden: No authoritative account profile found.',
      };
    }

    return {
      user: authUser,
      profile,
      token,
      userClient,
      effectiveAdminClient,
      verificationSource,
    };
  } catch (err: any) {
    console.error('[ADMIN_AUTH] Unexpected exception during token/profile verification', {
      host: serverClients.diagnostics.host,
      hasAnonKey: serverClients.diagnostics.hasAnonKey,
      hasServiceRoleKey: serverClients.diagnostics.hasServiceRoleKey,
      message: err?.message || 'Unknown error',
    });
    return {
      user: null,
      profile: null,
      token: null,
      userClient: null,
      errorStatus: 500,
      errorCode: 'VERIFICATION_EXCEPTION',
      errorMessage: 'Unexpected server error while verifying authentication.',
    };
  }
}
