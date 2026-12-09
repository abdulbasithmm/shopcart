// Server-side OpenAI API client (strictly server-only — never imported into frontend bundles).
// Reads OPENAI_API_KEY and optional model/voice settings exclusively from process.env.
// Uses the official OpenAI Responses API (/v1/responses) with automatic fallback model handling,
// clean error classification, and redacted diagnostic logging.

import { getValidatedOpenAiEnv } from './aiEnvConfig.js';

const OPENAI_API_BASE = 'https://api.openai.com/v1';

export interface OpenAiConfig {
  apiKey: string;
  chatModel: string;
  fallbackModel: string;
  visionModel: string;
  sttModel: string;
  ttsModel: string;
  ttsVoice: string;
  maxTokens: number;
}

export type OpenAiErrorReason =
  | 'not_configured'
  | 'invalid_key'
  | 'model_unavailable'
  | 'invalid_request'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'server_error'
  | 'timeout'
  | 'api_error';

export interface OpenAiDiagnosticSnapshot {
  status: number | null;
  code: string | null;
  reason: OpenAiErrorReason | null;
  requestId: string | null;
  model: string | null;
  checkedAt: string | null;
}

export interface OpenAiRuntimeState {
  configured: boolean;
  available: boolean;
  unavailableReason: OpenAiErrorReason | null;
  noticeMessage: string | null;
  lastDiagnostic: OpenAiDiagnosticSnapshot | null;
}

export class OpenAiApiError extends Error {
  status: number;
  code: string;
  reason: OpenAiErrorReason;
  requestId: string | null;
  model: string | null;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      reason: OpenAiErrorReason;
      requestId?: string | null;
      model?: string | null;
    }
  ) {
    super(message);
    this.name = 'OpenAiApiError';
    this.status = options.status;
    this.code = options.code || '';
    this.reason = options.reason;
    this.requestId = options.requestId || null;
    this.model = options.model || null;
  }
}

const ALLOWED_TTS_VOICES = new Set([
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'fable',
  'nova',
  'onyx',
  'sage',
  'shimmer',
  'verse',
]);

// Runtime circuit-breaker cooldown for persistent credential / billing failures
let openAiCooldown: {
  apiKeyFingerprint: string;
  reason: 'quota_exhausted' | 'invalid_key';
  retryAfter: number;
} | null = null;

let lastDiagnostic: OpenAiDiagnosticSnapshot | null = null;

function getKeyFingerprint(apiKey: string): string {
  if (!apiKey) return '';
  return `${apiKey.slice(0, 6)}:${apiKey.length}:${apiKey.slice(-4)}`;
}

function redactSecrets(text: string): string {
  return String(text || '')
    .replace(/sk-[a-zA-Z0-9_-]{12,}/g, 'sk-[REDACTED]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]');
}

function classifyOpenAiError(status: number, apiMessage: string, apiCode: string): OpenAiErrorReason {
  const combined = `${apiCode} ${apiMessage}`.toLowerCase();
  if (
    status === 402 ||
    combined.includes('insufficient_quota') ||
    combined.includes('no credits remaining') ||
    combined.includes('exceeded your current quota') ||
    combined.includes('add credits') ||
    combined.includes('billing')
  ) {
    return 'quota_exhausted';
  }
  if (
    status === 401 ||
    combined.includes('invalid_api_key') ||
    combined.includes('incorrect api key')
  ) {
    return 'invalid_key';
  }
  if (
    status === 404 ||
    combined.includes('model_not_found') ||
    combined.includes('does not exist') ||
    combined.includes('not have access to model')
  ) {
    return 'model_unavailable';
  }
  if (status === 400) {
    return 'invalid_request';
  }
  if (status === 429) {
    return 'rate_limited';
  }
  if (status >= 500) {
    return 'server_error';
  }
  return 'api_error';
}

function recordDiagnostic(snapshot: OpenAiDiagnosticSnapshot) {
  lastDiagnostic = snapshot;
}

