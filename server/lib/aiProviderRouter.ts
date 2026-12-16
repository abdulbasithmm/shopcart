// Unified Server-Side Multi-Provider AI Router for Shopcart AI
// Routing Order:
//   1. Google Gemini API (Primary)
//   2. Groq API (Automatic Backup on quota/rate-limit/temporary service errors)
//   3. OpenAI API (Optional tertiary provider — never required)
//   4. Existing Shopcart free catalog / rule-based fallback
//
// Strictly enforces:
//   - NEVER retry or fail over on invalid_request (400) or invalid_key (401/403).
//   - NEVER expose secrets or raw API keys in logs or API responses.
//   - NEVER claim free-tier providers have unlimited usage.

import { validateAiEnvConfig } from './aiEnvConfig.js';
import {
  callGeminiChat,
  callGeminiSpeak,
  callGeminiTranscribe,
  GeminiApiError,
  GeminiChatMessage,
  GeminiErrorReason,
  getGeminiConfig,
  getGeminiRuntimeState,
} from './geminiClient.js';
import {
  callGroqChat,
  callGroqTranscribe,
  getGroqConfig,
  getGroqRuntimeState,
  GroqApiError,
  GroqChatMessage,
  GroqErrorReason,
} from './groqClient.js';
import {
  callOpenAiChat,
  callOpenAiSpeak,
  callOpenAiTranscribe,
  getOpenAiConfig,
  getOpenAiRuntimeState,
  OpenAiApiError,
  OpenAiChatMessage,
  OpenAiErrorReason,
} from './openaiClient.js';

export type AiProviderId = 'gemini' | 'groq' | 'openai';
export type AiErrorReason = GeminiErrorReason | GroqErrorReason | OpenAiErrorReason;

export interface ProviderAttemptRecord {
  provider: AiProviderId;
  model: string | null;
  status: number | null;
  code: string | null;
  reason: AiErrorReason;
  requestId: string | null;
}

export interface RoutedChatResult {
  provider: AiProviderId;
  model: string;
  text: string;
  totalTokens?: number;
  requestId: string | null;
  fallbackUsed: boolean;
  attempts: ProviderAttemptRecord[];
}

export class RoutedAiFailure extends Error {
  primaryReason: AiErrorReason;
  lastProvider: AiProviderId | null;
  status: number | null;
  code: string | null;
  requestId: string | null;
  safeMessage: string;
  attempts: ProviderAttemptRecord[];

  constructor(options: {
    primaryReason: AiErrorReason;
    lastProvider: AiProviderId | null;
    status: number | null;
    code: string | null;
    requestId: string | null;
    safeMessage: string;
    attempts: ProviderAttemptRecord[];
  }) {
    super(options.safeMessage);
    this.name = 'RoutedAiFailure';
    this.primaryReason = options.primaryReason;
    this.lastProvider = options.lastProvider;
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.safeMessage = options.safeMessage;
    this.attempts = options.attempts;
  }
}

export interface RoutedChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Only quota/rate-limit, temporary service overload, timeout, or model-not-found
 * errors are eligible for automatic backup failover.
 * Authentication failures (401/403) and invalid requests (400) MUST NOT retry or silently fail over.
 */
export function isFailoverEligibleReason(reason: AiErrorReason): boolean {
  return (
    reason === 'quota_exhausted' ||
    reason === 'rate_limited' ||
    reason === 'server_error' ||
    reason === 'timeout' ||
    reason === 'model_unavailable'
  );
}

function normalizeProviderError(
  provider: AiProviderId,
  err: unknown
): {
  status: number | null;
  code: string | null;
  reason: AiErrorReason;
  model: string | null;
  requestId: string | null;
} {
  if (err instanceof GeminiApiError) {
    return {
      status: err.status || null,
      code: err.code || null,
      reason: err.reason,
      model: err.model,
      requestId: err.requestId,
    };
  }
  if (err instanceof GroqApiError) {
    return {
      status: err.status || null,
      code: err.code || null,
      reason: err.reason,
      model: err.model,
      requestId: err.requestId,
    };
  }
  if (err instanceof OpenAiApiError) {
    return {
      status: err.status || null,
      code: err.code || null,
      reason: err.reason,
      model: err.model,
      requestId: err.requestId,
    };
  }
  return {
    status: 503,
    code: null,
    reason: 'api_error',
    model: null,
    requestId: null,
  };
}

