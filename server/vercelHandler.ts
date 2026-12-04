import type { IncomingMessage, ServerResponse } from 'http';
import { buildJsonErrorPayload, getApiApp, safeJsonStringify } from './createApiApp.js';

export type VercelNodeRequest = IncomingMessage & {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
  url?: string;
};

function extractSegments(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .flatMap((v) => String(v || '').split('/'))
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return value
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function readHeaderString(req: VercelNodeRequest, name: string): string {
  const val = req.headers?.[name];
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

function safeParseUrl(raw: string): URL | null {
  try {
    return new URL(raw, 'http://localhost');
  } catch {
    return null;
  }
}

function writeJsonResponse(res: ServerResponse, statusCode: number, payload: unknown) {
  if (res.writableEnded) return;
  if (!res.headersSent) {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
  }
  const serialized = safeJsonStringify(payload);
  res.end(serialized, 'utf8');
}

export default function handleVercelApiRequest(
  req: VercelNodeRequest,
  res: ServerResponse,
  forcedApiPath?: string
) {
  try {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
    }

    const rawUrl = typeof req.url === 'string' && req.url.trim() ? req.url : '/api';
    const parsed = safeParseUrl(rawUrl) || new URL('/api', 'http://localhost');

    const queryVercelPath = extractSegments(req.query?.__vercel_path);
    const urlVercelPath = extractSegments(parsed.searchParams.getAll('__vercel_path'));
    const pathParts = queryVercelPath.length > 0 ? queryVercelPath : urlVercelPath;

    const queryRoute = extractSegments(req.query?.route);
    const urlRoute = extractSegments(parsed.searchParams.getAll('route'));
    const routeParts = queryRoute.length > 0 ? queryRoute : urlRoute;

    parsed.searchParams.delete('__vercel_path');
    parsed.searchParams.delete('route');

    let resolvedPathname = parsed.pathname || '/api';

    if (forcedApiPath) {
      resolvedPathname = forcedApiPath.startsWith('/api')
        ? forcedApiPath
        : `/api/${forcedApiPath.replace(/^\/+/, '')}`;
    } else {
      const chosenParts = pathParts.length > 0 ? pathParts : routeParts;
      if (chosenParts.length > 0) {
        const deduped = chosenParts[0] === 'api' ? chosenParts.slice(1) : chosenParts;
        resolvedPathname = deduped.length > 0 ? `/api/${deduped.join('/')}` : '/api';
      } else if (
        resolvedPathname === '/api/router' ||
        resolvedPathname === '/api/index' ||
        resolvedPathname === '/api/[...route]' ||
        resolvedPathname === '/index' ||
        resolvedPathname === '/'
      ) {
        const headerUrl =
          readHeaderString(req, 'x-vercel-original-url') ||
          readHeaderString(req, 'x-invoke-path') ||
          readHeaderString(req, 'x-matched-path');

        const headerParsed = headerUrl ? safeParseUrl(headerUrl) : null;
        if (headerParsed) {
          const hp = headerParsed.pathname || '';
          if (
            hp.startsWith('/api') &&
            hp !== '/api/router' &&
            hp !== '/api/index' &&
            hp !== '/api/[...route]'
          ) {
            resolvedPathname = hp;
          } else {
            resolvedPathname = '/api';
          }
        } else {
          resolvedPathname = '/api';
        }
      } else if (!resolvedPathname.startsWith('/api')) {
        resolvedPathname = `/api${resolvedPathname.startsWith('/') ? resolvedPathname : `/${resolvedPathname}`}`;
      }
    }

    const cleanSearch = parsed.searchParams.toString();
    const nextUrl = `${resolvedPathname}${cleanSearch ? `?${cleanSearch}` : ''}`;
    req.url = nextUrl;
    (req as any).originalUrl = nextUrl;

    const app = getApiApp();
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      res.once('finish', done);
      res.once('close', done);

      try {
        // Custom 3rd done callback prevents Express finalhandler from ever emitting HTML/text errors
        (app as any)(req, res, (err?: any) => {
          if (res.writableEnded) {
            done();
            return;
          }
          if (err) {
            console.error('[VERCEL_HANDLER_EXPRESS_FALLTHROUGH_ERROR]', {
              method: req.method,
              path: nextUrl,
              message: err?.message || 'Unknown Express error',
            });
            const { status, payload } = buildJsonErrorPayload(err, 'VERCEL_UNHANDLED_API_ERROR');
            writeJsonResponse(res, status, payload);
            done();
            return;
          }
          writeJsonResponse(res, 404, {
            success: false,
            code: 'API_NOT_FOUND',
            error: 'API endpoint not found.',
            method: req.method,
            path: nextUrl,
          });
          done();
        });
      } catch (invokeErr: any) {
        console.error('[VERCEL_HANDLER_EXPRESS_INVOKE_ERROR]', {
          method: req.method,
          path: nextUrl,
          message: invokeErr?.message || 'Unknown Express invoke error',
        });
        const { status, payload } = buildJsonErrorPayload(invokeErr, 'VERCEL_HANDLER_ERROR');
        writeJsonResponse(res, status, payload);
        done();
      }
    });
  } catch (err: any) {
    console.error('[VERCEL_HANDLER_FATAL_ERROR]', {
      message: err?.message || 'Unknown fatal handler error',
    });
    const { status, payload } = buildJsonErrorPayload(err, 'VERCEL_HANDLER_ERROR');
    writeJsonResponse(res, status, payload);
    return Promise.resolve();
  }
}
