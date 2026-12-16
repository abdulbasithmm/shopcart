// Server-side Voice Audio Validation, Language Normalization & Natural Speech Preparation
//
// Security & Accuracy Guarantees:
// 1. Validates MIME type, base64 encoding, pre-allocation size (<= 8 MB), and binary container
//    magic bytes (WebM, OGG, WAV, MP4/M4A, MP3, FLAC, AAC) before calling AI providers.
// 2. Normalizes language hints strictly against an allowlist to prevent prompt injection.
// 3. Discards raw audio buffers immediately after transcription (never stored on disk or DB).
// 4. Cleans Markdown, URLs, and currency symbols so Malayalam, English, and mixed responses
//    sound natural when synthesized.

export type VoiceLanguageMode = 'auto' | 'ml' | 'en' | 'mixed';

export const MAX_VOICE_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB

export interface AllowedAudioFormat {
  fileName: string;
  normalizedMime: string;
}

const ALLOWED_AUDIO_MIMES: Record<string, AllowedAudioFormat> = {
  'audio/webm': { fileName: 'voice.webm', normalizedMime: 'audio/webm' },
  'video/webm': { fileName: 'voice.webm', normalizedMime: 'audio/webm' },
  'audio/mp4': { fileName: 'voice.mp4', normalizedMime: 'audio/mp4' },
  'video/mp4': { fileName: 'voice.mp4', normalizedMime: 'audio/mp4' },
  'audio/m4a': { fileName: 'voice.m4a', normalizedMime: 'audio/mp4' },
  'audio/x-m4a': { fileName: 'voice.m4a', normalizedMime: 'audio/mp4' },
  'audio/aac': { fileName: 'voice.aac', normalizedMime: 'audio/aac' },
  'audio/mpeg': { fileName: 'voice.mp3', normalizedMime: 'audio/mpeg' },
  'audio/mp3': { fileName: 'voice.mp3', normalizedMime: 'audio/mpeg' },
  'audio/wav': { fileName: 'voice.wav', normalizedMime: 'audio/wav' },
  'audio/wave': { fileName: 'voice.wav', normalizedMime: 'audio/wav' },
  'audio/x-wav': { fileName: 'voice.wav', normalizedMime: 'audio/wav' },
  'audio/ogg': { fileName: 'voice.ogg', normalizedMime: 'audio/ogg' },
  'audio/opus': { fileName: 'voice.ogg', normalizedMime: 'audio/ogg' },
  'audio/flac': { fileName: 'voice.flac', normalizedMime: 'audio/flac' },
};

export interface ValidatedAudioPayload {
  ok: true;
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
}

export interface InvalidAudioPayload {
  ok: false;
  error: string;
}

/**
 * Checks known binary audio container signatures so spoofed HTML/text/executables are rejected.
 */
function hasRecognizedAudioSignature(buf: Buffer): boolean {
  if (!buf || buf.length < 12) return false;

  // WebM / Matroska (EBML header: 1A 45 DF A3)
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return true;
  }

  // OGG / Opus ("OggS")
  if (buf.toString('ascii', 0, 4) === 'OggS') {
    return true;
  }

  // WAV ("RIFF" .... "WAVE")
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    return true;
  }

  // FLAC ("fLaC")
  if (buf.toString('ascii', 0, 4) === 'fLaC') {
    return true;
  }

  // MP4 / M4A (ISO BMFF "ftyp" at offset 4)
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    return true;
  }

  // MP3 with ID3 tag ("ID3") or MPEG/ADTS sync frame (FF Ex / FF Fx)
  if (buf.toString('ascii', 0, 3) === 'ID3') {
    return true;
  }
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
    return true;
  }

  return false;
}