export function formatSafeProviderError(
  provider: AiProviderId | null,
  reason: AiErrorReason
): string {
  const label =
    provider === 'gemini'
      ? 'Google Gemini'
      : provider === 'groq'
        ? 'Groq'
        : provider === 'openai'
          ? 'OpenAI'
          : 'Configured AI providers';

  switch (reason) {
    case 'not_configured':
      return 'GEMINI_API_KEY is not configured on the server. Free Shopcart catalog search remains active.';
    case 'invalid_key':
      return `${label} authentication failed (401/403). Please verify the server API key configuration. Free Shopcart catalog search remains active.`;
    case 'invalid_request':
      return `${label} rejected the request payload (400). Please rephrase your message and try again.`;
    case 'quota_exhausted':
      return `${label} quota or usage limit was reached (free-tier providers have daily/rate limits). Free Shopcart catalog search remains active.`;
    case 'rate_limited':
      return `${label} rate limit was reached momentarily (429). Please wait a moment and try again.`;
    case 'model_unavailable':
      return `${label} model is currently unavailable (404). Verify configured model IDs on the server.`;
    case 'timeout':
      return `${label} timed out while responding. Please try again shortly.`;
    case 'server_error':
      return `${label} is temporarily unavailable (5xx). Please try again shortly.`;
    default:
      return `${label} is temporarily unavailable. Free Shopcart catalog search remains active.`;
  }
}

export function getAiProvidersStatus() {
  const geminiCfg = getGeminiConfig();
  const geminiState = getGeminiRuntimeState();
  const groqCfg = getGroqConfig();
  const groqState = getGroqRuntimeState();
  const openAiCfg = getOpenAiConfig();
  const openAiState = getOpenAiRuntimeState();

  const activeProvider: AiProviderId | null = geminiState.available
    ? 'gemini'
    : groqState.available
      ? 'groq'
      : openAiState.available
        ? 'openai'
        : null;

  const anyConfigured = geminiState.configured || groqState.configured || openAiState.configured;
  const anyAvailable = Boolean(activeProvider);

  const primaryStatus = geminiState.configured
    ? geminiState
    : groqState.configured
      ? groqState
      : openAiState.configured
        ? openAiState
        : geminiState;

  const activeModel =
    activeProvider === 'gemini'
      ? geminiCfg.chatModel
      : activeProvider === 'groq'
        ? groqCfg.chatModel
        : activeProvider === 'openai'
          ? openAiCfg.chatModel
          : null;

  const activeFallbackModel =
    activeProvider === 'gemini'
      ? geminiCfg.fallbackModel
      : activeProvider === 'groq'
        ? groqCfg.fallbackModel
        : activeProvider === 'openai'
          ? openAiCfg.fallbackModel
          : null;

  return {
    provider: activeProvider || 'gemini',
    primaryProvider: 'gemini' as const,
    backupProvider: 'groq' as const,
    optionalProvider: 'openai' as const,
    aiConfigured: anyConfigured,
    aiAvailable: anyAvailable,
    unavailableReason: anyAvailable ? null : primaryStatus.unavailableReason,
    unavailableMessage: anyAvailable
      ? null
      : primaryStatus.noticeMessage ||
        formatSafeProviderError(null, primaryStatus.unavailableReason || 'not_configured'),
    lastDiagnostic: primaryStatus.lastDiagnostic,
    visionAvailable:
      geminiState.available ||
      (groqState.available && Boolean(groqCfg.visionModel)) ||
      openAiState.available,
    voiceSttAvailable:
      (geminiState.available && Boolean(geminiCfg.sttModel)) ||
      (groqState.available && Boolean(groqCfg.sttModel)) ||
      (openAiState.available && Boolean(openAiCfg.sttModel)),
    voiceTtsAvailable:
      (geminiState.available && Boolean(geminiCfg.ttsModel)) ||
      (openAiState.available && Boolean(openAiCfg.ttsModel)),
    model: activeModel,
    fallbackModel: activeFallbackModel,
    sttModel:
      geminiState.available && geminiCfg.sttModel
        ? geminiCfg.sttModel
        : groqState.available && groqCfg.sttModel
          ? groqCfg.sttModel
          : openAiState.available && openAiCfg.sttModel
            ? openAiCfg.sttModel
            : null,
    ttsModel:
      geminiState.available && geminiCfg.ttsModel
        ? geminiCfg.ttsModel
        : openAiState.available && openAiCfg.ttsModel
          ? openAiCfg.ttsModel
          : null,
    fallbackMode: 'rule-based',
    deploymentRuntime:
      process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV)
        ? 'vercel-serverless'
        : 'express-node',
    quotaNote:
      'Gemini and optional Groq free tiers have rate and daily usage limits; automatic failover and Shopcart free catalog fallback protect availability.',
    envValidation: validateAiEnvConfig(),
    providers: {
      gemini: {
        role: 'primary' as const,
        configured: geminiState.configured,
        available: geminiState.available,
        model: geminiCfg.chatModel,
        fallbackModel: geminiCfg.fallbackModel,
        sttModel: geminiCfg.sttModel,
        ttsModel: geminiCfg.ttsModel,
        unavailableReason: geminiState.unavailableReason,
        lastDiagnostic: geminiState.lastDiagnostic,
      },
      groq: {
        role: 'backup' as const,
        configured: groqState.configured,
        available: groqState.available,
        model: groqCfg.chatModel,
        fallbackModel: groqCfg.fallbackModel,
        sttModel: groqCfg.sttModel,
        unavailableReason: groqState.unavailableReason,
        lastDiagnostic: groqState.lastDiagnostic,
      },
      openai: {
        role: 'optional' as const,
        configured: openAiState.configured,
        available: openAiState.available,
        model: openAiCfg.chatModel,
        fallbackModel: openAiCfg.fallbackModel,
        sttModel: openAiCfg.sttModel,
        ttsModel: openAiCfg.ttsModel,
        unavailableReason: openAiState.unavailableReason,
        lastDiagnostic: openAiState.lastDiagnostic,
      },
    },
  };
}

