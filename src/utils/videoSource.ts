/**
 * Clean Video-Only URL Parser & Validator for Shopcart Product Videos.
 *
 * Guarantees:
 * - Never renders Instagram embeds (Instagram embeds force Instagram-controlled logos,
 *   profile headers, "View Profile", and "Open on Instagram" links that cannot be removed).
 * - Rejects data:/blob:/javascript:/vbscript: URLs (no video file uploads or base64 blobs).
 * - Supports:
 *   1) Direct HTML5 video URLs (.mp4, .webm, .mov, .m4v, .ogv, or direct video CDN URLs)
 *   2) Clean video hosting embeds (Cloudflare Stream, Mux Player, Bunny Stream, Vimeo clean, YouTube nocookie)
 */

export type CleanVideoKind = 'direct' | 'embed';

export interface ParsedCleanVideoSuccess {
  valid: true;
  kind: CleanVideoKind;
  canonicalUrl: string;
  playUrl: string;
  providerLabel: string;
}

export interface ParsedCleanVideoFailure {
  valid: false;
  isInstagramUrl?: boolean;
  error: string;
}

export type ParsedCleanVideoResult = ParsedCleanVideoSuccess | ParsedCleanVideoFailure;

const INSTAGRAM_HOSTS = new Set([
  'instagram.com',
  'www.instagram.com',
  'm.instagram.com',
  'instagr.am',
  'www.instagr.am',
]);

const DIRECT_VIDEO_EXT_REGEX = /\.(mp4|webm|mov|m4v|ogv)(?:$|\?)/i;

export function isUnsafeVideoUrlScheme(raw: string): boolean {
  const lower = String(raw || '').trim().toLowerCase();
  return (
    lower.startsWith('data:') ||
    lower.startsWith('blob:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:')
  );
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed || isUnsafeVideoUrlScheme(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isInstagramLink(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || isUnsafeVideoUrlScheme(trimmed)) return false;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase();
    return INSTAGRAM_HOSTS.has(host) || host.endsWith('.instagram.com');
  } catch {
    return false;
  }
}