function recordCooldownIfApplicable(
  apiKey: string,
  reason: OpenAiErrorReason,
  endpointTag: string,
  status: number,
  code: string,
  requestId: string | null,
  model: string | null
) {
  recordDiagnostic({
    status,
    code: code || null,
    reason,
    requestId,
    model,
    checkedAt: new Date().toISOString(),
  });

  if (reason !== 'quota_exhausted' && reason !== 'invalid_key') return;
  const fingerprint = getKeyFingerprint(apiKey);
  const ttlMs = reason === 'quota_exhausted' ? 2 * 60_000 : 5 * 60_000;
  const alreadyCoolingDown =
    openAiCooldown &&
    openAiCooldown.apiKeyFingerprint === fingerprint &&
    openAiCooldown.reason === reason &&
    Date.now() < openAiCooldown.retryAfter;

  openAiCooldown = {
    apiKeyFingerprint: fingerprint,
    reason,
    retryAfter: Date.now() + ttlMs,
  };

  if (!alreadyCoolingDown) {
    console.info(
      `[openai] endpoint=${endpointTag} status=${status} code=${code || 'none'} reason=${reason} model=${
        model || 'n/a'
      } requestId=${requestId || 'n/a'} (cooldown ${Math.round(ttlMs / 1000)}s)`
    );
  }
}

export function clearOpenAiCooldown() {
  openAiCooldown = null;
}

export function getOpenAiConfig(): OpenAiConfig {
  const env = getValidatedOpenAiEnv();
  return {
    apiKey: env.apiKey,
    chatModel: env.chatModel,
    fallbackModel: env.fallbackModel,
    visionModel: env.visionModel,
    sttModel: env.sttModel,
    ttsModel: env.ttsModel,
    ttsVoice: env.ttsVoice,
    maxTokens: env.maxTokens,
  };
}

export function isOpenAiConfigured(): boolean {
  return Boolean(getOpenAiConfig().apiKey);
}

export function getOpenAiRuntimeState(): OpenAiRuntimeState {
  const cfg = getOpenAiConfig();
  if (!cfg.apiKey) {
    return {
      configured: false,
      available: false,
      unavailableReason: 'not_configured',
      noticeMessage:
        'Optional OpenAI provider is not enabled. Shopcart uses Gemini as primary AI with Groq and free catalog fallback.',
      lastDiagnostic,
    };
  }

  const fingerprint = getKeyFingerprint(cfg.apiKey);
  if (openAiCooldown && openAiCooldown.apiKeyFingerprint === fingerprint) {
    if (Date.now() < openAiCooldown.retryAfter) {
      if (openAiCooldown.reason === 'quota_exhausted') {
        return {
          configured: true,
          available: false,
          unavailableReason: 'quota_exhausted',
          noticeMessage:
            'OpenAI API credits are exhausted on the configured account. Add billing credits in OpenAI Platform to re-enable live conversational AI, voice, and vision.',
          lastDiagnostic,
        };
      }
      return {
        configured: true,
        available: false,
        unavailableReason: 'invalid_key',
        noticeMessage:
          'The configured OPENAI_API_KEY was rejected by OpenAI (401 Unauthorized). Please verify the server secret.',
        lastDiagnostic,
      };
    }
    openAiCooldown = null;
  }

  return {
    configured: true,
    available: true,
    unavailableReason: null,
    noticeMessage: null,
    lastDiagnostic,
  };
}

