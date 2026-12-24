// Server-side Google Gemini API client using the official @google/genai SDK.
// Strictly server-only — never imported into frontend bundles.
// Reads GEMINI_API_KEY and optional model overrides exclusively from process.env.

import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  AI_DEFAULT_MODELS,
  ALLOWED_GEMINI_TTS_VOICES,
  getValidatedGeminiEnv,
} from './aiEnvConfig.js';
import {
  detectSpokenScriptLanguage,
  normalizeVoiceLanguage,
  prepareTextForSpeech,
  VoiceLanguageMode,
} from './voiceValidation.js';

export type GeminiErrorReason =
  | 'not_configured'
  | 'invalid_key'
  | 'model_unavailable'
  | 'invalid_request'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'server_error'
  | 'timeout'
  | 'api_error';

export interface GeminiDiagnosticSnapshot {
  status: number | null;
  code: string | null;
  reason: GeminiErrorReason | null;
  requestId: string | null;
  model: string | null;
  checkedAt: string | null;
}

export interface GeminiConfig {
  apiKey: string;
  chatModel: string;
  fallbackModel: string;
  visionModel: string;
  sttModel: string;
  ttsModel: string;
  ttsVoice: string;
}

export interface GeminiRuntimeState {
  configured: boolean;
  available: boolean;
  unavailableReason: GeminiErrorReason | null;
  noticeMessage: string | null;
  lastDiagnostic: GeminiDiagnosticSnapshot | null;
}

export class GeminiApiError extends Error {
  status: number;
  code: string;
  reason: GeminiErrorReason;
  requestId: string | null;
  model: string | null;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      reason: GeminiErrorReason;
      requestId?: string | null;
      model?: string | null;
    }
  ) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = options.status;
    this.code = options.code || '';
    this.reason = options.reason;
    this.requestId = options.requestId || null;
    this.model = options.model || null;
  }
}

export type GeminiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_base64'; mimeType: string; data: string };

export interface GeminiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | GeminiContentPart[];
}

const ALLOWED_GEMINI_VOICES = ALLOWED_GEMINI_TTS_VOICES;

// Cached module-scope SDK clients (rebuilt automatically if GEMINI_API_KEY changes at runtime)
let cachedKeyFingerprint = '';
let cachedAiClient: GoogleGenAI | null = null;
let cachedTtsAiClient: GoogleGenAI | null = null;

// Cooldown for persistent quota / invalid-key errors
let geminiCooldown: {
  apiKeyFingerprint: string;
  reason: 'quota_exhausted' | 'invalid_key';
  retryAfter: number;
} | null = null;

// Short-lived per-model deprioritization when a specific model is returning 503 high-demand spikes
const modelDegradedUntil = new Map<string, number>();

let lastDiagnostic: GeminiDiagnosticSnapshot | null = null;

function getKeyFingerprint(apiKey: string): string {
  if (!apiKey) return '';
  return `${apiKey.slice(0, 6)}:${apiKey.length}:${apiKey.slice(-4)}`;
}

function redactSecrets(text: string): string {
  return String(text || '')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, 'AIza[REDACTED]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]');
}

export function getGeminiConfig(): GeminiConfig {
  const env = getValidatedGeminiEnv();
  return {
    apiKey: env.apiKey,
    chatModel: env.chatModel,
    fallbackModel: env.fallbackModel,
    visionModel: env.visionModel,
    sttModel: env.sttModel,
    ttsModel: env.ttsModel,
    ttsVoice: env.ttsVoice,
  };
}

function getSharedClients(apiKey: string): { ai: GoogleGenAI; ttsAi: GoogleGenAI } {
  const fp = getKeyFingerprint(apiKey);
  if (!cachedAiClient || !cachedTtsAiClient || cachedKeyFingerprint !== fp) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    // Dedicated v1beta client required for speechMetadata/speechConfig on @google/genai >= 3.0.0
    cachedTtsAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKeyFingerprint = fp;
  }
  return { ai: cachedAiClient, ttsAi: cachedTtsAiClient };
}