/**
 * Route a text/JSON chat call through:
 *   Gemini (Primary) -> Groq (Automatic Backup) -> OpenAI (Optional)
 * Strictly never retries or fails over on 400 invalid_request or 401/403 invalid_key.
 */
export async function runRoutedAiChat(options: {
  endpointTag: string;
  messages: RoutedChatMessage[];
  jsonMode?: boolean;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  providerOrder?: AiProviderId[];
}): Promise<RoutedChatResult> {
  const defaultOrder: AiProviderId[] = getOpenAiConfig().apiKey
    ? ['gemini', 'groq', 'openai']
    : ['gemini', 'groq'];
  const order: AiProviderId[] = options.providerOrder || defaultOrder;
  const attempts: ProviderAttemptRecord[] = [];
  let attemptedAtLeastOne = false;

  for (let i = 0; i < order.length; i++) {
    const provider = order[i];

    // Check whether this provider is configured (skip unconfigured providers cleanly)
    if (provider === 'gemini' && !getGeminiConfig().apiKey) continue;
    if (provider === 'groq' && !getGroqConfig().apiKey) continue;
    if (provider === 'openai' && !getOpenAiConfig().apiKey) continue;

    // If a provider is already cooling down on quota_exhausted, record it and allow failover to backup.
    // If a provider is cooling down on invalid_key and it's the primary provider, do NOT silently fail over.
    if (provider === 'gemini') {
      const state = getGeminiRuntimeState();
      if (!state.available && state.unavailableReason === 'quota_exhausted') {
        attempts.push({
          provider: 'gemini',
          model: getGeminiConfig().chatModel,
          status: 429,
          code: 'RESOURCE_EXHAUSTED',
          reason: 'quota_exhausted',
          requestId: null,
        });
        console.info(
          `[ai-router] endpoint=${options.endpointTag} gemini cooling down (quota_exhausted); trying backup provider`
        );
        continue;
      }
      if (!state.available && state.unavailableReason === 'invalid_key') {
        const failureRecord: ProviderAttemptRecord = {
          provider: 'gemini',
          model: getGeminiConfig().chatModel,
          status: 403,
          code: 'PERMISSION_DENIED',
          reason: 'invalid_key',
          requestId: null,
        };
        attempts.push(failureRecord);
        throw new RoutedAiFailure({
          primaryReason: 'invalid_key',
          lastProvider: 'gemini',
          status: 403,
          code: 'PERMISSION_DENIED',
          requestId: null,
          safeMessage: formatSafeProviderError('gemini', 'invalid_key'),
          attempts,
        });
      }
    }

    if (provider === 'groq') {
      const state = getGroqRuntimeState();
      if (!state.available && state.unavailableReason === 'quota_exhausted') {
        attempts.push({
          provider: 'groq',
          model: getGroqConfig().chatModel,
          status: 429,
          code: 'rate_limit_exceeded',
          reason: 'quota_exhausted',
          requestId: null,
        });
        continue;
      }
      if (!state.available && state.unavailableReason === 'invalid_key') {
        const failureRecord: ProviderAttemptRecord = {
          provider: 'groq',
          model: getGroqConfig().chatModel,
          status: 401,
          code: 'invalid_api_key',
          reason: 'invalid_key',
          requestId: null,
        };
        attempts.push(failureRecord);
        throw new RoutedAiFailure({
          primaryReason: 'invalid_key',
          lastProvider: 'groq',
          status: 401,
          code: 'invalid_api_key',
          requestId: null,
          safeMessage: formatSafeProviderError('groq', 'invalid_key'),
          attempts,
        });
      }
    }

    if (provider === 'openai') {
      const state = getOpenAiRuntimeState();
      if (!state.available && state.unavailableReason === 'quota_exhausted') {
        attempts.push({
          provider: 'openai',
          model: getOpenAiConfig().chatModel,
          status: 429,
          code: 'credit_balance_exhausted',
          reason: 'quota_exhausted',
          requestId: null,
        });
        continue;
      }
      if (!state.available && state.unavailableReason === 'invalid_key') {
        attempts.push({
          provider: 'openai',
          model: getOpenAiConfig().chatModel,
          status: 401,
          code: 'invalid_api_key',
          reason: 'invalid_key',
          requestId: null,
        });
        continue;
      }
    }

    attemptedAtLeastOne = true;

    try {
      if (provider === 'gemini') {
        const res = await callGeminiChat({
          endpointTag: options.endpointTag,
          messages: options.messages as GeminiChatMessage[],
          jsonMode: options.jsonMode,
          maxTokens: options.maxTokens,
          temperature: options.temperature,
          timeoutMs: options.timeoutMs,
        });
        if (res.text) {
          return {
            provider: 'gemini',
            model: res.model,
            text: res.text,
            totalTokens: res.totalTokens,
            requestId: null,
            fallbackUsed: attempts.length > 0,
            attempts,
          };
        }
        throw new GeminiApiError('Empty Gemini response', {
          status: 503,
          reason: 'server_error',
          model: res.model,
        });
      }

      if (provider === 'groq') {
        const res = await callGroqChat({
          endpointTag: options.endpointTag,
          messages: options.messages as GroqChatMessage[],
          jsonMode: options.jsonMode,
          maxTokens: options.maxTokens,
          temperature: options.temperature,
          timeoutMs: options.timeoutMs,
        });
        if (res.text) {
          return {
            provider: 'groq',
            model: res.model,
            text: res.text,
            totalTokens: res.totalTokens,
            requestId: res.requestId,
            fallbackUsed: attempts.length > 0,
            attempts,
          };
        }
        throw new GroqApiError('Empty Groq response', {
          status: 503,
          reason: 'server_error',
          model: res.model,
        });
      }

      const res = await callOpenAiChat({
        endpointTag: options.endpointTag,
        messages: options.messages as OpenAiChatMessage[],
        jsonMode: options.jsonMode,
        maxTokens: options.maxTokens,
        temperature: options.temperature,
        timeoutMs: options.timeoutMs,
      });
      if (res.text) {
        return {
          provider: 'openai',
          model: res.model,
          text: res.text,
          totalTokens: res.totalTokens,
          requestId: res.requestId,
          fallbackUsed: attempts.length > 0,
          attempts,
        };
      }
      throw new OpenAiApiError('Empty OpenAI response', {
        status: 503,
        reason: 'server_error',
        model: res.model,
      });
    } catch (err) {
      const norm = normalizeProviderError(provider, err);
      attempts.push({
        provider,
        model: norm.model,
        status: norm.status,
        code: norm.code,
        reason: norm.reason,
        requestId: norm.requestId,
      });

      // STRICT RULE: Never retry or fail over on invalid_request (400) or invalid_key (401/403)
      if (!isFailoverEligibleReason(norm.reason)) {
        console.info(
          `[ai-router] endpoint=${options.endpointTag} provider=${provider} failed with non-retryable reason=${norm.reason} status=${norm.status ?? 'n/a'}; halting failover`
        );
        throw new RoutedAiFailure({
          primaryReason: norm.reason,
          lastProvider: provider,
          status: norm.status,
          code: norm.code,
          requestId: norm.requestId,
          safeMessage: formatSafeProviderError(provider, norm.reason),
          attempts,
        });
      }

      console.info(
        `[ai-router] endpoint=${options.endpointTag} provider=${provider} failed with ${norm.reason} (status=${norm.status ?? 'n/a'}); attempting next configured backup provider`
      );
    }
  }

  if (!attemptedAtLeastOne && attempts.length === 0) {
    throw new RoutedAiFailure({
      primaryReason: 'not_configured',
      lastProvider: null,
      status: null,
      code: null,
      requestId: null,
      safeMessage: formatSafeProviderError(null, 'not_configured'),
      attempts,
    });
  }

  const last = attempts[attempts.length - 1];
  const groqAttempted = attempts.some((a) => a.provider === 'groq');
  throw new RoutedAiFailure({
    primaryReason: last?.reason || 'api_error',
    lastProvider: last?.provider || null,
    status: last?.status ?? null,
    code: last?.code ?? null,
    requestId: last?.requestId ?? null,
    safeMessage:
      attempts.length >= 2 && groqAttempted
        ? 'Primary (Gemini) and backup (Groq) AI providers are temporarily unavailable or rate-limited. Shopcart free catalog search remains active.'
        : formatSafeProviderError(last?.provider || null, last?.reason || 'api_error'),
    attempts,
  });
}

