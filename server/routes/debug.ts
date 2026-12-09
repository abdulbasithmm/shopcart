import express, { Express, Request, RequestHandler, Response, Router } from 'express';

export interface DebugRouteOptions {
  isServerlessRuntime: boolean;
  supabaseAnonInitialized: boolean;
  supabaseAdminInitialized: boolean;
  serializeJson?: (payload: unknown) => string;
  middleware?: RequestHandler;
}

export interface HandlerDescriptor {
  method: string;
  name: string;
  isAsync: boolean;
  arity: number;
}

export interface CollectedRouteEntry {
  path: string;
  methods: string[];
  stackIndex: number;
  handlers: HandlerDescriptor[];
}

export interface MiddlewareLayerInfo {
  index: number;
  type: 'middleware' | 'router' | 'route' | 'error-middleware';
  name: string;
  mountPath: string;
  methods: string[];
  isAsync: boolean;
  arity: number;
  handlers?: HandlerDescriptor[];
}

function describeFunctionName(fn: unknown, fallbackName?: string): string {
  if (typeof fn === 'function' && fn.name && fn.name !== '<anonymous>') {
    return fn.name;
  }
  if (fallbackName && fallbackName !== '<anonymous>') {
    return fallbackName;
  }
  return 'anonymous';
}

function formatLayerMountPath(layer: any): string {
  if (!layer || layer.regexp?.fast_slash) return '/';
  if (typeof layer.path === 'string' && layer.path) return layer.path;
  const rawSource = String(layer.regexp?.source || '');
  if (!rawSource) return '/';
  const cleaned = rawSource
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/g, '')
    .replace(/\(\?=\\\/\|\$\)$/g, '')
    .replace(/\$$/, '')
    .replace(/\\\//g, '/');
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

function extractRouteHandlers(route: any): HandlerDescriptor[] {
  const routeStack = Array.isArray(route?.stack) ? route.stack : [];
  return routeStack.map((subLayer: any) => {
    const fn = subLayer?.handle;
    return {
      method: subLayer?.method ? String(subLayer.method).toUpperCase() : 'ALL',
      name: describeFunctionName(fn, subLayer?.name),
      isAsync: fn?.constructor?.name === 'AsyncFunction',
      arity: typeof fn === 'function' ? fn.length : 0,
    };
  });
}

function collectRegisteredRoutes(
  stack: any[],
  prefix = '',
  parentIndex?: number
): CollectedRouteEntry[] {
  const results: CollectedRouteEntry[] = [];
  if (!Array.isArray(stack)) return results;

  stack.forEach((layer: any, idx: number) => {
    const effectiveIndex = parentIndex ?? idx;
    if (layer?.route?.path) {
      const methods = Object.keys(layer.route.methods || {})
        .filter((m) => layer.route.methods[m])
        .map((m) => m.toUpperCase())
        .sort();
      const handlers = extractRouteHandlers(layer.route);
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const p of paths) {
        results.push({
          path: `${prefix}${p}`,
          methods,
          stackIndex: effectiveIndex,
          handlers,
        });
      }
    } else if (layer?.name === 'router' && Array.isArray(layer?.handle?.stack)) {
      const mountPrefix = formatLayerMountPath(layer);
      const nextPrefix = mountPrefix === '/' ? prefix : `${prefix}${mountPrefix}`;
      results.push(...collectRegisteredRoutes(layer.handle.stack, nextPrefix, effectiveIndex));
    }
  });

  return results;
}