function classifyGeminiError(err: any): {
  status: number;
  code: string;
  reason: GeminiErrorReason;
  message: string;
} {
  const rawMessage = redactSecrets(String(err?.message || err || 'Gemini API error'));
  let status = Number(err?.status || err?.statusCode || 0);
  let code = String(err?.code || '');

  // @google/genai often embeds JSON error payload inside err.message
  try {
    const jsonStart = rawMessage.indexOf('{');
    if (jsonStart >= 0) {
      const parsed = JSON.parse(rawMessage.slice(jsonStart));
      if (parsed?.error) {
        if (!status && parsed.error.code) status = Number(parsed.error.code);
        if (!code && parsed.error.status) code = String(parsed.error.status);
      }
    }
  } catch {
    // Non-JSON message
  }

  const combined = `${code} ${rawMessage}`.toLowerCase();

  if (
    err?.name === 'AbortError' ||
    combined.includes('timed out') ||
    combined.includes('timeout') ||
    combined.includes('deadline_exceeded')
  ) {
    return {
      status: status || 408,
      code: code || 'DEADLINE_EXCEEDED',
      reason: 'timeout',
      message: 'Gemini request timed out.',
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    combined.includes('api_key_invalid') ||
    combined.includes('api key not valid') ||
    combined.includes('permission_denied') ||
    combined.includes('unauthenticated') ||
    combined.includes('invalid api key')
  ) {
    return {
      status: status || 403,
      code: code || 'PERMISSION_DENIED',
      reason: 'invalid_key',
      message: 'Gemini API authentication failed. Please check GEMINI_API_KEY on the server.',
    };
  }

  if (
    status === 429 ||
    combined.includes('resource_exhausted') ||
    combined.includes('quota') ||
    combined.includes('rate limit')
  ) {
    const isQuota = combined.includes('quota') || combined.includes('resource_exhausted');
    return {
      status: 429,
      code: code || 'RESOURCE_EXHAUSTED',
      reason: isQuota ? 'quota_exhausted' : 'rate_limited',
      message: 'Gemini API rate limit or free-tier quota was reached.',
    };
  }

  if (
    status === 404 ||
    combined.includes('not_found') ||
    combined.includes('is not found for api version')
  ) {
    return {
      status: 404,
      code: code || 'NOT_FOUND',
      reason: 'model_unavailable',
      message: 'The requested Gemini model is currently unavailable.',
    };
  }

  if (status === 400 || combined.includes('invalid_argument')) {
    return {
      status: 400,
      code: code || 'INVALID_ARGUMENT',
      reason: 'invalid_request',
      message: 'Gemini rejected the request payload (400 INVALID_ARGUMENT).',
    };
  }

  if (
    status >= 500 ||
    combined.includes('unavailable') ||
    combined.includes('high demand') ||
    combined.includes('overloaded') ||
    combined.includes('internal')
  ) {
    return {
      status: status || 503,
      code: code || 'UNAVAILABLE',
      reason: 'server_error',
      message: 'Gemini service is temporarily overloaded or unavailable.',
    };
  }

  return {
    status: status || 503,
    code: code || 'API_ERROR',
    reason: 'api_error',
    message: 'Gemini API request failed.',
  };
}

function recordDiagnostic(snapshot: GeminiDiagnosticSnapshot) {
  lastDiagnostic = snapshot;
}

function recordFailure(
  apiKey: string,
  endpointTag: string,
  model: string,
  classified: { status: number; code: string; reason: GeminiErrorReason },
  options?: { skipQuotaCooldown?: boolean }
) {
  recordDiagnostic({
    status: classified.status,
    code: classified.code || null,
    reason: classified.reason,
    requestId: null,
    model,
    checkedAt: new Date().toISOString(),
  });

  const isVoiceEndpoint = endpointTag === 'transcribe' || endpointTag === 'speak';
  if (
    classified.reason === 'invalid_key' ||
    (classified.reason === 'quota_exhausted' && !isVoiceEndpoint && !options?.skipQuotaCooldown)
  ) {
    const fp = getKeyFingerprint(apiKey);
    const ttlMs = classified.reason === 'quota_exhausted' ? 45_000 : 3 * 60_000;
    geminiCooldown = {
      apiKeyFingerprint: fp,
      reason: classified.reason,
      retryAfter: Date.now() + ttlMs,
    };
  }

  console.info(
    `[gemini] endpoint=${endpointTag} model=${model} status=${classified.status} code=${
      classified.code || 'none'
    } reason=${classified.reason}`
  );
}

export function clearGeminiCooldown() {
  geminiCooldown = null;
}

export function getGeminiRuntimeState(): GeminiRuntimeState {
  const cfg = getGeminiConfig();
  if (!cfg.apiKey) {
    return {
      configured: false,
      available: false,
      unavailableReason: 'not_configured',
      noticeMessage: 'GEMINI_API_KEY is not configured on the server.',
      lastDiagnostic,
    };
  }

  const fp = getKeyFingerprint(cfg.apiKey);
  if (geminiCooldown && geminiCooldown.apiKeyFingerprint === fp) {
    if (Date.now() < geminiCooldown.retryAfter) {
      return {
        configured: true,
        available: false,
        unavailableReason: geminiCooldown.reason,
        noticeMessage:
          geminiCooldown.reason === 'quota_exhausted'
            ? 'Gemini API quota or rate limit was recently reached (free tiers have usage limits).'
            : 'Gemini API key authentication failed (401/403). Please verify GEMINI_API_KEY on the server.',
        lastDiagnostic,
      };
    }
    geminiCooldown = null;
  }

  return {
    configured: true,
    available: true,
    unavailableReason: null,
    noticeMessage: null,
    lastDiagnostic,
  };
}

function buildGeminiContents(messages: GeminiChatMessage[]): {
  systemInstruction?: string;
  contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, any>> }>;
} {
  const systemParts: string[] = [];
  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, any>> }> = [];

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

    const geminiRole = msg.role === 'assistant' ? 'model' : 'user';
    const parts: Array<Record<string, any>> = [];
    if (typeof msg.content === 'string') {
      if (msg.content.trim()) parts.push({ text: msg.content });
    } else {
      for (const p of msg.content) {
        if (p.type === 'text' && p.text.trim()) {
          parts.push({ text: p.text });
        } else if (p.type === 'image_base64' && p.data) {
          parts.push({
            inlineData: {
              mimeType: p.mimeType,
              data: p.data,
            },
          });
        }
      }
    }

    if (parts.length > 0) {
      // Merge consecutive same-role turns so Gemini role alternation stays strictly valid
      const prev = contents[contents.length - 1];
      if (prev && prev.role === geminiRole) {
        prev.parts.push(...parts);
      } else {
        contents.push({ role: geminiRole, parts });
      }
    }
  }

  // Gemini expects the conversation to begin with a 'user' turn
  while (contents.length > 0 && contents[0].role !== 'user') {
    contents.shift();
  }

  return {
    systemInstruction: systemParts.length > 0 ? systemParts.join('\n\n') : undefined,
    contents,
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          const err = new Error('Gemini API request timed out.');
          err.name = 'AbortError';
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function invokeGeminiGenerate(options: {
  apiKey: string;
  endpointTag: string;
  model: string;
  messages: GeminiChatMessage[];
  jsonMode?: boolean;
  maxTokens?: number;
  temperature?: number;
  timeoutMs: number;
  skipQuotaCooldown?: boolean;
}): Promise<{ text: string; model: string; totalTokens?: number }> {
  const { ai } = getSharedClients(options.apiKey);
  const { systemInstruction, contents } = buildGeminiContents(options.messages);

  const config: Record<string, any> = {};
  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }
  if (options.jsonMode) {
    config.responseMimeType = 'application/json';
  }
  if (typeof options.maxTokens === 'number' && options.maxTokens > 0) {
    config.maxOutputTokens = options.maxTokens;
  }
  const omitSamplingParams =
    options.model.startsWith('gemini-4-') || options.model.startsWith('gemini-helium');
  if (!omitSamplingParams && typeof options.temperature === 'number' && Number.isFinite(options.temperature)) {
    config.temperature = options.temperature;
  }
  // Keep latency fast and prevent hidden thinking loops from triggering 408 timeouts:
  // - flash-lite models support MINIMAL thinking (2-5s response time)
  // - gemini-4-* and standard gemini-3.*-flash models support LOW thinking
  if (options.model.includes('flash-lite')) {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
  } else if (options.model.startsWith('gemini-4-') || options.model.startsWith('gemini-3.')) {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: options.model,
        contents,
        config,
      }),
      options.timeoutMs
    );

    const text = String(response.text || '').trim();
    const totalTokens = Number(response.usageMetadata?.totalTokenCount || 0) || undefined;
    modelDegradedUntil.delete(options.model);

    recordDiagnostic({
      status: 200,
      code: null,
      reason: null,
      requestId: null,
      model: options.model,
      checkedAt: new Date().toISOString(),
    });

    console.info(
      `[gemini] endpoint=${options.endpointTag} model=${options.model} status=200 tokens=${
        totalTokens ?? 'n/a'
      }`
    );

    return { text, model: options.model, totalTokens };
  } catch (err) {
    const classified = classifyGeminiError(err);
    recordFailure(options.apiKey, options.endpointTag, options.model, classified, {
      skipQuotaCooldown: options.skipQuotaCooldown,
    });
    throw new GeminiApiError(classified.message, {
      status: classified.status,
      code: classified.code,
      reason: classified.reason,
      model: options.model,
    });
  }
}

