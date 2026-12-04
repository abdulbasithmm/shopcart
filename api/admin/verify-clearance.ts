import type { IncomingMessage, ServerResponse } from 'http';
import { verifySupabaseBearerHeader } from '../../server/adminAuth.js';

function sendJson(res: ServerResponse, statusCode: number, body: Record<string, unknown>) {
  if (res.writableEnded) return;
  if (!res.headersSent) {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
  res.end(JSON.stringify(body), 'utf8');
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.setHeader('Cache-Control', 'no-store');
      res.end();
      return;
    }

    if (req.method !== 'GET') {
      return sendJson(res, 405, {
        authorized: false,
        code: 'METHOD_NOT_ALLOWED',
        error: 'Only GET is supported for /api/admin/verify-clearance.',
      });
    }

    const verification = await verifySupabaseBearerHeader(req.headers?.authorization);

    if (verification.errorStatus) {
      return sendJson(res, verification.errorStatus, {
        authorized: false,
        code: verification.errorCode || 'VERIFICATION_FAILED',
        error: verification.errorMessage || 'Authentication verification failed.',
      });
    }

    const normalizedRole = String(verification.profile?.role || '').trim().toLowerCase();
    if (normalizedRole !== 'admin') {
      return sendJson(res, 403, {
        authorized: false,
        code: 'ADMIN_ROLE_REQUIRED',
        role: normalizedRole || 'customer',
        error: 'Forbidden: Only authenticated administrator accounts may access administrative endpoints.',
      });
    }

    return sendJson(res, 200, {
      authorized: true,
      role: 'admin',
      userId: verification.user.id,
      email: verification.user.email || verification.profile?.email || null,
      name: verification.profile?.full_name || null,
      verifiedVia: verification.verificationSource || 'user_rls',
      verifiedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('[API_ADMIN_VERIFY_CLEARANCE] Unhandled error:', {
      message: err?.message || 'Unknown error',
    });
    return sendJson(res, 500, {
      authorized: false,
      code: 'INTERNAL_VERIFICATION_ERROR',
      error: 'Internal server error while verifying administrative clearance.',
    });
  }
}
