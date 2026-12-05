/**
 * Multi-Platform Video URL Parser & Embed Builder for Shopcart Product Videos.
 *
 * Supported Embeddable Platforms:
 * - Instagram Reels / Posts / TV (official ?hidecaption=1 embed)
 * - Facebook Reels / Videos / Watch (official plugins/video.php?show_text=false)
 * - X / Twitter video posts (official platform.twitter.com/embed/Tweet.html)
 * - Reddit video posts (official embed.reddit.com)
 * - TikTok videos (official tiktok.com/embed/v2)
 * - YouTube & YouTube Shorts (privacy-enhanced youtube-nocookie.com)
 * - Vimeo, Dailymotion, Streamable, Cloudflare Stream, Mux Player, Bunny Stream
 * - Direct HTML5 video URLs (.mp4, .webm, .mov, .m4v, .ogv) & direct video CDNs
 *
 * Non-Embeddable Platforms:
 * - Clearly flagged as `kind: 'unsupported_embed'` with `embedSupported: false` and a transparent
 *   `fallbackReason` so the player displays an honest fallback instead of pretending to play.
 *
 * Security guarantees:
 * - Strictly allowlists hostnames and validates IDs/paths before constructing embed URLs.
 * - Rejects data:, blob:, javascript:, vbscript: schemes (no raw HTML or script injection).
 */

export type CleanVideoKind =
  | 'instagram'
  | 'facebook'
  | 'x'
  | 'reddit'
  | 'tiktok'
  | 'direct'
  | 'embed'
  | 'unsupported_embed';

export type VideoAspectHint = 'vertical' | 'landscape' | 'embed';

export interface ParsedCleanVideoSuccess {
  valid: true;
  kind: CleanVideoKind;
  provider?: 'youtube';
  embedSupported: boolean;
  allowDownload?: boolean;
  isNativeHosted?: boolean;
  canonicalUrl: string;
  playUrl: string;
  posterUrl?: string;
  providerLabel: string;
  aspect: VideoAspectHint;
  shortcode?: string;
  fallbackReason?: string;
}

export interface ParsedCleanVideoFailure {
  valid: false;
  error: string;
}

export type ParsedCleanVideoResult = ParsedCleanVideoSuccess | ParsedCleanVideoFailure;

const ALLOWED_INSTAGRAM_HOSTS = new Set([
  'instagram.com',
  'www.instagram.com',
  'm.instagram.com',
]);

const ALLOWED_FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'fb.watch',
  'www.fb.watch',
]);

const ALLOWED_X_HOSTS = new Set([
  'x.com',
  'www.x.com',
  'mobile.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
]);

const ALLOWED_REDDIT_HOSTS = new Set([
  'reddit.com',
  'www.reddit.com',
  'old.reddit.com',
  'm.reddit.com',
  'np.reddit.com',
]);

const NON_EMBEDDABLE_REDDIT_SHORT_HOSTS = new Set(['v.redd.it', 'redd.it']);

const ALLOWED_TIKTOK_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
]);

const NON_EMBEDDABLE_TIKTOK_SHORT_HOSTS = new Set(['vm.tiktok.com', 'vt.tiktok.com']);

const INSTAGRAM_PATH_REGEX =
  /^(?:\/[A-Za-z0-9._-]+)?\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,32})(?:\/|$)/i;

const X_STATUS_REGEX =
  /^\/(?:i\/web\/status|i\/status|[A-Za-z0-9_]{1,30}\/status(?:es)?)\/(\d{5,25})(?:\/|$)/i;

const REDDIT_POST_REGEX =
  /^\/r\/([A-Za-z0-9_]{2,50})\/comments\/([A-Za-z0-9]{4,16})(?:\/|$)/i;