export async function callGeminiChat(options: {
  endpointTag: string;
  messages: GeminiChatMessage[];
  model?: string;
  jsonMode?: boolean;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}): Promise<{ text: string; model: string; totalTokens?: number }> {
  const cfg = getGeminiConfig();
  const runtime = getGeminiRuntimeState();
  if (!cfg.apiKey) {
    throw new GeminiApiError('GEMINI_NOT_CONFIGURED', { status: 0, reason: 'not_configured' });
  }
  if (!runtime.available && runtime.unavailableReason && runtime.unavailableReason !== 'not_configured') {
    throw new GeminiApiError(runtime.noticeMessage || 'Gemini unavailable', {
      status: runtime.unavailableReason === 'quota_exhausted' ? 429 : 403,
      reason: runtime.unavailableReason,
      model: cfg.chatModel,
    });
  }

  const primaryModel = options.model || cfg.chatModel;
  const rawCandidates = Array.from(
    new Set(
      [
        primaryModel,
        cfg.fallbackModel,
        AI_DEFAULT_MODELS.gemini.fallback,
        AI_DEFAULT_MODELS.gemini.secondaryFallback,
        AI_DEFAULT_MODELS.gemini.chat,
      ].filter(Boolean)
    )
  );
  // Move any model that recently returned 503 high-demand to the end of the fallback order
  const now = Date.now();
  const healthyCandidates = rawCandidates.filter((m) => (modelDegradedUntil.get(m) || 0) <= now);
  const degradedCandidates = rawCandidates.filter((m) => (modelDegradedUntil.get(m) || 0) > now);
  const candidateModels = [...healthyCandidates, ...degradedCandidates];
  const timeoutMs = options.timeoutMs ?? 24_000;

  let lastError: unknown = null;
  for (let i = 0; i < candidateModels.length; i++) {
    const candidateModel = candidateModels[i];
    const hasMoreCandidates = i < candidateModels.length - 1;
    try {
      return await invokeGeminiGenerate({
        apiKey: cfg.apiKey,
        endpointTag: options.endpointTag,
        model: candidateModel,
        messages: options.messages,
        jsonMode: options.jsonMode,
        maxTokens: options.maxTokens,
        temperature: options.temperature,
        timeoutMs,
        // Defer provider-wide quota cooldown until remaining fallback models (separate quotas) are checked
        skipQuotaCooldown: hasMoreCandidates,
      });
    } catch (err) {
      lastError = err;
      if (
        err instanceof GeminiApiError &&
        (err.reason === 'server_error' || err.reason === 'timeout')
      ) {
        modelDegradedUntil.set(candidateModel, Date.now() + 45_000);
      }
      // Retry next Gemini model ONLY on temporary overload (503), model_unavailable (404),
      // timeout (408), or per-model free-tier rate/quota limit (429).
      // NEVER retry on invalid_request (400) or invalid_key (401/403).
      const canTryNext =
        hasMoreCandidates &&
        err instanceof GeminiApiError &&
        (err.reason === 'server_error' ||
          err.reason === 'model_unavailable' ||
          err.reason === 'rate_limited' ||
          err.reason === 'quota_exhausted' ||
          err.reason === 'timeout');

      if (!canTryNext) {
        throw err;
      }

      console.info(
        `[gemini] endpoint=${options.endpointTag} model=${candidateModel} returned ${err.reason}; trying next Gemini model ${candidateModels[i + 1]}`
      );
    }
  }

  throw lastError;
}