/**
 * Route Speech-to-Text: Gemini (gemini-3.5-transcribe) -> Groq (whisper-large-v3-turbo) -> Optional OpenAI
 */
export async function runRoutedAiTranscribe(options: {
  audioBuffer: Buffer;
  mimeType: string;
  fileName: string;
  language?: string;
}): Promise<{
  provider: AiProviderId;
  model: string;
  text: string;
  detectedLanguage: 'ml' | 'en' | 'mixed';
  fallbackUsed: boolean;
}> {
  const attempts: ProviderAttemptRecord[] = [];
  const order: AiProviderId[] = getOpenAiConfig().apiKey
    ? ['gemini', 'groq', 'openai']
    : ['gemini', 'groq'];

  // Whisper APIs only accept 2-letter ISO codes ('ml' or 'en'); omit for 'auto'/'mixed'
  const whisperLang =
    options.language === 'ml' || options.language === 'en' ? options.language : undefined;

  for (const provider of order) {
    if (provider === 'gemini') {
      const gCfg = getGeminiConfig();
      if (!gCfg.apiKey || !gCfg.sttModel) continue;
    }
    if (provider === 'groq') {
      const qCfg = getGroqConfig();
      if (!qCfg.apiKey || !qCfg.sttModel) continue;
    }
    if (provider === 'openai') {
      const oCfg = getOpenAiConfig();
      if (!oCfg.apiKey || !oCfg.sttModel) continue;
    }

    try {
      if (provider === 'gemini') {
        const res = await callGeminiTranscribe({
          audioBuffer: options.audioBuffer,
          mimeType: options.mimeType,
          language: options.language,
        });
        return {
          provider: 'gemini',
          model: res.model,
          text: res.text,
          detectedLanguage: res.detectedLanguage,
          fallbackUsed: attempts.length > 0,
        };
      }
      if (provider === 'groq') {
        const res = await callGroqTranscribe({ ...options, language: whisperLang });
        const hasMl = /[\u0D00-\u0D7F]/.test(res.text);
        const hasEn = /[A-Za-z]/.test(res.text);
        return {
          provider: 'groq',
          model: res.model,
          text: res.text,
          detectedLanguage: hasMl && hasEn ? 'mixed' : hasMl ? 'ml' : 'en',
          fallbackUsed: attempts.length > 0,
        };
      }
      const res = await callOpenAiTranscribe({ ...options, language: whisperLang });
      const hasMl = /[\u0D00-\u0D7F]/.test(res.text);
      const hasEn = /[A-Za-z]/.test(res.text);
      return {
        provider: 'openai',
        model: res.model,
        text: res.text,
        detectedLanguage: hasMl && hasEn ? 'mixed' : hasMl ? 'ml' : 'en',
        fallbackUsed: attempts.length > 0,
      };
    } catch (err) {
      const norm = normalizeProviderError(provider, err);
      attempts.push({
        provider,
        model: norm.model,
        status: norm.status,
        code: norm.code,
        reason: norm.reason,
        requestId: norm.requestId,
      });
      if (!isFailoverEligibleReason(norm.reason)) {
        throw new RoutedAiFailure({
          primaryReason: norm.reason,
          lastProvider: provider,
          status: norm.status,
          code: norm.code,
          requestId: norm.requestId,
          safeMessage: formatSafeProviderError(provider, norm.reason),
          attempts,
        });
      }
    }
  }

  const last = attempts[attempts.length - 1];
  throw new RoutedAiFailure({
    primaryReason: last?.reason || 'not_configured',
    lastProvider: last?.provider || null,
    status: last?.status ?? null,
    code: last?.code ?? null,
    requestId: last?.requestId ?? null,
    safeMessage: formatSafeProviderError(last?.provider || null, last?.reason || 'not_configured'),
    attempts,
  });
}

