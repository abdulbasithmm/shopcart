// Server-side Groq API client (automatic backup provider for Shopcart AI).
// Strictly server-only — never imported into frontend bundles.
// Reads GROQ_API_KEY and optional model overrides exclusively from process.env.
// Uses official Groq OpenAI-compatible REST endpoints (https://api.groq.com/openai/v1).

import { getValidatedGroqEnv } from './aiEnvConfig.js';

const GROQ_API_BASE = 'https://api.groq.com/openai/v1';

export type GroqErrorReason =
  | 'not_configured'
  | 'invalid_key'
  | 'model_unavailable'
  | 'invalid_request'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'server_error'
  | 'timeout'
  | 'api_error';

export interface GroqDiagnosticSnapshot {
  status: number | null;
  code: string | null;
  reason: GroqErrorReason | null;
  requestId: string | null;
  model: string | null;
  checkedAt: string | null;
}

export interface GroqConfig {
  apiKey: string;
  chatModel: string;
  fallbackModel: string;
  visionModel: string;
  sttModel: string;
  maxTokens: number;
}

export interface GroqRuntimeState {
  configured: boolean;
  available: boolean;
  unavailableReason: GroqErrorReason | null;
  noticeMessage: string | null;
  lastDiagnostic: GroqDiagnosticSnapshot | null;
}

export class GroqApiError extends Error {
  status: number;
  code: string;
  reason: GroqErrorReason;
  requestId: string | null;
  model: string | null;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      reason: GroqErrorReason;
      requestId?: string | null;
      model?: string | null;
    }
  ) {
    super(message);
    this.name = 'GroqApiError';
    this.status = options.status;
    this.code = options.code || '';
    this.reason = options.reason;
    this.requestId = options.requestId || null;
    this.model = options.model || null;
  }
}

export type GroqContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface GroqChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | GroqContentPart[];
}

let groqCooldown: {
  apiKeyFingerprint: string;
  reason: 'quota_exhausted' | 'invalid_key';
  retryAfter: number;
} | null = null;

let lastDiagnostic: GroqDiagnosticSnapshot | null = null;

function getKeyFingerprint(apiKey: string): string {
  if (!apiKey) return '';
  return `${apiKey.slice(0, 6)}:${apiKey.length}:${apiKey.slice(-4)}`;
}

function redactSecrets(text: string): string {
  return String(text || '')
    .replace(/gsk_[a-zA-Z0-9_-]{12,}/g, 'gsk_[REDACTED]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]');
}

export function getGroqConfig(): GroqConfig {
  const env = getValidatedGroqEnv();
  return {
    apiKey: env.apiKey,
    chatModel: env.chatModel,
    fallbackModel: env.fallbackModel,
    visionModel: env.visionModel,
    sttModel: env.sttModel,
    maxTokens: env.maxTokens,
  };
}

function classifyGroqError(status: number, apiMessage: string, apiCode: string): GroqErrorReason {
  const combined = `${apiCode} ${apiMessage}`.toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    combined.includes('invalid_api_key') ||
    combined.includes('unauthorized')
  ) {
    return 'invalid_key';
  }
  if (
    status === 402 ||
    combined.includes('insufficient_quota') ||
    combined.includes('spend limit') ||
    combined.includes('billing')
  ) {
    return 'quota_exhausted';
  }
  if (status === 429 || combined.includes('rate_limit_exceeded')) {
    return combined.includes('tokens per day') || combined.includes('requests per day')
      ? 'quota_exhausted'
      : 'rate_limited';
  }
  if (
    status === 404 ||
    combined.includes('model_not_found') ||
    combined.includes('model_decommissioned') ||
    combined.includes('does not exist')
  ) {
    return 'model_unavailable';
  }
  if (status === 400) {
    return 'invalid_request';
  }
  if (status >= 500) {
    return 'server_error';
  }
  return 'api_error';
}

function recordDiagnostic(snapshot: GroqDiagnosticSnapshot) {
  lastDiagnostic = snapshot;
}

function recordFailure(
  apiKey: string,
  endpointTag: string,
  model: string,
  status: number,
  code: string,
  reason: GroqErrorReason,
  requestId: string | null,
  retryAfterSec?: number
) {
  recordDiagnostic({
    status,
    code: code || null,
    reason,
    requestId,
    model,
    checkedAt: new Date().toISOString(),
  });

  const isVoiceEndpoint = endpointTag === 'transcribe';
  if (reason === 'invalid_key' || (reason === 'quota_exhausted' && !isVoiceEndpoint)) {
    const fp = getKeyFingerprint(apiKey);
    const ttlMs =
      reason === 'quota_exhausted'
        ? Math.max(30_000, Math.min(180_000, (retryAfterSec || 60) * 1000))
        : 3 * 60_000;
    groqCooldown = {
      apiKeyFingerprint: fp,
      reason,
      retryAfter: Date.now() + ttlMs,
    };
  }

  console.info(
    `[groq] endpoint=${endpointTag} model=${model} status=${status} code=${
      code || 'none'
    } reason=${reason} requestId=${requestId || 'n/a'}`
  );
}

