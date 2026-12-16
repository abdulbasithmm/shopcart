// Centralized, Non-Blocking Environment Variable Validation & Safe Defaults for Shopcart AI
//
// Rules enforced:
// 1. GEMINI_API_KEY is the ONLY required AI provider secret (and even if absent, the server
//    starts cleanly and falls back to Shopcart's free catalog search without blocking deployment).
// 2. GROQ_API_KEY and OPENAI_API_KEY are strictly OPTIONAL. Providers are only used when a valid,
//    non-placeholder key is configured.
// 3. All model and voice settings (GEMINI_MODEL, GEMINI_FALLBACK_MODEL, GEMINI_VISION_MODEL,
//    GEMINI_STT_MODEL, GEMINI_TTS_MODEL, GEMINI_TTS_VOICE, GROQ_MODEL, GROQ_FALLBACK_MODEL,
//    GROQ_STT_MODEL, GROQ_MAX_TOKENS) are strictly OPTIONAL with currently supported safe defaults.
// 4. Missing or disabled voice configuration NEVER disables or blocks text chat.
// 5. Never invent API keys or log/expose raw secret values.

export const AI_DEFAULT_MODELS = {
  gemini: {
    chat: 'gemini-4-hydrogen',
    fallback: 'gemini-3.1-flash-lite',
    secondaryFallback: 'gemini-3.5-flash-lite',
    vision: 'gemini-4-hydrogen',
    stt: 'gemini-3.5-transcribe',
    tts: 'gemini-3.8-flash-lite-tts',
    ttsVoice: 'Kore',
  },
  groq: {
    chat: 'openai/gpt-oss-120b',
    fallback: 'openai/gpt-oss-20b',
    vision: 'meta-llama/llama-4-scout-17b-16e-instruct',
    stt: 'whisper-large-v3-turbo',
    maxTokens: 900,
  },
  openai: {
    chat: 'gpt-4.1-mini',
    fallback: 'gpt-4o-mini',
    vision: 'gpt-4.1-mini',
    stt: 'gpt-4o-mini-transcribe',
    tts: 'gpt-4o-mini-tts',
    ttsVoice: 'alloy',
    maxTokens: 900,
  },
} as const;