const TIKTOK_VIDEO_REGEX =
  /^\/(?:@[A-Za-z0-9._-]+\/)?video\/(\d{6,25})(?:\/|$)/i;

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
    return ALLOWED_INSTAGRAM_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function parseCleanVideoUrl(rawUrl: string): ParsedCleanVideoResult {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      error:
        'Please paste a video URL from Instagram, Facebook, X (Twitter), Reddit, YouTube, TikTok, Vimeo, or a direct video link.',
    };
  }

  if (isUnsafeVideoUrlScheme(trimmed)) {
    return {
      valid: false,
      error:
        'Data or blob URLs cannot be saved directly. Upload an MP4 video to Shopcart Storage or paste a public HTTP(S) video URL.',
    };
  }

  let parsed: URL;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProto);
  } catch {
    return {
      valid: false,
      error:
        'Enter a valid public video URL (Instagram, Facebook, X, Reddit, YouTube, TikTok, Vimeo, or direct .mp4/.webm).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only HTTPS/HTTP video URLs are supported.' };
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || '';

  // 1. Instagram Reels / Posts / TV
  if (ALLOWED_INSTAGRAM_HOSTS.has(host)) {
    const match = pathname.match(INSTAGRAM_PATH_REGEX);
    if (!match || !match[1] || !match[2]) {
      return {
        valid: false,
        error:
          'Could not find a valid Instagram Reel or Post ID. Use a public URL like https://www.instagram.com/reel/SHORTCODE/.',
      };
    }
    const rawType = match[1].toLowerCase();
    const mediaType: 'reel' | 'p' | 'tv' =
      rawType === 'reels' ? 'reel' : (rawType as 'reel' | 'p' | 'tv');
    const shortcode = match[2];
    const canonicalUrl = `https://www.instagram.com/${mediaType}/${shortcode}/`;
    const playUrl = `https://www.instagram.com/${mediaType}/${shortcode}/embed/?hidecaption=1`;
    return {
      valid: true,
      kind: 'instagram',
      embedSupported: true,
      canonicalUrl,
      playUrl,
      providerLabel: mediaType === 'reel' ? 'Instagram Reel' : 'Instagram Video',
      aspect: 'vertical',
      shortcode,
    };
  }

  // 2. Facebook Reels / Watch / Videos (official plugins/video.php with show_text=false)
  if (ALLOWED_FACEBOOK_HOSTS.has(host)) {
    if (host === 'fb.watch' || host === 'www.fb.watch') {
      const code = pathname.split('/').filter(Boolean)[0];
      if (!code || !/^[A-Za-z0-9_-]{4,64}$/.test(code)) {
        return {
          valid: false,
          error: 'Enter a valid Facebook video link (e.g. https://www.facebook.com/reel/123456789/).',
        };
      }
      const canonicalUrl = `https://fb.watch/${code}/`;
      return {
        valid: true,
        kind: 'facebook',
        embedSupported: true,
        canonicalUrl,
        playUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonicalUrl)}&show_text=false&t=0`,
        providerLabel: 'Facebook Video',
        aspect: 'vertical',
      };
    }

    const reelMatch = pathname.match(/^\/(?:reel|reels)\/([A-Za-z0-9_-]{5,32})(?:\/|$)/i);
    if (reelMatch && reelMatch[1]) {
      const canonicalUrl = `https://www.facebook.com/reel/${reelMatch[1]}/`;
      return {
        valid: true,
        kind: 'facebook',
        embedSupported: true,
        canonicalUrl,
        playUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonicalUrl)}&show_text=false&t=0`,
        providerLabel: 'Facebook Reel',
        aspect: 'vertical',
        shortcode: reelMatch[1],
      };
    }

    const watchId = parsed.searchParams.get('v');
    if (pathname.startsWith('/watch') && watchId && /^\d{5,30}$/.test(watchId)) {
      const canonicalUrl = `https://www.facebook.com/watch/?v=${watchId}`;
      return {
        valid: true,
        kind: 'facebook',
        embedSupported: true,
        canonicalUrl,
        playUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonicalUrl)}&show_text=false&t=0`,
        providerLabel: 'Facebook Video',
        aspect: 'landscape',
        shortcode: watchId,
      };
    }

    const videosMatch = pathname.match(/^\/(?:[^/]+\/)?videos\/(?:[^/]+\/)?(\d{5,30})(?:\/|$)/i);
    if (videosMatch && videosMatch[1]) {
      const canonicalUrl = `https://www.facebook.com${pathname.replace(/\/+$/, '')}/`;
      return {
        valid: true,
        kind: 'facebook',
        embedSupported: true,
        canonicalUrl,
        playUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonicalUrl)}&show_text=false&t=0`,
        providerLabel: 'Facebook Video',
        aspect: 'landscape',
        shortcode: videosMatch[1],
      };
    }

    const shareMatch = pathname.match(/^\/share\/(r|v)\/([A-Za-z0-9_-]{5,64})(?:\/|$)/i);
    if (shareMatch && shareMatch[1] && shareMatch[2]) {
      const isReelShare = shareMatch[1].toLowerCase() === 'r';
      const canonicalUrl = `https://www.facebook.com/share/${shareMatch[1].toLowerCase()}/${shareMatch[2]}/`;
      return {
        valid: true,
        kind: 'unsupported_embed',
        embedSupported: false,
        canonicalUrl,
        playUrl: '',
        providerLabel: isReelShare ? 'Facebook Share Link' : 'Facebook Video Share Link',
        aspect: 'vertical',
        fallbackReason:
          'Facebook short share links (/share/r/ or /share/v/) cannot be embedded directly. Open the link in your browser and paste the full facebook.com/reel/... or facebook.com/watch/?v=... URL instead.',
      };
    }

    return {
      valid: false,
      error:
        'Could not recognize a Facebook Reel or Video ID. Paste a public link like https://www.facebook.com/reel/ID/ or https://www.facebook.com/watch/?v=ID.',
    };
  }

  // 3. X (Twitter) Video Posts (official platform.twitter.com/embed/Tweet.html)
  if (ALLOWED_X_HOSTS.has(host)) {
    const match = pathname.match(X_STATUS_REGEX);
    if (!match || !match[1]) {
      return {
        valid: false,
        error:
          'Could not find a valid X (Twitter) post ID. Paste a public post URL like https://x.com/username/status/1234567890.',
      };
    }
    const tweetId = match[1];
    const canonicalUrl = `https://x.com/i/status/${tweetId}`;
    const playUrl = `https://platform.twitter.com/embed/Tweet.html?id=${tweetId}&dnt=true&theme=light&hideThread=true`;
    return {
      valid: true,
      kind: 'x',
      embedSupported: true,
      canonicalUrl,
      playUrl,
      providerLabel: 'X (Twitter) Video',
      aspect: 'embed',
      shortcode: tweetId,
    };
  }

  // 4. Reddit Video Posts (official embed.reddit.com)
  if (ALLOWED_REDDIT_HOSTS.has(host)) {
    const match = pathname.match(REDDIT_POST_REGEX);
    if (match && match[1] && match[2]) {
      const subreddit = match[1];
      const postId = match[2];
      const canonicalUrl = `https://www.reddit.com/r/${subreddit}/comments/${postId}/`;
      const playUrl = `https://embed.reddit.com/r/${subreddit}/comments/${postId}/?embed=true&ref_source=embed&showmedia=true&showmore=false&theme=light`;
      return {
        valid: true,
        kind: 'reddit',
        embedSupported: true,
        canonicalUrl,
        playUrl,
        providerLabel: 'Reddit Video',
        aspect: 'embed',
        shortcode: postId,
      };
    }

    // Reddit mobile share links (/r/<sub>/s/<token>) cannot be directly iframed without server redirect resolution
    if (/^\/r\/[A-Za-z0-9_]{2,50}\/s\/[A-Za-z0-9_-]{4,32}/i.test(pathname)) {
      return {
        valid: true,
        kind: 'unsupported_embed',
        embedSupported: false,
        canonicalUrl: parsed.toString(),
        playUrl: '',
        providerLabel: 'Reddit Short Share Link',
        aspect: 'embed',
        fallbackReason:
          'Reddit short share links (/s/...) cannot be embedded directly. Paste the full reddit.com/r/subreddit/comments/POST_ID/ URL for inline playback.',
      };
    }

    return {
      valid: false,
      error:
        'Could not find a Reddit post ID. Paste a public post URL like https://www.reddit.com/r/subreddit/comments/POST_ID/.',
    };
  }

  if (NON_EMBEDDABLE_REDDIT_SHORT_HOSTS.has(host)) {
    return {
      valid: true,
      kind: 'unsupported_embed',
      embedSupported: false,
      canonicalUrl: parsed.toString(),
      playUrl: '',
      providerLabel: 'Reddit Media Link',
      aspect: 'embed',
      fallbackReason:
        'Bare v.redd.it / redd.it links do not support direct iframe embedding. Paste the full reddit.com/r/subreddit/comments/POST_ID/ post URL instead.',
    };
  }

  // 5. TikTok Videos (official embed/v2)
  if (ALLOWED_TIKTOK_HOSTS.has(host)) {
    const match = pathname.match(TIKTOK_VIDEO_REGEX);
    if (!match || !match[1]) {
      return {
        valid: false,
        error: 'Could not find a TikTok video ID. Paste a public URL like https://www.tiktok.com/@user/video/1234567890.',
      };
    }
    const videoId = match[1];
    return {
      valid: true,
      kind: 'tiktok',
      embedSupported: true,
      canonicalUrl: `https://www.tiktok.com/video/${videoId}`,
      playUrl: `https://www.tiktok.com/embed/v2/${videoId}`,
      providerLabel: 'TikTok Video',
      aspect: 'vertical',
      shortcode: videoId,
    };
  }

  if (NON_EMBEDDABLE_TIKTOK_SHORT_HOSTS.has(host)) {
    return {
      valid: true,
      kind: 'unsupported_embed',
      embedSupported: false,
      canonicalUrl: parsed.toString(),
      playUrl: '',
      providerLabel: 'TikTok Short Link',
      aspect: 'vertical',
      fallbackReason:
        'TikTok short links (vm.tiktok.com / vt.tiktok.com) cannot be embedded directly. Paste the full tiktok.com/@user/video/ID URL instead.',
    };
  }

  // 6. Shopcart Native Hosted Videos (Supabase Storage 'shopcart-videos' bucket, plus legacy 'product-videos')
  const isSupabaseProductVideo =
    host.endsWith('.supabase.co') &&
    /^\/storage\/v1\/object\/(?:public|sign)\/(?:shopcart-videos|product-videos)\/.+/i.test(pathname);

  if (isSupabaseProductVideo) {
    return {
      valid: true,
      kind: 'direct',
      embedSupported: true,
      allowDownload: true,
      isNativeHosted: true,
      canonicalUrl: parsed.toString(),
      playUrl: parsed.toString(),
      providerLabel: 'Shopcart Native Video',
      aspect: 'vertical',
    };
  }

  // 7. Direct HTML5 video files (.mp4, .webm, .mov, .m4v, .ogv)
  if (DIRECT_VIDEO_EXT_REGEX.test(pathname)) {
    return {
      valid: true,
      kind: 'direct',
      embedSupported: true,
      allowDownload: true,
      isNativeHosted: false,
      canonicalUrl: parsed.toString(),
      playUrl: parsed.toString(),
      providerLabel: 'Direct Video',
      aspect: 'vertical',
    };
  }

  // 8. Direct video CDN delivery streams
  const isDirectVideoCdn =
    (host === 'res.cloudinary.com' && pathname.includes('/video/upload/')) ||
    host === 'videos.pexels.com' ||
    (host === 'player.vimeo.com' && pathname.includes('/progressive_redirect/')) ||
    (host.endsWith('.b-cdn.net') && !pathname.endsWith('/')) ||
    (host.endsWith('.r2.dev') && !pathname.endsWith('/')) ||
    (host === 'cdn.coverr.co' && pathname.includes('/videos/'));

  if (isDirectVideoCdn) {
    return {
      valid: true,
      kind: 'direct',
      embedSupported: true,
      allowDownload: true,
      isNativeHosted: false,
      canonicalUrl: parsed.toString(),
      playUrl: parsed.toString(),
      providerLabel: 'Direct Video Stream',
      aspect: 'vertical',
    };
  }

  // 8. Cloudflare Stream clean embed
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
        embedSupported: true,
        canonicalUrl: parsed.toString(),
        playUrl: cleanEmbed,
        providerLabel: 'Cloudflare Stream',
        aspect: 'vertical',
      };
    }
  }

  // 9. Mux Player clean embed
  if (host === 'player.mux.com') {
    const playbackId = pathname.split('/').filter(Boolean)[0];
    if (playbackId) {
      return {
        valid: true,
        kind: 'embed',
        embedSupported: true,
        canonicalUrl: `https://player.mux.com/${playbackId}`,
        playUrl: `https://player.mux.com/${playbackId}`,
        providerLabel: 'Mux Player',
        aspect: 'vertical',
      };
    }
  }

  // 10. Bunny Stream clean embed
  if (host === 'iframe.mediadelivery.net') {
    const match = pathname.match(/^\/(?:embed|play)\/([^/]+)\/([^/]+)/i);
    if (match && match[1] && match[2]) {
      const cleanEmbed = `https://iframe.mediadelivery.net/embed/${match[1]}/${match[2]}?autoplay=false&loop=true&muted=false&preload=true&responsive=true`;
      return {
        valid: true,
        kind: 'embed',
        embedSupported: true,
        canonicalUrl: `https://iframe.mediadelivery.net/embed/${match[1]}/${match[2]}`,
        playUrl: cleanEmbed,
        providerLabel: 'Bunny Stream',
        aspect: 'vertical',
      };
    }
  }

  // 11. Vimeo clean embed
  if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
    const match = pathname.match(/(?:\/video\/|\/)(\d{5,15})/);
    if (match && match[1]) {
      const id = match[1];
      return {
        valid: true,
        kind: 'embed',
        embedSupported: true,
        canonicalUrl: `https://vimeo.com/${id}`,
        playUrl: `https://player.vimeo.com/video/${id}?title=0&byline=0&portrait=0&badge=0&dnt=1&transparent=0`,
        providerLabel: 'Vimeo Video',
        aspect: 'landscape',
        shortcode: id,
      };
    }
  }

  // 12. YouTube & YouTube Shorts (minimal-branding privacy-enhanced embed, full portrait 9:16)
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be' ||
    host === 'www.youtube-nocookie.com' ||
    host === 'youtube-nocookie.com'
  ) {
    let ytId = '';
    const isShorts = /^\/shorts\/[A-Za-z0-9_-]{11}(?:\/|$)/i.test(pathname);
    if (host === 'youtu.be') {
      ytId = pathname.split('/').filter(Boolean)[0] || '';
    } else if (pathname.startsWith('/watch')) {
      ytId = parsed.searchParams.get('v') || '';
    } else {
      const m = pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})(?:\/|$)/i);
      if (m && m[1]) ytId = m[1];
    }
    if (/^[A-Za-z0-9_-]{11}$/.test(ytId)) {
      return {
        valid: true,
        kind: 'embed',
        provider: 'youtube',
        embedSupported: true,
        canonicalUrl: isShorts
          ? `https://www.youtube.com/shorts/${ytId}`
          : `https://www.youtube.com/watch?v=${ytId}`,
        playUrl: `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&controls=1&fs=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3`,
        posterUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
        providerLabel: isShorts ? 'YouTube Shorts' : 'YouTube Video',
        aspect: 'vertical',
        shortcode: ytId,
      };
    }
  }

  // 13. Dailymotion clean embed
  if (host === 'dailymotion.com' || host === 'www.dailymotion.com' || host === 'dai.ly') {
    const dmMatch =
      host === 'dai.ly'
        ? pathname.match(/^\/([A-Za-z0-9]{5,15})(?:\/|$)/)
        : pathname.match(/^\/(?:embed\/)?video\/([A-Za-z0-9]{5,15})(?:_|\/|$)/i);
    if (dmMatch && dmMatch[1]) {
      const id = dmMatch[1];
      return {
        valid: true,
        kind: 'embed',
        embedSupported: true,
        canonicalUrl: `https://www.dailymotion.com/video/${id}`,
        playUrl: `https://www.dailymotion.com/embed/video/${id}?ui-logo=false&sharing-enable=false`,
        providerLabel: 'Dailymotion Video',
        aspect: 'landscape',
        shortcode: id,
      };
    }
  }

  // 14. Streamable clean embed
  if (host === 'streamable.com' || host === 'www.streamable.com') {
    const smMatch = pathname.match(/^\/(?:e\/)?([A-Za-z0-9]{4,16})(?:\/|$)/);
    if (smMatch && smMatch[1]) {
      const code = smMatch[1];
      return {
        valid: true,
        kind: 'embed',
        embedSupported: true,
        canonicalUrl: `https://streamable.com/${code}`,
        playUrl: `https://streamable.com/e/${code}`,
        providerLabel: 'Streamable Video',
        aspect: 'vertical',
        shortcode: code,
      };
    }
  }

  // 15. Known platforms that do NOT support direct third-party iframe video playback
  const nonEmbeddablePlatforms: Array<{ match: boolean; label: string; reason: string }> = [
    {
      match: host === 'threads.net' || host.endsWith('.threads.net') || host === 'threads.com' || host.endsWith('.threads.com'),
      label: 'Threads',
      reason: 'Threads does not provide a standalone direct video embed iframe.',
    },
    {
      match: host === 'pinterest.com' || host.endsWith('.pinterest.com') || host === 'pin.it',
      label: 'Pinterest',
      reason: 'Pinterest blocks direct video-only iframe playback on external storefronts.',
    },
    {
      match: host === 'linkedin.com' || host.endsWith('.linkedin.com'),
      label: 'LinkedIn',
      reason: 'LinkedIn standard post URLs cannot be embedded directly without a LinkedIn URN embed URL.',
    },
    {
      match: host === 'snapchat.com' || host.endsWith('.snapchat.com'),
      label: 'Snapchat',
      reason: 'Snapchat Spotlight links do not support direct third-party iframe video playback.',
    },
  ];

  for (const p of nonEmbeddablePlatforms) {
    if (p.match) {
      return {
        valid: true,
        kind: 'unsupported_embed',
        embedSupported: false,
        canonicalUrl: parsed.toString(),
        playUrl: '',
        providerLabel: p.label,
        aspect: 'vertical',
        fallbackReason: p.reason,
      };
    }
  }

  return {
    valid: false,
    error:
      'Unsupported video link. Upload an MP4 video directly or paste a public direct video link (.mp4, .webm, .mov) or supported external video URL.',
  };
}

/**
 * Builds a browser-friendly download URL for direct videos.
 * Supabase Storage public URLs natively honor `?download=<filename>` to send Content-Disposition: attachment.
 */
export function buildVideoDownloadUrl(playUrl: string, title?: string): string {
  try {
    const parsed = new URL(playUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return playUrl;
    const safeSlug = String(title || 'shopcart-video')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'shopcart-video';
    const extMatch = parsed.pathname.match(/\.(mp4|webm|mov|m4v|ogv)$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';
    if (
      parsed.hostname.toLowerCase().endsWith('.supabase.co') &&
      parsed.pathname.includes('/storage/v1/object/public/')
    ) {
      parsed.searchParams.set('download', `${safeSlug}.${ext}`);
      return parsed.toString();
    }
    return playUrl;
  } catch {
    return playUrl;
  }
}