export function clearGroqCooldown() {
  groqCooldown = null;
}

export function getGroqRuntimeState(): GroqRuntimeState {
  const cfg = getGroqConfig();
  if (!cfg.apiKey) {
    return {
      configured: false,
      available: false,
      unavailableReason: 'not_configured',
      noticeMessage: 'Optional GROQ_API_KEY is not configured on the server.',
      lastDiagnostic,
    };
  }

  const fp = getKeyFingerprint(cfg.apiKey);
  if (groqCooldown && groqCooldown.apiKeyFingerprint === fp) {
    if (Date.now() < groqCooldown.retryAfter) {
      return {
        configured: true,
        available: false,
        unavailableReason: groqCooldown.reason,
        noticeMessage:
          groqCooldown.reason === 'quota_exhausted'
            ? 'Groq API rate or daily limit was recently reached (free tiers have usage limits).'
            : 'Groq API key authentication failed (401/403). Please verify GROQ_API_KEY on the server.',
        lastDiagnostic,
      };
    }
    groqCooldown = null;
  }

  return {
    configured: true,
    available: true,
    unavailableReason: null,
    noticeMessage: null,
    lastDiagnostic,
  };
}

async function invokeGroqChatEndpoint(options: {
  apiKey: string;
  endpointTag: string;
  model: string;
  messages: GroqChatMessage[];
  maxTokens: number;
  temperature: number;
  jsonMode?: boolean;
  timeoutMs: number;
}): Promise<{ text: string; model: string; totalTokens?: number; requestId: string | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const body: Record<string, unknown> = {
      model: options.model,
      messages: options.messages,
      max_tokens: options.maxTokens,
      temperature: options.temperature,
    };
    if (options.jsonMode) {
      body.response_format = { type: 'json_object' };
    }

    const response = await fetch(`${GROQ_API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const requestId = response.headers.get('x-request-id');
    const retryAfterHeader = Number.parseInt(String(response.headers.get('retry-after') || ''), 10);
    const data: any = await response.json().catch(() => ({}));

    if (!response.ok) {
      const apiErr = redactSecrets(
        String(data?.error?.message || `Groq API returned HTTP ${response.status}`)
      );
      const apiCode = String(data?.error?.code || data?.error?.type || '');
      const reason = classifyGroqError(response.status, apiErr, apiCode);
      recordFailure(
        options.apiKey,
        options.endpointTag,
        options.model,
        response.status,
        apiCode,
        reason,
        requestId,
        Number.isFinite(retryAfterHeader) ? retryAfterHeader : undefined
      );
      throw new GroqApiError(apiErr, {
        status: response.status,
        code: apiCode,
        reason,
        requestId,
        model: options.model,
      });
    }

    const text = String(data?.choices?.[0]?.message?.content || '').trim();
    const actualModel = String(data?.model || options.model);
    const totalTokens = Number(data?.usage?.total_tokens || 0) || undefined;

    recordDiagnostic({
      status: response.status,
      code: null,
      reason: null,
      requestId,
      model: actualModel,
      checkedAt: new Date().toISOString(),
    });

    console.info(
      `[groq] endpoint=${options.endpointTag} model=${actualModel} status=200 tokens=${
        totalTokens ?? 'n/a'
      } requestId=${requestId || 'n/a'}`
    );

    return { text, model: actualModel, totalTokens, requestId };
  } catch (err: any) {
    if (err instanceof GroqApiError) throw err;
    const isTimeout = err?.name === 'AbortError';
    const reason: GroqErrorReason = isTimeout ? 'timeout' : 'api_error';
    recordFailure(
      options.apiKey,
      options.endpointTag,
      options.model,
      isTimeout ? 408 : 503,
      err?.name || '',
      reason,
      null
    );
    throw new GroqApiError(isTimeout ? 'Groq API request timed out.' : 'Groq API network error.', {
      status: isTimeout ? 408 : 503,
      code: err?.name || '',
      reason,
      model: options.model,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function callGroqChat(options: {
  endpointTag: string;
  messages: GroqChatMessage[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; model: string; totalTokens?: number; requestId: string | null }> {
  const cfg = getGroqConfig();
  const runtime = getGroqRuntimeState();
  if (!cfg.apiKey) {
    throw new GroqApiError('GROQ_NOT_CONFIGURED', { status: 0, reason: 'not_configured' });
  }
  if (!runtime.available && runtime.unavailableReason && runtime.unavailableReason !== 'not_configured') {
    throw new GroqApiError(runtime.noticeMessage || 'Groq unavailable', {
      status: runtime.unavailableReason === 'quota_exhausted' ? 429 : 401,
      reason: runtime.unavailableReason,
      model: cfg.chatModel,
    });
  }

  const primaryModel = options.model || cfg.chatModel;
  const safeMaxTokens = Math.max(
    120,
    Math.min(2048, Number(options.maxTokens ?? cfg.maxTokens) || cfg.maxTokens)
  );
  const temperature = typeof options.temperature === 'number' ? options.temperature : 0.4;
  const timeoutMs = options.timeoutMs ?? 22_000;

  try {
    return await invokeGroqChatEndpoint({
      apiKey: cfg.apiKey,
      endpointTag: options.endpointTag,
      model: primaryModel,
      messages: options.messages,
      maxTokens: safeMaxTokens,
      temperature,
      jsonMode: options.jsonMode,
      timeoutMs,
    });
  } catch (err) {
    // Only fallback to secondary Groq text model if primary model is 404/decommissioned or temporary 5xx
    // AND the request is text-only (never route multimodal vision payloads to text-only fallback models).
    const isMultimodal = options.messages.some((m) => Array.isArray(m.content));
    if (
      !isMultimodal &&
      err instanceof GroqApiError &&
      (err.reason === 'model_unavailable' || err.reason === 'server_error') &&
      cfg.fallbackModel &&
      cfg.fallbackModel !== primaryModel
    ) {
      console.info(
        `[groq] endpoint=${options.endpointTag} model=${primaryModel} returned ${err.reason}; trying fallback model ${cfg.fallbackModel}`
      );
      return await invokeGroqChatEndpoint({
        apiKey: cfg.apiKey,
        endpointTag: options.endpointTag,
        model: cfg.fallbackModel,
        messages: options.messages,
        maxTokens: safeMaxTokens,
        temperature,
        jsonMode: options.jsonMode,
        timeoutMs,
      });
    }
    throw err;
  }
}

export async function callGroqTranscribe(options: {
  audioBuffer: Buffer;
  mimeType: string;
  fileName: string;
  language?: string;
}): Promise<{ text: string; model: string; requestId: string | null }> {
  const cfg = getGroqConfig();
  const runtime = getGroqRuntimeState();
  if (!cfg.apiKey || !cfg.sttModel) {
    throw new GroqApiError('GROQ_STT_NOT_CONFIGURED', { status: 0, reason: 'not_configured' });
  }
  if (!runtime.available && runtime.unavailableReason && runtime.unavailableReason !== 'not_configured') {
    throw new GroqApiError(runtime.noticeMessage || 'Groq unavailable', {
      status: runtime.unavailableReason === 'quota_exhausted' ? 429 : 401,
      reason: runtime.unavailableReason,
      model: cfg.sttModel,
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 28_000);

  try {
    const formData = new FormData();
    const audioBytes = new Uint8Array(options.audioBuffer);
    const blob = new Blob([audioBytes], { type: options.mimeType });
    formData.append('file', blob, options.fileName);
    formData.append('model', cfg.sttModel);
    if (options.language && /^[a-z]{2}$/i.test(options.language.trim())) {
      formData.append('language', options.language.trim().toLowerCase());
    }

    const response = await fetch(`${GROQ_API_BASE}/audio/transcriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: formData,
      signal: controller.signal,
    });

    const requestId = response.headers.get('x-request-id');
    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiErr = redactSecrets(
        String(data?.error?.message || `Groq transcription failed (HTTP ${response.status})`)
      );
      const apiCode = String(data?.error?.code || data?.error?.type || '');
      const reason = classifyGroqError(response.status, apiErr, apiCode);
      recordFailure(cfg.apiKey, 'transcribe', cfg.sttModel, response.status, apiCode, reason, requestId);
      throw new GroqApiError(apiErr, {
        status: response.status,
        code: apiCode,
        reason,
        requestId,
        model: cfg.sttModel,
      });
    }

    const text = String(data?.text || '').trim();
    console.info(
      `[groq] endpoint=transcribe model=${cfg.sttModel} status=200 bytes=${options.audioBuffer.length} chars=${text.length} requestId=${requestId || 'n/a'}`
    );
    return { text, model: cfg.sttModel, requestId };
  } catch (err: any) {
    if (err instanceof GroqApiError) throw err;
    const isTimeout = err?.name === 'AbortError';
    throw new GroqApiError(
      isTimeout ? 'Groq transcription timed out.' : 'Groq transcription network error.',
      { status: isTimeout ? 408 : 503, reason: isTimeout ? 'timeout' : 'api_error', model: cfg.sttModel }
    );
  } finally {
    clearTimeout(timeout);
  }
}