export const ALLOWED_GEMINI_TTS_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
export const ALLOWED_OPENAI_TTS_VOICES = new Set([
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

// Deprecated Gemini models that must never be sent to the API if left over in legacy env vars
const DEPRECATED_GEMINI_MODEL_PREFIXES = [
  'gemini-1.0',
  'gemini-1.5',
  'gemini-2.0',
  'gemini-2.5',
  'gemini-pro',
];

// Paid-only Gemini models that must NOT be called automatically unless ALLOW_PAID_AI_MODELS=true
const PAID_ONLY_GEMINI_MODELS = new Set([
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-3',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
  'genie-4',
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
]);

// Deprecated / retired Groq models (llama-3.3-70b-versatile and llama-3.1-8b-instant retired Aug 2026)
const DEPRECATED_GROQ_MODELS = new Set([
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'llama3-70b-8192',
  'llama3-8b-8192',
  'llama-3.2-1b-preview',
  'llama-3.2-3b-preview',
  'llama-3.2-11b-vision-preview',
  'llama-3.2-90b-vision-preview',
  'mixtral-8x7b-32768',
  'gemma2-9b-it',
]);

const PLACEHOLDER_EXACT_VALUES = new Set([
  '',
  'none',
  'null',
  'undefined',
  'false',
  'disabled',
  'off',
  'placeholder',
  'changeme',
  'replace_me',
  'replace-me',
  'optional',
  'my_gemini_api_key',
  'my_groq_api_key',
  'my_openai_api_key',
  'your_api_key',
  'your_api_key_here',
  'your-api-key',
  'your-api-key-here',
]);

const DISABLED_FEATURE_VALUES = new Set(['none', 'off', 'false', 'disabled', 'null']);

function stripWrappingQuotes(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Validates an API key string without ever inventing secrets.
 * Rejects empty values, common placeholder strings, whitespace-containing values,
 * and implausibly short strings (< 16 chars).
 */
export function sanitizeApiKey(
  raw: string | undefined,
  options?: { minLength?: number; expectedPrefix?: string }
): string {
  // Remove wrapping quotes and accidental embedded newlines from dashboard paste
  let clean = stripWrappingQuotes(String(raw || '').replace(/[\r\n]+/g, ''));
  if (!clean) return '';

  // Clean accidental "Bearer ..." or "KEY_NAME=..." paste mistakes without inventing secrets
  if (/^bearer\s+/i.test(clean)) {
    clean = stripWrappingQuotes(clean.replace(/^bearer\s+/i, ''));
  } else if (/^[A-Z0-9_]{3,40}=\S+/.test(clean)) {
    clean = stripWrappingQuotes(clean.slice(clean.indexOf('=') + 1));
  }

  const lower = clean.toLowerCase();
  if (
    PLACEHOLDER_EXACT_VALUES.has(lower) ||
    lower.startsWith('your-') ||
    lower.startsWith('your_') ||
    lower.startsWith('replace-') ||
    lower.startsWith('replace_') ||
    lower.startsWith('<') ||
    lower.includes('example-key') ||
    lower.includes('example_key') ||
    lower.includes('placeholder') ||
    /\s/.test(clean)
  ) {
    return '';
  }

  const minLength = options?.minLength ?? 16;
  if (clean.length < minLength) {
    return '';
  }

  if (options?.expectedPrefix && !clean.startsWith(options.expectedPrefix)) {
    return '';
  }

  return clean;
}

function isDeprecatedGeminiModel(modelId: string): boolean {
  const lower = modelId.trim().toLowerCase();
  return DEPRECATED_GEMINI_MODEL_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}-`)
  );
}

function isPaidOnlyGeminiModel(modelId: string): boolean {
  const lower = modelId.trim().toLowerCase();
  return PAID_ONLY_GEMINI_MODELS.has(lower);
}

function isDeprecatedGroqModel(modelId: string): boolean {
  return DEPRECATED_GROQ_MODELS.has(modelId.trim().toLowerCase());
}

function isPaidAiAllowed(): boolean {
  return stripWrappingQuotes(process.env.ALLOW_PAID_AI_MODELS || '').toLowerCase() === 'true';
}

function isOpenAiFallbackOptedIn(): boolean {
  return stripWrappingQuotes(process.env.ENABLE_OPENAI_FALLBACK || '').toLowerCase() === 'true';
}

function resolveOptionalGeminiModel(
  rawValue: string | undefined,
  defaultModel: string,
  allowDisable = false
): string {
  const clean = stripWrappingQuotes(rawValue || '');
  if (!clean) return defaultModel;

  const lower = clean.toLowerCase();
  if (allowDisable && DISABLED_FEATURE_VALUES.has(lower)) {
    return '';
  }

  if (
    PLACEHOLDER_EXACT_VALUES.has(lower) ||
    /\s/.test(clean) ||
    isDeprecatedGeminiModel(clean) ||
    (!isPaidAiAllowed() && isPaidOnlyGeminiModel(clean))
  ) {
    return defaultModel;
  }

  return clean;
}

function resolveOptionalGroqModel(
  rawValue: string | undefined,
  defaultModel: string,
  allowDisable = false
): string {
  const clean = stripWrappingQuotes(rawValue || '');
  if (!clean) return defaultModel;

  const lower = clean.toLowerCase();
  if (allowDisable && DISABLED_FEATURE_VALUES.has(lower)) {
    return '';
  }

  if (PLACEHOLDER_EXACT_VALUES.has(lower) || /\s/.test(clean) || isDeprecatedGroqModel(clean)) {
    return defaultModel;
  }

  return clean;
}

function resolveOptionalStandardModel(
  rawValue: string | undefined,
  defaultModel: string,
  allowDisable = false
): string {
  const clean = stripWrappingQuotes(rawValue || '');
  if (!clean) return defaultModel;

  const lower = clean.toLowerCase();
  if (allowDisable && DISABLED_FEATURE_VALUES.has(lower)) {
    return '';
  }

  if (PLACEHOLDER_EXACT_VALUES.has(lower) || /\s/.test(clean)) {
    return defaultModel;
  }

  return clean;
}

export interface ValidatedGeminiEnv {
  apiKey: string;
  chatModel: string;
  fallbackModel: string;
  visionModel: string;
  sttModel: string;
  ttsModel: string;
  ttsVoice: string;
  voiceSttConfigured: boolean;
  voiceTtsConfigured: boolean;
}

export interface ValidatedGroqEnv {
  apiKey: string;
  chatModel: string;
  fallbackModel: string;
  visionModel: string;
  sttModel: string;
  maxTokens: number;
  voiceSttConfigured: boolean;
}

export interface ValidatedOpenAiEnv {
  apiKey: string;
  chatModel: string;
  fallbackModel: string;
  visionModel: string;
  sttModel: string;
  ttsModel: string;
  ttsVoice: string;
  maxTokens: number;
  voiceSttConfigured: boolean;
  voiceTtsConfigured: boolean;
}

const GEMINI_SERVER_ENV_KEYS = [
  'GEMINI_API_KEY',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_AI_API_KEY',
  'GOOGLE_GEMINI_API_KEY',
  'GEMINI_KEY',
] as const;

function resolveServerGeminiKey(): {
  apiKey: string;
  matchedEnvVar: string | null;
  hasRawValue: boolean;
} {
  let hasRawValue = false;
  for (const envName of GEMINI_SERVER_ENV_KEYS) {
    const raw = process.env[envName];
    if (raw && raw.trim()) {
      hasRawValue = true;
      const valid = sanitizeApiKey(raw, { minLength: 16 });
      if (valid) {
        return { apiKey: valid, matchedEnvVar: envName, hasRawValue: true };
      }
    }
  }
  return { apiKey: '', matchedEnvVar: null, hasRawValue };
}

export function getValidatedGeminiEnv(): ValidatedGeminiEnv {
  const { apiKey } = resolveServerGeminiKey();
  const chatModel = resolveOptionalGeminiModel(
    process.env.GEMINI_MODEL,
    AI_DEFAULT_MODELS.gemini.chat,
    false
  );
  const fallbackModel = resolveOptionalGeminiModel(
    process.env.GEMINI_FALLBACK_MODEL,
    AI_DEFAULT_MODELS.gemini.fallback,
    false
  );
  const visionModel = resolveOptionalGeminiModel(
    process.env.GEMINI_VISION_MODEL,
    chatModel || AI_DEFAULT_MODELS.gemini.vision,
    false
  );
  // Voice models are strictly optional: missing => safe default; explicitly 'disabled'/'off'/'none' => disabled cleanly
  const sttModel = resolveOptionalGeminiModel(
    process.env.GEMINI_STT_MODEL,
    AI_DEFAULT_MODELS.gemini.stt,
    true
  );
  const ttsModel = resolveOptionalGeminiModel(
    process.env.GEMINI_TTS_MODEL,
    AI_DEFAULT_MODELS.gemini.tts,
    true
  );
  const rawVoice = stripWrappingQuotes(process.env.GEMINI_TTS_VOICE || '');
  const ttsVoice = ALLOWED_GEMINI_TTS_VOICES.has(rawVoice)
    ? rawVoice
    : AI_DEFAULT_MODELS.gemini.ttsVoice;

  return {
    apiKey,
    chatModel,
    fallbackModel,
    visionModel,
    sttModel,
    ttsModel,
    ttsVoice,
    voiceSttConfigured: Boolean(apiKey && sttModel),
    voiceTtsConfigured: Boolean(apiKey && ttsModel),
  };
}

export function getValidatedGroqEnv(): ValidatedGroqEnv {
  // GROQ_API_KEY is strictly optional; only use Groq when a valid non-placeholder key is configured.
  const apiKey = sanitizeApiKey(process.env.GROQ_API_KEY, { minLength: 16 });
  const chatModel = resolveOptionalGroqModel(
    process.env.GROQ_MODEL,
    AI_DEFAULT_MODELS.groq.chat,
    false
  );
  const fallbackModel = resolveOptionalGroqModel(
    process.env.GROQ_FALLBACK_MODEL,
    AI_DEFAULT_MODELS.groq.fallback,
    false
  );
  const visionModel = resolveOptionalGroqModel(
    process.env.GROQ_VISION_MODEL,
    AI_DEFAULT_MODELS.groq.vision,
    true
  );
  const sttModel = resolveOptionalGroqModel(
    process.env.GROQ_STT_MODEL,
    AI_DEFAULT_MODELS.groq.stt,
    true
  );
  const parsedMaxTokens = Number.parseInt(
    stripWrappingQuotes(process.env.GROQ_MAX_TOKENS || '') || String(AI_DEFAULT_MODELS.groq.maxTokens),
    10
  );
  const maxTokens = Number.isFinite(parsedMaxTokens)
    ? Math.max(150, Math.min(2048, parsedMaxTokens))
    : AI_DEFAULT_MODELS.groq.maxTokens;

  return {
    apiKey,
    chatModel,
    fallbackModel,
    visionModel,
    sttModel,
    maxTokens,
    voiceSttConfigured: Boolean(apiKey && sttModel),
  };
}

export function getValidatedOpenAiEnv(): ValidatedOpenAiEnv {
  // OPENAI_API_KEY is strictly optional AND paid — never invoked automatically unless ENABLE_OPENAI_FALLBACK=true.
  const rawValidatedKey = sanitizeApiKey(process.env.OPENAI_API_KEY, { minLength: 16 });
  const apiKey = isOpenAiFallbackOptedIn() ? rawValidatedKey : '';
  const chatModel = resolveOptionalStandardModel(
    process.env.OPENAI_MODEL,
    AI_DEFAULT_MODELS.openai.chat,
    false
  );
  const fallbackModel = resolveOptionalStandardModel(
    process.env.OPENAI_FALLBACK_MODEL,
    AI_DEFAULT_MODELS.openai.fallback,
    false
  );
  const visionModel = resolveOptionalStandardModel(
    process.env.OPENAI_VISION_MODEL,
    chatModel || AI_DEFAULT_MODELS.openai.vision,
    false
  );
  const sttModel = resolveOptionalStandardModel(
    process.env.OPENAI_STT_MODEL,
    AI_DEFAULT_MODELS.openai.stt,
    true
  );
  const ttsModel = resolveOptionalStandardModel(
    process.env.OPENAI_TTS_MODEL,
    AI_DEFAULT_MODELS.openai.tts,
    true
  );
  const rawVoice = stripWrappingQuotes(process.env.OPENAI_TTS_VOICE || '').toLowerCase();
  const ttsVoice = ALLOWED_OPENAI_TTS_VOICES.has(rawVoice)
    ? rawVoice
    : AI_DEFAULT_MODELS.openai.ttsVoice;
  const parsedMaxTokens = Number.parseInt(
    stripWrappingQuotes(process.env.OPENAI_MAX_TOKENS || '') ||
      String(AI_DEFAULT_MODELS.openai.maxTokens),
    10
  );
  const maxTokens = Number.isFinite(parsedMaxTokens)
    ? Math.max(150, Math.min(1800, parsedMaxTokens))
    : AI_DEFAULT_MODELS.openai.maxTokens;

  return {
    apiKey,
    chatModel,
    fallbackModel,
    visionModel,
    sttModel,
    ttsModel,
    ttsVoice,
    maxTokens,
    voiceSttConfigured: Boolean(apiKey && sttModel),
    voiceTtsConfigured: Boolean(apiKey && ttsModel),
  };
}

export interface AiEnvValidationSummary {
  requiredSecrets: {
    GEMINI_API_KEY: boolean;
  };
  optionalSecrets: {
    GROQ_API_KEY: boolean;
    OPENAI_API_KEY: boolean;
  };
  keyDiagnostic: {
    geminiKeyState: 'valid' | 'missing' | 'invalid_format_or_placeholder';
    matchedGeminiEnvVar: string | null;
    groqKeyState: 'valid' | 'missing' | 'invalid_format_or_placeholder';
  };
  textChatReady: boolean;
  voiceReady: {
    stt: boolean;
    tts: boolean;
  };
  activeChain: string[];
  warnings: string[];
}

/**
 * Returns a non-blocking, secret-free validation summary for diagnostics and startup checks.
 * Never throws or blocks deployment when optional variables are missing.
 */
export function validateAiEnvConfig(): AiEnvValidationSummary {
  const geminiKeyInfo = resolveServerGeminiKey();
  const gemini = getValidatedGeminiEnv();
  const groq = getValidatedGroqEnv();
  const openai = getValidatedOpenAiEnv();

  const warnings: string[] = [];

  if (!gemini.apiKey) {
    warnings.push(
      geminiKeyInfo.hasRawValue
        ? 'GEMINI_API_KEY is present in the environment but appears to be a placeholder or invalid format; using free catalog fallback.'
        : 'GEMINI_API_KEY is not configured. Shopcart will continue running with free catalog fallback.'
    );
  }

  const rawGroq = stripWrappingQuotes(process.env.GROQ_API_KEY || '');
  if (rawGroq && !groq.apiKey) {
    warnings.push(
      'GROQ_API_KEY appears to be a placeholder or invalid format; optional Groq backup is disabled.'
    );
  }

  const rawGeminiModel = stripWrappingQuotes(process.env.GEMINI_MODEL || '');
  if (rawGeminiModel && isDeprecatedGeminiModel(rawGeminiModel)) {
    warnings.push(
      `Deprecated GEMINI_MODEL "${rawGeminiModel}" was ignored; using safe default "${AI_DEFAULT_MODELS.gemini.chat}".`
    );
  }
  if (rawGeminiModel && !isPaidAiAllowed() && isPaidOnlyGeminiModel(rawGeminiModel)) {
    warnings.push(
      `Paid-only GEMINI_MODEL "${rawGeminiModel}" was blocked by free-tier protection; using "${AI_DEFAULT_MODELS.gemini.chat}".`
    );
  }

  const rawGroqModel = stripWrappingQuotes(process.env.GROQ_MODEL || '');
  if (rawGroqModel && isDeprecatedGroqModel(rawGroqModel)) {
    warnings.push(
      `Deprecated GROQ_MODEL "${rawGroqModel}" was replaced with active default "${AI_DEFAULT_MODELS.groq.chat}".`
    );
  }
  const rawGroqFallback = stripWrappingQuotes(process.env.GROQ_FALLBACK_MODEL || '');
  if (rawGroqFallback && isDeprecatedGroqModel(rawGroqFallback)) {
    warnings.push(
      `Deprecated GROQ_FALLBACK_MODEL "${rawGroqFallback}" was replaced with active default "${AI_DEFAULT_MODELS.groq.fallback}".`
    );
  }

  const activeChain: string[] = [];
  if (gemini.apiKey) activeChain.push('gemini');
  if (groq.apiKey) activeChain.push('groq');
  if (openai.apiKey) activeChain.push('openai');
  activeChain.push('free-catalog-fallback');

  return {
    requiredSecrets: {
      GEMINI_API_KEY: Boolean(gemini.apiKey),
    },
    optionalSecrets: {
      GROQ_API_KEY: Boolean(groq.apiKey),
      OPENAI_API_KEY: Boolean(openai.apiKey),
    },
    keyDiagnostic: {
      geminiKeyState: gemini.apiKey
        ? 'valid'
        : geminiKeyInfo.hasRawValue
          ? 'invalid_format_or_placeholder'
          : 'missing',
      matchedGeminiEnvVar: geminiKeyInfo.matchedEnvVar,
      groqKeyState: groq.apiKey
        ? 'valid'
        : rawGroq
          ? 'invalid_format_or_placeholder'
          : 'missing',
    },
    textChatReady: Boolean(gemini.apiKey || groq.apiKey || openai.apiKey),
    voiceReady: {
      stt: gemini.voiceSttConfigured || groq.voiceSttConfigured || openai.voiceSttConfigured,
      tts: gemini.voiceTtsConfigured || openai.voiceTtsConfigured,
    },
    activeChain,
    warnings,
  };
}