export function formatSafeOpenAiError(err?: unknown): {
  reason: OpenAiErrorReason;
  message: string;
} {
  const state = getOpenAiRuntimeState();
  if (!state.configured) {
    return {
      reason: 'not_configured',
      message:
        'Optional OpenAI provider is not enabled. Shopcart uses Gemini as primary AI with Groq and free catalog fallback.',
    };
  }
  if (err instanceof OpenAiApiError) {
    switch (err.reason) {
      case 'quota_exhausted':
        return {
          reason: 'quota_exhausted',
          message:
            'OpenAI API credits are exhausted on the configured account (no remaining billing credits). Add credits at platform.openai.com/settings/organization/billing to resume live AI.',
        };
      case 'invalid_key':
        return {
          reason: 'invalid_key',
          message:
            'The configured OpenAI API key is invalid or unauthorized (401). Please update OPENAI_API_KEY on the server.',
        };
      case 'model_unavailable':
        return {
          reason: 'model_unavailable',
          message:
            'The configured OpenAI model is unavailable for this API project (404). Update OPENAI_MODEL or OPENAI_FALLBACK_MODEL.',
        };
      case 'invalid_request':
        return {
          reason: 'invalid_request',
          message: 'OpenAI rejected the request payload (400). Please try phrasing your message differently.',
        };
      case 'rate_limited':
        return {
          reason: 'rate_limited',
          message: 'OpenAI rate limit reached momentarily (429). Please wait a few seconds and try again.',
        };
      case 'timeout':
        return {
          reason: 'timeout',
          message: 'The OpenAI request timed out. Please try again.',
        };
      case 'server_error':
        return {
          reason: 'server_error',
          message: 'OpenAI servers are temporarily experiencing issues (5xx). Please try again shortly.',
        };
      default:
        return {
          reason: 'api_error',
          message: 'OpenAI is temporarily unavailable. Please try again shortly.',
        };
    }
  }
  if (!state.available && state.unavailableReason && state.noticeMessage) {
    return { reason: state.unavailableReason, message: state.noticeMessage };
  }
  return {
    reason: 'api_error',
    message: 'OpenAI is temporarily unavailable. Please try again shortly.',
  };
}

export function formatOpenAiFallbackNotice(err?: unknown): string {
  return formatSafeOpenAiError(err).message;
}

// Per-IP sliding-window rate limiter to protect OpenAI quota & server stability
const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkAiRateLimit(
  bucketKey: string,
  limitPerMinute = 20
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowMs = 60_000;
  const current = aiRateBuckets.get(bucketKey);

  if (!current || now >= current.resetAt) {
    if (aiRateBuckets.size > 4000) {
      for (const [k, v] of aiRateBuckets.entries()) {
        if (now >= v.resetAt) aiRateBuckets.delete(k);
      }
    }
    aiRateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (current.count >= limitPerMinute) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export type OpenAiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } };

export interface OpenAiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | OpenAiContentPart[];
}

function extractResponsesOutputText(data: any): string {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  if (Array.isArray(data?.output)) {
    const chunks: string[] = [];
    for (const item of data.output) {
      if (item?.type === 'message' && Array.isArray(item?.content)) {
        for (const part of item.content) {
          if (
            (part?.type === 'output_text' || part?.type === 'text') &&
            typeof part?.text === 'string'
          ) {
            chunks.push(part.text);
          }
        }
      }
    }
    return chunks.join('\n').trim();
  }
  return '';
}

function buildResponsesInput(messages: OpenAiChatMessage[]): {
  instructions?: string;
  input: Array<{ role: 'user' | 'assistant'; content: any }>;
} {
  const systemParts: string[] = [];
  const input: Array<{ role: 'user' | 'assistant'; content: any }> = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      if (typeof msg.content === 'string') {
        systemParts.push(msg.content);
      } else {
        systemParts.push(
          msg.content
            .map((p) => (p.type === 'text' ? p.text : ''))
            .filter(Boolean)
            .join('\n')
        );
      }
      continue;
    }

    if (typeof msg.content === 'string') {
      input.push({
        role: msg.role,
        content: msg.content,
      });
    } else {
      const converted = msg.content.map((part) => {
        if (part.type === 'image_url') {
          return {
            type: 'input_image',
            image_url: part.image_url.url,
            detail: part.image_url.detail || 'low',
          };
        }
        return {
          type: msg.role === 'assistant' ? 'output_text' : 'input_text',
          text: part.text,
        };
      });
      input.push({
        role: msg.role,
        content: converted,
      });
    }
  }

  return {
    instructions: systemParts.length > 0 ? systemParts.join('\n\n') : undefined,
    input,
  };
}