export function parseCleanVideoUrl(rawUrl: string): ParsedCleanVideoResult {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a direct video URL or supported clean embed URL.' };
  }

  if (isUnsafeVideoUrlScheme(trimmed)) {
    return {
      valid: false,
      error: 'Direct file uploads and data/blob URLs are not allowed. Use a hosted HTTPS video URL.',
    };
  }

  let parsed: URL;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProto);
  } catch {
    return {
      valid: false,
      error: 'Enter a valid HTTPS direct video URL (.mp4, .webm, .mov) or supported clean embed URL.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only HTTPS/HTTP video URLs are supported.' };
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || '';

  // Explicitly block Instagram URLs with a clear explanation (never silently show Instagram-branded iframes)
  if (INSTAGRAM_HOSTS.has(host) || host.endsWith('.instagram.com')) {
    return {
      valid: false,
      isInstagramUrl: true,
      error:
        'Instagram Reel URLs cannot be displayed as a completely clean video-only player because Instagram embeds include Instagram logos, profile headers, and links that cannot be removed. Please use a direct video URL (.mp4, .webm, .mov) or a clean video host (Cloudflare Stream, Mux, Bunny Stream, or Vimeo).',
    };
  }

  // 1. Direct HTML5 video files (.mp4, .webm, .mov, .m4v, .ogv)
  if (DIRECT_VIDEO_EXT_REGEX.test(pathname)) {
    return {
      valid: true,
      kind: 'direct',
      canonicalUrl: parsed.toString(),
      playUrl: parsed.toString(),
      providerLabel: 'Direct Video',
    };
  }

  // 2. Direct video CDN delivery streams (Cloudinary video, Pexels video, Coverr, Mux/Cloudflare direct MP4)
  const isDirectVideoCdn =
    (host === 'res.cloudinary.com' && pathname.includes('/video/upload/')) ||
    host === 'videos.pexels.com' ||
    host === 'player.vimeo.com' && pathname.includes('/progressive_redirect/') ||
    (host.endsWith('.b-cdn.net') && !pathname.endsWith('/')) ||
    (host.endsWith('.r2.dev') && !pathname.endsWith('/')) ||
    (host === 'cdn.coverr.co' && pathname.includes('/videos/'));

  if (isDirectVideoCdn) {
    return {
      valid: true,
      kind: 'direct',
      canonicalUrl: parsed.toString(),
      playUrl: parsed.toString(),
      providerLabel: 'Direct Video Stream',
    };
  }

  // 3. Cloudflare Stream clean embed
  if (
    host === 'iframe.cloudflarestream.com' ||
    host === 'watch.cloudflarestream.com' ||
    /^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(host)
  ) {
    const segs = pathname.split('/').filter(Boolean);
    const streamId = segs[0];
    if (streamId) {
      const embedHost = host === 'watch.cloudflarestream.com' ? 'iframe.cloudflarestream.com' : host;
      const cleanEmbed = `https://${embedHost}/${streamId}/iframe?controls=true&preload=metadata`;
      return {
        valid: true,
        kind: 'embed',
        canonicalUrl: parsed.toString(),
        playUrl: cleanEmbed,
        providerLabel: 'Cloudflare Stream',
      };
    }
  }

  // 4. Mux Player clean embed
  if (host === 'player.mux.com') {
    const playbackId = pathname.split('/').filter(Boolean)[0];
    if (playbackId) {
      return {
        valid: true,
        kind: 'embed',
        canonicalUrl: `https://player.mux.com/${playbackId}`,
        playUrl: `https://player.mux.com/${playbackId}`,
        providerLabel: 'Mux Player',
      };
    }
  }

  // 5. Bunny Stream clean embed
  if (host === 'iframe.mediadelivery.net') {
    const match = pathname.match(/^\/(?:embed|play)\/([^/]+)\/([^/]+)/i);
    if (match && match[1] && match[2]) {
      const cleanEmbed = `https://iframe.mediadelivery.net/embed/${match[1]}/${match[2]}?autoplay=false&loop=true&muted=false&preload=true&responsive=true`;
      return {
        valid: true,
        kind: 'embed',
        canonicalUrl: `https://iframe.mediadelivery.net/embed/${match[1]}/${match[2]}`,
        playUrl: cleanEmbed,
        providerLabel: 'Bunny Stream',
      };
    }
  }

  // 6. Vimeo clean video-only embed (hides title, byline, portrait, badge, DNT)
  if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
    const match = pathname.match(/(?:\/video\/|\/)(\d{5,15})/);
    if (match && match[1]) {
      const id = match[1];
      return {
        valid: true,
        kind: 'embed',
        canonicalUrl: `https://vimeo.com/${id}`,
        playUrl: `https://player.vimeo.com/video/${id}?title=0&byline=0&portrait=0&badge=0&dnt=1&transparent=0`,
        providerLabel: 'Vimeo Clean Player',
      };
    }
  }

  // 7. YouTube clean privacy-enhanced embed
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be' ||
    host === 'www.youtube-nocookie.com'
  ) {
    let ytId = '';
    if (host === 'youtu.be') {
      ytId = pathname.split('/').filter(Boolean)[0] || '';
    } else if (pathname.startsWith('/watch')) {
      ytId = parsed.searchParams.get('v') || '';
    } else {
      const m = pathname.match(/^\/(?:embed|shorts)\/([A-Za-z0-9_-]{11})/);
      if (m && m[1]) ytId = m[1];
    }
    if (/^[A-Za-z0-9_-]{11}$/.test(ytId)) {
      return {
        valid: true,
        kind: 'embed',
        canonicalUrl: `https://www.youtube.com/watch?v=${ytId}`,
        playUrl: `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1&playsinline=1`,
        providerLabel: 'YouTube Clean Embed',
      };
    }
  }

  return {
    valid: false,
    error:
      'Unsupported video link. Paste a direct video URL ending in .mp4, .webm, or .mov, or a clean embed link from Cloudflare Stream, Mux, Bunny Stream, Vimeo, or YouTube.',
  };
}