function collectMiddlewarePipeline(stack: any[]): MiddlewareLayerInfo[] {
  if (!Array.isArray(stack)) return [];

  return stack.map((layer: any, index: number) => {
    const fn = layer?.handle;
    const arity = typeof fn === 'function' ? fn.length : 0;
    const isAsync = fn?.constructor?.name === 'AsyncFunction';

    if (layer?.route) {
      const pathStr = Array.isArray(layer.route.path)
        ? layer.route.path.join(', ')
        : String(layer.route.path || '/');
      const methods = Object.keys(layer.route.methods || {})
        .filter((m) => layer.route.methods[m])
        .map((m) => m.toUpperCase())
        .sort();
      return {
        index,
        type: 'route',
        name: `route:${pathStr}`,
        mountPath: pathStr,
        methods,
        isAsync: extractRouteHandlers(layer.route).some((h) => h.isAsync),
        arity,
        handlers: extractRouteHandlers(layer.route),
      };
    }

    if (layer?.name === 'router' && Array.isArray(layer?.handle?.stack)) {
      return {
        index,
        type: 'router',
        name: describeFunctionName(fn, layer?.name),
        mountPath: formatLayerMountPath(layer),
        methods: [],
        isAsync: false,
        arity,
      };
    }

    return {
      index,
      type: arity === 4 ? 'error-middleware' : 'middleware',
      name: describeFunctionName(fn, layer?.name),
      mountPath: formatLayerMountPath(layer),
      methods: [],
      isAsync,
      arity,
    };
  });
}

function getSafeEnvironmentState(options: DebugRouteOptions) {
  return {
    NODE_ENV: process.env.NODE_ENV || null,
    VERCEL: Boolean(process.env.VERCEL),
    VERCEL_ENV: process.env.VERCEL_ENV || null,
    VERCEL_REGION: process.env.VERCEL_REGION || null,
    VERCEL_URL: process.env.VERCEL_URL || null,
    AWS_LAMBDA_FUNCTION_NAME: Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME),
    APP_URL: process.env.APP_URL || null,
    SUPABASE_URL: process.env.SUPABASE_URL || null,
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || null,
    SUPABASE_URL_SET: Boolean(process.env.SUPABASE_URL),
    VITE_SUPABASE_URL_SET: Boolean(process.env.VITE_SUPABASE_URL),
    SUPABASE_ANON_KEY_SET: Boolean(process.env.SUPABASE_ANON_KEY),
    VITE_SUPABASE_ANON_KEY_SET: Boolean(process.env.VITE_SUPABASE_ANON_KEY),
    SUPABASE_SERVICE_ROLE_KEY_SET: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    SUPABASE_SERVICE_KEY_SET: Boolean(process.env.SUPABASE_SERVICE_KEY),
    GEMINI_API_KEY_SET: Boolean(process.env.GEMINI_API_KEY),
    GROQ_API_KEY_SET: Boolean(process.env.GROQ_API_KEY),
    OPENAI_API_KEY_SET: Boolean(process.env.OPENAI_API_KEY),
    APP_URL_SET: Boolean(process.env.APP_URL),
    supabaseAnonInitialized: options.supabaseAnonInitialized,
    supabaseAdminInitialized: options.supabaseAdminInitialized,
  };
}