export function validateUploadedAudio(
  rawMimeInput: unknown,
  rawBase64Input: unknown
): ValidatedAudioPayload | InvalidAudioPayload {
  const rawMime = String(rawMimeInput || 'audio/webm')
    .toLowerCase()
    .split(';')[0]
    .trim();

  const matchedFormat = ALLOWED_AUDIO_MIMES[rawMime];
  if (!matchedFormat) {
    return {
      ok: false,
      error:
        'Unsupported audio format. Please record using a supported browser microphone or type your message.',
    };
  }

  if (typeof rawBase64Input !== 'string' || !rawBase64Input.trim()) {
    return {
      ok: false,
      error: 'No recorded audio payload received.',
    };
  }

  const trimmed = rawBase64Input.trim();
  const dataUriMatch = /^data:([a-zA-Z0-9/+.-]+)(?:;[^,]*)?;base64,(.+)$/s.exec(trimmed);
  if (dataUriMatch) {
    const uriMime = dataUriMatch[1].toLowerCase().trim();
    if (!ALLOWED_AUDIO_MIMES[uriMime]) {
      return {
        ok: false,
        error: 'Unsupported audio format in recording payload.',
      };
    }
  }

  const cleanBase64 = (dataUriMatch ? dataUriMatch[2] : trimmed).replace(/\s+/g, '');
  if (!cleanBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    return {
      ok: false,
      error: 'Invalid audio payload. Please record again or type your message.',
    };
  }

  // Pre-check byte size before Buffer allocation to protect server memory
  const estimatedBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (estimatedBytes > MAX_VOICE_AUDIO_BYTES + 1024) {
    return {
      ok: false,
      error: 'Audio recording is too large (max 8 MB). Please record a shorter message.',
    };
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (!buffer.length || buffer.length > MAX_VOICE_AUDIO_BYTES) {
    return {
      ok: false,
      error: 'Audio recording must be non-empty and under 8 MB.',
    };
  }

  if (!hasRecognizedAudioSignature(buffer)) {
    return {
      ok: false,
      error:
        'The uploaded file is not a valid audio recording. Please record using your microphone or type your message.',
    };
  }

  return {
    ok: true,
    buffer,
    mimeType: matchedFormat.normalizedMime,
    fileName: matchedFormat.fileName,
    sizeBytes: buffer.length,
  };
}

/**
 * Strictly maps user-supplied language hints to a safe allowlisted mode.
 */
export function normalizeVoiceLanguage(raw: unknown): VoiceLanguageMode {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'ml' || val === 'ml-in' || val === 'malayalam') return 'ml';
  if (val === 'en' || val === 'en-in' || val === 'en-us' || val === 'english') return 'en';
  if (val === 'mixed' || val === 'manglish' || val === 'ml-en' || val === 'en-ml') return 'mixed';
  return 'auto';
}

export function detectSpokenScriptLanguage(text: string): 'ml' | 'en' | 'mixed' {
  const malayalamChars = (text.match(/[\u0D00-\u0D7F]/g) || []).length;
  const latinChars = (text.match(/[A-Za-z]/g) || []).length;
  if (malayalamChars >= 4 && latinChars >= 4) return 'mixed';
  if (malayalamChars >= 2) return 'ml';
  return 'en';
}

/**
 * Converts Markdown chat replies into natural, clean speech text for Malayalam, English,
 * and mixed-language voice synthesis without reading raw formatting symbols or URLs aloud.
 */
export function prepareTextForSpeech(
  rawText: string,
  requestedLanguage?: VoiceLanguageMode
): {
  spokenText: string;
  detectedLanguage: 'ml' | 'en' | 'mixed';
  styleHint: string;
} {
  let clean = String(rawText || '')
    // Replace fenced code blocks with a brief verbal placeholder
    .replace(/```[\s\S]*?```/g, ' code snippet. ')
    // Turn Markdown links [label](url) into just label
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    // Remove bare URLs so TTS does not spell out https://...
    .replace(/https?:\/\/\S+/gi, '')
    // Remove internal brackets if any slipped through
    .replace(/\[Shown products?[^\]]*\]/gi, '')
    // Replace Markdown list markers with natural pauses
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    // Remove Markdown emphasis & heading symbols
    .replace(/[*_`#>~|]+/g, ' ')
    // Normalize INR currency for natural pronunciation
    .replace(/₹\s*(\d[\d,]*)/g, (_m, amount) => {
      const hasMl = /[\u0D00-\u0D7F]/.test(rawText);
      return hasMl ? `${amount} രൂപ` : `${amount} rupees`;
    })
    // Normalize whitespace & line breaks into natural pauses
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ', ')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);

  if (!clean) {
    clean = '';
  }

  const detectedLanguage =
    requestedLanguage && requestedLanguage !== 'auto'
      ? requestedLanguage
      : detectSpokenScriptLanguage(clean);

  const styleHint =
    detectedLanguage === 'ml'
      ? 'Warm, clear, natural Malayalam conversational voice at a comfortable pace'
      : detectedLanguage === 'mixed'
        ? 'Natural, friendly Indian bilingual voice speaking smooth mixed Malayalam and English clearly'
        : 'Warm, clear, friendly Indian English shopping assistant voice at a natural pace';

  return {
    spokenText: clean,
    detectedLanguage,
    styleHint,
  };
}