export async function callGeminiTranscribe(options: {
  audioBuffer: Buffer;
  mimeType: string;
  language?: string;
}): Promise<{ text: string; model: string; detectedLanguage: 'ml' | 'en' | 'mixed' }> {
  const cfg = getGeminiConfig();
  const runtime = getGeminiRuntimeState();
  if (!cfg.apiKey || !cfg.sttModel) {
    throw new GeminiApiError('GEMINI_STT_NOT_CONFIGURED', { status: 0, reason: 'not_configured' });
  }
  if (!runtime.available && runtime.unavailableReason && runtime.unavailableReason !== 'not_configured') {
    throw new GeminiApiError(runtime.noticeMessage || 'Gemini unavailable', {
      status: runtime.unavailableReason === 'quota_exhausted' ? 429 : 403,
      reason: runtime.unavailableReason,
      model: cfg.sttModel,
    });
  }

  // Dedicated v1beta client is required for gemini-3.5-transcribe (SDK 3.0+ defaults to v1 which returns 404)
  const { ttsAi: v1betaAi } = getSharedClients(cfg.apiKey);
  const langMode: VoiceLanguageMode = normalizeVoiceLanguage(options.language);

  const prompt =
    langMode === 'ml'
      ? 'Transcribe this Malayalam voice recording accurately in natural Malayalam script. If the speaker uses English brand names, product names, or shopping words (such as Shopcart, price, mop, foldable, mini, watch, earbuds, stock, order, WhatsApp), write those English words in standard English Latin script rather than Malayalam transliteration. Do not translate Malayalam words. Return ONLY the exact spoken transcript, or an empty string if only silence/noise.'
      : langMode === 'en'
        ? 'Transcribe this English voice recording accurately (including Indian English accents and the store name "Shopcart"). Return ONLY the exact spoken transcript with no commentary, or an empty string if only silence/noise.'
        : 'Transcribe this voice recording accurately in its exact original spoken language: Malayalam, English, or mixed Malayalam-English (code-switching). Write Malayalam words in natural Malayalam script, and write spoken English words, product names, brand names, and shopping terms (such as Shopcart, price, foldable, mini, mop, watch, earbuds, shoes, bag, stock, order, WhatsApp) in standard English Latin script — do NOT transliterate English words into Malayalam script and do NOT translate between languages. Return ONLY the exact spoken transcript with no extra commentary, or an empty string if only silence/noise.';

  try {
    const response = await withTimeout(
      v1betaAi.models.generateContent({
        model: cfg.sttModel,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: options.mimeType,
                data: options.audioBuffer.toString('base64'),
              },
            },
            { text: prompt },
          ],
        },
      }),
      28_000
    );

    const text = String(response.text || '').trim();
    const detectedLanguage = detectSpokenScriptLanguage(text);
    console.info(
      `[gemini] endpoint=transcribe model=${cfg.sttModel} langMode=${langMode} detected=${detectedLanguage} status=200 bytes=${options.audioBuffer.length} chars=${text.length}`
    );
    return { text, model: cfg.sttModel, detectedLanguage };
  } catch (err) {
    const classified = classifyGeminiError(err);
    recordFailure(cfg.apiKey, 'transcribe', cfg.sttModel, classified);
    throw new GeminiApiError(classified.message, {
      status: classified.status,
      code: classified.code,
      reason: classified.reason,
      model: cfg.sttModel,
    });
  }
}