/**
 * Route Text-to-Speech: Gemini (gemini-3.8-flash-lite-tts WAV) -> Optional OpenAI (MP3)
 */
export async function runRoutedAiSpeak(options: {
  text: string;
  voice?: string;
  language?: string;
}): Promise<{
  provider: AiProviderId;
  model: string;
  audioBuffer: Buffer;
  contentType: string;
  detectedLanguage: 'ml' | 'en' | 'mixed';
  fallbackUsed: boolean;
}> {
  const attempts: ProviderAttemptRecord[] = [];
  const order: AiProviderId[] = getOpenAiConfig().apiKey ? ['gemini', 'openai'] : ['gemini'];

  for (const provider of order) {
    if (provider === 'gemini') {
      const gCfg = getGeminiConfig();
      if (!gCfg.apiKey || !gCfg.ttsModel) continue;
    }
    if (provider === 'openai') {
      const oCfg = getOpenAiConfig();
      if (!oCfg.apiKey || !oCfg.ttsModel) continue;
    }

    try {
      if (provider === 'gemini') {
        const res = await callGeminiSpeak({
          text: options.text,
          voice: options.voice,
          language: options.language,
        });
        return {
          provider: 'gemini',
          model: res.model,
          audioBuffer: res.audioBuffer,
          contentType: res.contentType,
          detectedLanguage: res.detectedLanguage,
          fallbackUsed: attempts.length > 0,
        };
      }
      const res = await callOpenAiSpeak({ text: options.text, voice: options.voice });
      const hasMl = /[\u0D00-\u0D7F]/.test(options.text);
      const hasEn = /[A-Za-z]/.test(options.text);
      return {
        provider: 'openai',
        model: res.model,
        audioBuffer: res.audioBuffer,
        contentType: res.contentType,
        detectedLanguage: hasMl && hasEn ? 'mixed' : hasMl ? 'ml' : 'en',
        fallbackUsed: attempts.length > 0,
      };
    } catch (err) {
      const norm = normalizeProviderError(provider, err);
      attempts.push({
        provider,
        model: norm.model,
        status: norm.status,
        code: norm.code,
        reason: norm.reason,
        requestId: norm.requestId,
      });
      if (!isFailoverEligibleReason(norm.reason)) {
        throw new RoutedAiFailure({
          primaryReason: norm.reason,
          lastProvider: provider,
          status: norm.status,
          code: norm.code,
          requestId: norm.requestId,
          safeMessage: formatSafeProviderError(provider, norm.reason),
          attempts,
        });
      }
    }
  }

  const last = attempts[attempts.length - 1];
  throw new RoutedAiFailure({
    primaryReason: last?.reason || 'not_configured',
    lastProvider: last?.provider || null,
    status: last?.status ?? null,
    code: last?.code ?? null,
    requestId: last?.requestId ?? null,
    safeMessage: formatSafeProviderError(last?.provider || null, last?.reason || 'not_configured'),
    attempts,
  });
}