export function createDebugRouter(app: Express, options: DebugRouteOptions): Router {
  const router = express.Router();

  const handleDebugRoutes = function handleDebugRoutes(req: Request, res: Response) {
    const routerStack = (app as any)?._router?.stack || [];
    const rawRoutes = collectRegisteredRoutes(routerStack);
    const routeMap = new Map<
      string,
      {
        methods: Set<string>;
        stackIndices: Set<number>;
        handlers: HandlerDescriptor[];
      }
    >();

    for (const r of rawRoutes) {
      if (!routeMap.has(r.path)) {
        routeMap.set(r.path, {
          methods: new Set<string>(),
          stackIndices: new Set<number>(),
          handlers: [],
        });
      }
      const entry = routeMap.get(r.path)!;
      for (const m of r.methods) {
        entry.methods.add(m);
      }
      entry.stackIndices.add(r.stackIndex);
      entry.handlers.push(...r.handlers);
    }

    const registeredRoutes = Array.from(routeMap.entries())
      .map(([routePath, entry]) => ({
        path: routePath,
        methods: Array.from(entry.methods).sort(),
        stackIndices: Array.from(entry.stackIndices).sort((a, b) => a - b),
        handlers: entry.handlers,
      }))
      .sort((a, b) => a.path.localeCompare(b.path));

    const middlewarePipeline = collectMiddlewarePipeline(routerStack);
    const ordersCreateRoute = registeredRoutes.find(
      (r) => r.path === '/api/orders/create' && r.methods.includes('POST')
    );
    const ordersCreateIndex = ordersCreateRoute?.stackIndices[0] ?? -1;
    const jsonParserIndex = middlewarePipeline.findIndex(
      (m) => m.type === 'middleware' && m.name === 'jsonParser'
    );
    const strictGuardIndex = middlewarePipeline.findIndex(
      (m) => m.type === 'middleware' && m.name === 'orderCreateStrictJsonGuard'
    );
    const apiNotFoundIndex = middlewarePipeline.findIndex(
      (m) => m.type === 'middleware' && m.name === 'handleApiNotFound'
    );
    const apiCatchAllErrIndex = middlewarePipeline.findIndex(
      (m) => m.type === 'error-middleware' && m.name === 'handleApiCatchAllError'
    );

    const envStates = getSafeEnvironmentState(options);
    const diagnosticPayload = {
      ok: true,
      timestamp: new Date().toISOString(),
      runtime: options.isServerlessRuntime ? 'vercel-serverless' : 'express-node',
      requestRouting: {
        method: req.method,
        url: req.url,
        originalUrl: req.originalUrl,
        path: req.path,
        host: req.headers.host || null,
        xForwardedHost: req.headers['x-forwarded-host'] || null,
        xVercelOriginalUrl: req.headers['x-vercel-original-url'] || null,
        xMatchedPath: req.headers['x-matched-path'] || null,
        xInvokePath: req.headers['x-invoke-path'] || null,
      },
      hasOrdersCreatePostRoute: Boolean(ordersCreateRoute),
      ordersCreateDiagnostics: {
        registered: Boolean(ordersCreateRoute),
        methods: ordersCreateRoute ? [...ordersCreateRoute.methods] : [],
        routeLayerIndex: ordersCreateIndex,
        handlers: ordersCreateRoute ? ordersCreateRoute.handlers.map((h) => ({ ...h })) : [],
        strictJsonGuardBeforeRoute:
          strictGuardIndex !== -1 && (ordersCreateIndex === -1 || strictGuardIndex < ordersCreateIndex),
        jsonParserBeforeRoute:
          jsonParserIndex !== -1 && (ordersCreateIndex === -1 || jsonParserIndex < ordersCreateIndex),
        apiNotFoundAfterRoute:
          apiNotFoundIndex !== -1 && ordersCreateIndex !== -1 && apiNotFoundIndex > ordersCreateIndex,
        jsonErrorHandlerAfterRoute:
          apiCatchAllErrIndex !== -1 && ordersCreateIndex !== -1 && apiCatchAllErrIndex > ordersCreateIndex,
        supabaseAdminConfigured: options.supabaseAdminInitialized,
        expectedVercelEntrypoints: [
          '/api/orders/create',
          '/api/router?__vercel_path=orders/create',
          '/api/debug-routes',
          '/api/health',
        ],
      },
      routeCount: registeredRoutes.length,
      registeredRoutes,
      middlewareCount: middlewarePipeline.length,
      middlewarePipeline,
      environment: envStates,
      envStates: { ...envStates },
    };

    const serialized = options.serializeJson
      ? options.serializeJson(diagnosticPayload)
      : JSON.stringify(diagnosticPayload);

    console.info('[DEBUG_ROUTES][GET /api/debug-routes]', serialized);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(serialized);
  };

  if (options.middleware) {
    router.get('/api/debug-routes', options.middleware, handleDebugRoutes);
  } else {
    router.get('/api/debug-routes', handleDebugRoutes);
  }

  return router;
}

export function registerDebugRoutes(app: Express, options: DebugRouteOptions): void {
  app.use(createDebugRouter(app, options));
}