async function invokeResponsesEndpoint(options: {
  apiKey: string;
  endpointTag: string;
  model: string;
  messages: OpenAiChatMessage[];
  maxTokens: number;
  temperature: number;
  jsonMode?: boolean;
  timeoutMs: number;
}): Promise<{ text: string; model: string; totalTokens?: number; requestId: string | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const { instructions, input } = buildResponsesInput(options.messages);
    const body: Record<string, unknown> = {
      model: options.model,
      input,
      max_output_tokens: options.maxTokens,
      temperature: options.temperature,
    };
    if (instructions) {
      body.instructions = instructions;
    }
    if (options.jsonMode) {
      body.text = { format: { type: 'json_object' } };
    }

    const response = await fetch(`${OPENAI_API_BASE}/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const requestId = response.headers.get('x-request-id');
    const data: any = await response.json().catch(() => ({}));

    if (!response.ok) {
      const apiErr = redactSecrets(
        String(data?.error?.message || `OpenAI Responses API returned HTTP ${response.status}`)
      );
      const apiCode = String(data?.error?.code || data?.error?.type || '');
      const reason = classifyOpenAiError(response.status, apiErr, apiCode);
      recordCooldownIfApplicable(
        options.apiKey,
        reason,
        options.endpointTag,
        response.status,
        apiCode,
        requestId,
        options.model
      );
      if (reason !== 'quota_exhausted' && reason !== 'invalid_key') {
        console.info(
          `[openai] endpoint=${options.endpointTag} api=responses model=${options.model} status=${response.status} code=${
            apiCode || 'none'
          } reason=${reason} requestId=${requestId || 'n/a'}`
        );
      }
      throw new OpenAiApiError(apiErr, {
        status: response.status,
        code: apiCode,
        reason,
        requestId,
        model: options.model,
      });
    }

    const text = extractResponsesOutputText(data);
    const actualModel = String(data?.model || options.model);
    const totalTokens =
      Number(data?.usage?.total_tokens || 0) ||
      Number((data?.usage?.input_tokens || 0) + (data?.usage?.output_tokens || 0)) ||
      undefined;

    recordDiagnostic({
      status: response.status,
      code: null,
      reason: null,
      requestId,
      model: actualModel,
      checkedAt: new Date().toISOString(),
    });

    console.info(
      `[openai] endpoint=${options.endpointTag} api=responses model=${actualModel} tokens=${
        totalTokens ?? 'n/a'
      } requestId=${requestId || 'n/a'}`
    );

    return { text, model: actualModel, totalTokens, requestId };
  } catch (err: any) {
    if (err instanceof OpenAiApiError) throw err;
    const isTimeout = err?.name === 'AbortError';
    const reason: OpenAiErrorReason = isTimeout ? 'timeout' : 'api_error';
    recordDiagnostic({
      status: isTimeout ? 408 : 0,
      code: err?.name || null,
      reason,
      requestId: null,
      model: options.model,
      checkedAt: new Date().toISOString(),
    });
    console.info(
      `[openai] endpoint=${options.endpointTag} api=responses model=${options.model} reason=${reason}`
    );
    throw new OpenAiApiError(
      isTimeout ? 'OpenAI API request timed out.' : 'OpenAI API network error.',
      { status: isTimeout ? 408 : 503, code: err?.name || '', reason, model: options.model }
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function callOpenAiChat(options: {
  endpointTag: string;
  messages: OpenAiChatMessage[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; model: string; totalTokens?: number; requestId: string | null }> {
  const cfg = getOpenAiConfig();
  const runtime = getOpenAiRuntimeState();
  if (!cfg.apiKey) {
    throw new OpenAiApiError('OPENAI_NOT_CONFIGURED', { status: 0, reason: 'not_configured' });
  }
  if (
    !runtime.available &&
    runtime.unavailableReason &&
    runtime.unavailableReason !== 'not_configured'
  ) {
    throw new OpenAiApiError(runtime.noticeMessage || 'OpenAI unavailable', {
      status: runtime.unavailableReason === 'quota_exhausted' ? 429 : 401,
      reason: runtime.unavailableReason,
    });
  }

  const primaryModel = options.model || cfg.chatModel;
  const safeMaxTokens = Math.max(
    120,
    Math.min(1800, Number(options.maxTokens ?? cfg.maxTokens) || cfg.maxTokens)
  );
  const temperature = typeof options.temperature === 'number' ? options.temperature : 0.4;
  const timeoutMs = options.timeoutMs ?? 28_000;

  try {
    return await invokeResponsesEndpoint({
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
    // Automatic fallback to configurable lower-cost/widely available model if primary model is 404/inaccessible
    if (
      err instanceof OpenAiApiError &&
      err.reason === 'model_unavailable' &&
      cfg.fallbackModel &&
      cfg.fallbackModel !== primaryModel
    ) {
      console.info(
        `[openai] endpoint=${options.endpointTag} primary model ${primaryModel} unavailable; retrying with fallback model ${cfg.fallbackModel}`
      );
      return await invokeResponsesEndpoint({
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

async function invokeTranscribeModel(options: {
  apiKey: string;
  model: string;
  audioBuffer: Buffer;
  mimeType: string;
  fileName: string;
  language?: string;
}): Promise<{ text: string; model: string; requestId: string | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const formData = new FormData();
    const audioBytes = new Uint8Array(options.audioBuffer);
    const blob = new Blob([audioBytes], { type: options.mimeType });
    formData.append('file', blob, options.fileName);
    formData.append('model', options.model);
    if (options.language && /^[a-z]{2}$/i.test(options.language.trim())) {
      formData.append('language', options.language.trim().toLowerCase());
    }

    const response = await fetch(`${OPENAI_API_BASE}/audio/transcriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: formData,
      signal: controller.signal,
    });

    const requestId = response.headers.get('x-request-id');
    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiErr = redactSecrets(
        String(data?.error?.message || `OpenAI transcription failed (HTTP ${response.status})`)
      );
      const apiCode = String(data?.error?.code || data?.error?.type || '');
      const reason = classifyOpenAiError(response.status, apiErr, apiCode);
      recordCooldownIfApplicable(
        options.apiKey,
        reason,
        'transcribe',
        response.status,
        apiCode,
        requestId,
        options.model
      );
      throw new OpenAiApiError(apiErr, {
        status: response.status,
        code: apiCode,
        reason,
        requestId,
        model: options.model,
      });
    }

    const text = String(data?.text || '').trim();
    console.info(
      `[openai] endpoint=transcribe model=${options.model} bytes=${options.audioBuffer.length} chars=${text.length} requestId=${requestId || 'n/a'}`
    );
    return { text, model: options.model, requestId };
  } catch (err: any) {
    if (err instanceof OpenAiApiError) throw err;
    const isTimeout = err?.name === 'AbortError';
    throw new OpenAiApiError(
      isTimeout ? 'Transcription timed out.' : 'Transcription network error.',
      { status: isTimeout ? 408 : 503, reason: isTimeout ? 'timeout' : 'api_error', model: options.model }
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function callOpenAiTranscribe(options: {
  audioBuffer: Buffer;
  mimeType: string;
  fileName: string;
  language?: string;
}): Promise<{ text: string; model: string; requestId: string | null }> {
  const cfg = getOpenAiConfig();
  const runtime = getOpenAiRuntimeState();
  if (!cfg.apiKey) {
    throw new OpenAiApiError('OPENAI_NOT_CONFIGURED', { status: 0, reason: 'not_configured' });
  }
  if (
    !runtime.available &&
    runtime.unavailableReason &&
    runtime.unavailableReason !== 'not_configured'
  ) {
    throw new OpenAiApiError(runtime.noticeMessage || 'OpenAI unavailable', {
      status: runtime.unavailableReason === 'quota_exhausted' ? 429 : 401,
      reason: runtime.unavailableReason,
    });
  }

  try {
    return await invokeTranscribeModel({
      apiKey: cfg.apiKey,
      model: cfg.sttModel,
      ...options,
    });
  } catch (err) {
    if (
      err instanceof OpenAiApiError &&
      err.reason === 'model_unavailable' &&
      cfg.sttModel !== 'whisper-1'
    ) {
      return await invokeTranscribeModel({
        apiKey: cfg.apiKey,
        model: 'whisper-1',
        ...options,
      });
    }
    throw err;
  }
}

async function invokeSpeakModel(options: {
  apiKey: string;
  model: string;
  voice: string;
  cleanText: string;
}): Promise<{ audioBuffer: Buffer; contentType: string; model: string; requestId: string | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 28_000);

  try {
    const response = await fetch(`${OPENAI_API_BASE}/audio/speech`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify({
        model: options.model,
        voice: options.voice,
        input: options.cleanText,
        response_format: 'mp3',
      }),
      signal: controller.signal,
    });

    const requestId = response.headers.get('x-request-id');
    if (!response.ok) {
      const errData: any = await response.json().catch(() => ({}));
      const apiErr = redactSecrets(
        String(errData?.error?.message || `OpenAI TTS failed (HTTP ${response.status})`)
      );
      const apiCode = String(errData?.error?.code || errData?.error?.type || '');
      const reason = classifyOpenAiError(response.status, apiErr, apiCode);
      recordCooldownIfApplicable(
        options.apiKey,
        reason,
        'speak',
        response.status,
        apiCode,
        requestId,
        options.model
      );
      throw new OpenAiApiError(apiErr, {
        status: response.status,
        code: apiCode,
        reason,
        requestId,
        model: options.model,
      });
    }

    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);
    console.info(
      `[openai] endpoint=speak model=${options.model} voice=${options.voice} chars=${options.cleanText.length} bytes=${audioBuffer.length} requestId=${requestId || 'n/a'}`
    );
    return { audioBuffer, contentType: 'audio/mpeg', model: options.model, requestId };
  } catch (err: any) {
    if (err instanceof OpenAiApiError) throw err;
    const isTimeout = err?.name === 'AbortError';
    throw new OpenAiApiError(
      isTimeout ? 'Speech synthesis timed out.' : 'Speech synthesis network error.',
      { status: isTimeout ? 408 : 503, reason: isTimeout ? 'timeout' : 'api_error', model: options.model }
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function callOpenAiSpeak(options: {
  text: string;
  voice?: string;
}): Promise<{ audioBuffer: Buffer; contentType: string; model: string; requestId: string | null }> {
  const cfg = getOpenAiConfig();
  const runtime = getOpenAiRuntimeState();
  if (!cfg.apiKey) {
    throw new OpenAiApiError('OPENAI_NOT_CONFIGURED', { status: 0, reason: 'not_configured' });
  }
  if (
    !runtime.available &&
    runtime.unavailableReason &&
    runtime.unavailableReason !== 'not_configured'
  ) {
    throw new OpenAiApiError(runtime.noticeMessage || 'OpenAI unavailable', {
      status: runtime.unavailableReason === 'quota_exhausted' ? 429 : 401,
      reason: runtime.unavailableReason,
    });
  }

  const cleanText = String(options.text || '')
    .replace(/```[\s\S]*?```/g, ' code snippet ')
    .replace(/[*_`#>]+/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);

  if (!cleanText) {
    throw new Error('EMPTY_SPEECH_TEXT');
  }

  const rawVoice = String(options.voice || cfg.ttsVoice).trim().toLowerCase();
  const voice = ALLOWED_TTS_VOICES.has(rawVoice) ? rawVoice : cfg.ttsVoice;

  try {
    return await invokeSpeakModel({
      apiKey: cfg.apiKey,
      model: cfg.ttsModel,
      voice,
      cleanText,
    });
  } catch (err) {
    if (
      err instanceof OpenAiApiError &&
      err.reason === 'model_unavailable' &&
      cfg.ttsModel !== 'tts-1'
    ) {
      return await invokeSpeakModel({
        apiKey: cfg.apiKey,
        model: 'tts-1',
        voice,
        cleanText,
      });
    }
    throw err;
  }
}
