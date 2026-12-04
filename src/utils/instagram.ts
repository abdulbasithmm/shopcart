/**
 * Official Instagram Reel & Post URL validation and embed URL builder.
 *
 * Security & Compliance guarantees:
 * - Strictly allows only public Instagram hostnames over HTTP(S).
 * - Never scrapes Instagram, never downloads video files, and never uses raw HTML injection.
 * - Rejects data:/javascript:/blob: URLs and base64 payloads.
 * - Builds official Instagram embed iframe URLs solely from validated shortcodes.
 */

export type InstagramMediaType = 'reel' | 'p' | 'tv';

export interface ParsedInstagramUrlSuccess {
  valid: true;
  mediaType: InstagramMediaType;
  shortcode: string;
  canonicalUrl: string;
  embedUrl: string;
}

export interface ParsedInstagramUrlFailure {
  valid: false;
  error: string;
}

export type ParsedInstagramUrlResult = ParsedInstagramUrlSuccess | ParsedInstagramUrlFailure;

const ALLOWED_INSTAGRAM_HOSTS = new Set([
  'instagram.com',
  'www.instagram.com',
  'm.instagram.com',
  'instagr.am',
  'www.instagr.am',
]);

// Matches:
//   /reel/<shortcode>/
//   /reels/<shortcode>/
//   /p/<shortcode>/
//   /tv/<shortcode>/
//   /<username>/reel/<shortcode>/
//   /<username>/reels/<shortcode>/
//   /<username>/p/<shortcode>/
const INSTAGRAM_PATH_REGEX =
  /^\/(?:[A-Za-z0-9._]{1,64}\/)?(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,40})(?:\/.*)?$/i;

export function isBase64OrDataUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim().toLowerCase();
  return (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('vbscript:')
  );
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed || isBase64OrDataUrl(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseInstagramReelUrl(rawUrl: string): ParsedInstagramUrlResult {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Please paste an Instagram Reel URL.' };
  }

  if (isBase64OrDataUrl(trimmed)) {
    return {
      valid: false,
      error: 'Video files and data URLs are not supported. Paste a public Instagram Reel URL.',
    };
  }

  let parsed: URL;
  try {
    // Allow users who omit https:// (e.g. "instagram.com/reel/...")
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return {
      valid: false,
      error: 'Enter a valid Instagram URL (e.g. https://www.instagram.com/reel/ABC123xyz/).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      error: 'Only HTTPS Instagram Reel URLs are supported.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_INSTAGRAM_HOSTS.has(host)) {
    return {
      valid: false,
      error: 'URL must be an Instagram link (instagram.com/reel/... or instagram.com/p/...).',
    };
  }

  const match = parsed.pathname.match(INSTAGRAM_PATH_REGEX);
  if (!match || !match[1] || !match[2]) {
    return {
      valid: false,
      error:
        'Could not find a Reel or Post ID in this link. Use a public URL like https://www.instagram.com/reel/SHORTCODE/.',
    };
  }

  const rawType = match[1].toLowerCase();
  const mediaType: InstagramMediaType = rawType === 'reels' ? 'reel' : (rawType as InstagramMediaType);
  const shortcode = match[2];

  // Canonical public link + official Instagram captionless embed endpoint
  const canonicalUrl = `https://www.instagram.com/${mediaType}/${shortcode}/`;
  const embedUrl = `https://www.instagram.com/${mediaType}/${shortcode}/embed/?hidecaption=1`;

  return {
    valid: true,
    mediaType,
    shortcode,
    canonicalUrl,
    embedUrl,
  };
}

export function isInstagramUrl(rawUrl: string): boolean {
  return parseInstagramReelUrl(rawUrl).valid;
}