export async function callGeminiSpeak(options: {
  text: string;
  voice?: string;
  language?: string;
}): Promise<{
  audioBuffer: Buffer;
  contentType: string;
  model: string;
  detectedLanguage: 'ml' | 'en' | 'mixed';
}> {
  const cfg = getGeminiConfig();
  const runtime = getGeminiRuntimeState();
  if (!cfg.apiKey || !cfg.ttsModel) {
    throw new GeminiApiError('GEMINI_TTS_NOT_CONFIGURED', { status: 0, reason: 'not_configured' });
  }
  if (!runtime.available && runtime.unavailableReason && runtime.unavailableReason !== 'not_configured') {
    throw new GeminiApiError(runtime.noticeMessage || 'Gemini unavailable', {
      status: runtime.unavailableReason === 'quota_exhausted' ? 429 : 403,
      reason: runtime.unavailableReason,
      model: cfg.ttsModel,
    });
  }

  const langMode = normalizeVoiceLanguage(options.language);
  const { spokenText, detectedLanguage, styleHint } = prepareTextForSpeech(
    options.text,
    langMode
  );

  if (!spokenText) {
    throw new GeminiApiError('EMPTY_SPEECH_TEXT', { status: 400, reason: 'invalid_request' });
  }

  const voiceName =
    options.voice && ALLOWED_GEMINI_VOICES.has(options.voice) ? options.voice : cfg.ttsVoice;

  const { ttsAi } = getSharedClients(cfg.apiKey);

  const attemptSpeak = async (useStyleMetadata: boolean) => {
    const part = useStyleMetadata
      ? ({
          text: spokenText,
          speechMetadata: {
            style: styleHint,
          },
        } as any)
      : { text: spokenText };

    const response = await withTimeout(
      ttsAi.models.generateContent({
        model: cfg.ttsModel,
        contents: [
          {
            role: 'user',
            parts: [part],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      }),
      28_000
    );

    const parts = response.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((p: any) => p?.inlineData?.data);
    return audioPart?.inlineData?.data || '';
  };

  try {
    let base64Audio = await attemptSpeak(true);
    if (!base64Audio) {
      // Retry once without speechMetadata in case a mixed-script phrase produced an empty response
      await new Promise((resolve) => setTimeout(resolve, 400));
      base64Audio = await attemptSpeak(false);
    }

    if (!base64Audio) {
      throw new Error('Gemini TTS returned an empty audio payload.');
    }

    const wavBuffer = Buffer.from(base64Audio, 'base64');
    console.info(
      `[gemini] endpoint=speak model=${cfg.ttsModel} voice=${voiceName} lang=${detectedLanguage} status=200 chars=${spokenText.length} bytes=${wavBuffer.length}`
    );
    return {
      audioBuffer: wavBuffer,
      contentType: 'audio/wav',
      model: cfg.ttsModel,
      detectedLanguage,
    };
  } catch (err) {
    const classified = classifyGeminiError(err);
    recordFailure(cfg.apiKey, 'speak', cfg.ttsModel, classified);
    throw new GeminiApiError(classified.message, {
      status: classified.status,
      code: classified.code,
      reason: classified.reason,
      model: cfg.ttsModel,
    });
  }
}