/**
 * Route Vision Product Identification: Gemini Vision Primary -> Groq Vision Fallback -> Optional OpenAI Vision
 */
export async function runRoutedAiVision(options: {
  mimeType: string;
  imageBuffer: Buffer;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{ provider: AiProviderId; model: string; text: string; fallbackUsed: boolean }> {
  const attempts: ProviderAttemptRecord[] = [];
  const groqCfg = getGroqConfig();
  const openAiCfg = getOpenAiConfig();

  const order: AiProviderId[] = ['gemini'];
  if (groqCfg.apiKey && groqCfg.visionModel) {
    order.push('groq');
  }
  if (openAiCfg.apiKey) {
    order.push('openai');
  }

  for (const provider of order) {
    if (provider === 'gemini' && !getGeminiConfig().apiKey) continue;
    if (provider === 'groq' && (!groqCfg.apiKey || !groqCfg.visionModel)) continue;
    if (provider === 'openai' && !openAiCfg.apiKey) continue;

    try {
      if (provider === 'gemini') {
        const res = await callGeminiChat({
          endpointTag: 'image-search',
          model: getGeminiConfig().visionModel,
          jsonMode: true,
          maxTokens: 550,
          messages: [
            { role: 'system', content: options.systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: options.userPrompt },
                {
                  type: 'image_base64',
                  mimeType: options.mimeType,
                  data: options.imageBuffer.toString('base64'),
                },
              ],
            },
          ],
        });
        return {
          provider: 'gemini',
          model: res.model,
          text: res.text,
          fallbackUsed: attempts.length > 0,
        };
      }

      const dataUri = `data:${options.mimeType};base64,${options.imageBuffer.toString('base64')}`;

      if (provider === 'groq') {
        const res = await callGroqChat({
          endpointTag: 'image-search',
          model: groqCfg.visionModel,
          jsonMode: true,
          maxTokens: 550,
          temperature: 0.1,
          messages: [
            { role: 'system', content: options.systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: options.userPrompt },
                { type: 'image_url', image_url: { url: dataUri } },
              ],
            },
          ],
        });
        return {
          provider: 'groq',
          model: res.model,
          text: res.text,
          fallbackUsed: attempts.length > 0,
        };
      }

      const res = await callOpenAiChat({
        endpointTag: 'image-search',
        model: openAiCfg.visionModel,
        jsonMode: true,
        maxTokens: 450,
        temperature: 0.1,
        messages: [
          { role: 'system', content: options.systemPrompt },
          {
            role: 'user',
            content: [
              { type: 'text', text: options.userPrompt },
              { type: 'image_url', image_url: { url: dataUri, detail: 'low' } },
            ],
          },
        ],
      });
      return {
        provider: 'openai',
        model: res.model,
        text: res.text,
        fallbackUsed: attempts.length > 0,
      };
    } catch (err) {
      const norm = normalizeProviderError(provider, err);
      attempts.push({
        provider,
        model: norm.model,
        status: norm.status,
        code: norm.code,
        reason: norm.reason,
        requestId: norm.requestId,
      });
      if (!isFailoverEligibleReason(norm.reason)) {
        throw new RoutedAiFailure({
          primaryReason: norm.reason,
          lastProvider: provider,
          status: norm.status,
          code: norm.code,
          requestId: norm.requestId,
          safeMessage: formatSafeProviderError(provider, norm.reason),
          attempts,
        });
      }
    }
  }

  const last = attempts[attempts.length - 1];
  throw new RoutedAiFailure({
    primaryReason: last?.reason || 'not_configured',
    lastProvider: last?.provider || null,
    status: last?.status ?? null,
    code: last?.code ?? null,
    requestId: last?.requestId ?? null,
    safeMessage: formatSafeProviderError(last?.provider || null, last?.reason || 'not_configured'),
    attempts,
  });
}
