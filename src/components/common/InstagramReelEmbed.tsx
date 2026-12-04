import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Film, Loader2, Play, AlertCircle } from 'lucide-react';
import { isSafeHttpUrl, parseInstagramReelUrl } from '../../utils/instagram';

interface InstagramReelEmbedProps {
  url: string;
  title: string;
  thumbnailUrl?: string | null;
  productImageUrl?: string | null;
  /**
   * When true, automatically mounts the official Instagram embed iframe once
   * scrolled into the viewport (recommended ONLY for a single active spotlight video).
   * When false (default), renders a lightweight poster facade until the user taps Play,
   * keeping mobile feeds fast and avoiding loading every Instagram embed at once.
   */
  autoLoadWhenVisible?: boolean;
  /**
   * Controls container sizing so cards match both light storefront grids and dark Play spotlight.
   */
  theme?: 'light' | 'dark';
  className?: string;
}

export const InstagramReelEmbed: React.FC<InstagramReelEmbedProps> = ({
  url,
  title,
  thumbnailUrl,
  productImageUrl,
  autoLoadWhenVisible = false,
  theme = 'light',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const parsed = parseInstagramReelUrl(url);

  const [isVisible, setIsVisible] = useState(false);
  const [shouldLoadEmbed, setShouldLoadEmbed] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [embedFailed, setEmbedFailed] = useState(false);

  // Reset embed state when URL changes (e.g. switching active Reel in PlayPage)
  useEffect(() => {
    setIframeLoaded(false);
    setEmbedFailed(false);
    setShouldLoadEmbed(false);
  }, [url]);

  // Lazy IntersectionObserver so off-screen cards do zero work
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: '140px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [url]);

  // Only auto-mount iframe if explicitly requested AND scrolled into view AND URL is valid
  useEffect(() => {
    if (autoLoadWhenVisible && isVisible && parsed.valid && !embedFailed) {
      setShouldLoadEmbed(true);
    }
  }, [autoLoadWhenVisible, isVisible, parsed.valid, embedFailed]);

  const previewImage =
    (thumbnailUrl && isSafeHttpUrl(thumbnailUrl) ? thumbnailUrl : null) ||
    (productImageUrl && isSafeHttpUrl(productImageUrl) ? productImageUrl : null);

  const externalOpenUrl = parsed.valid
    ? parsed.canonicalUrl
    : isSafeHttpUrl(url)
    ? url.trim()
    : null;

  const isDark = theme === 'dark';

  // 1. Invalid URL or embed failure -> graceful fallback with thumbnail & Open on Instagram button
  if (!parsed.valid || embedFailed) {
    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/14] sm:aspect-[9/15] max-h-[520px] overflow-hidden flex flex-col items-center justify-center text-center p-5 ${
          isDark
            ? 'bg-slate-50 text-slate-700'
            : 'bg-slate-50 text-slate-900'
        } ${className}`}
      >
        {previewImage && (
          <img
            src={previewImage}
            alt={title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-30 scale-105"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-50 via-slate-50/80 to-slate-100/60" />

        <div className="relative z-10 max-w-xs space-y-3 flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-white/90 border border-slate-200 backdrop-blur-md flex items-center justify-center text-amber-800">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0b5c37]">
              Instagram Reel
            </p>
            <h4 className="text-sm font-bold text-slate-900 line-clamp-2">{title}</h4>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {!parsed.valid
                ? 'This Instagram Reel link is unavailable for embedded playback.'
                : 'Embedded playback is unavailable for this Reel.'}
            </p>
          </div>
          {externalOpenUrl && (
            <a
              href={externalOpenUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b5c37] text-white hover:bg-[#08482b] text-xs font-bold shadow-sm transition-colors"
            >
              <span>Open Reel on Instagram</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>
    );
  }

  // 2. Valid Instagram Reel URL, lazy facade before loading iframe (keeps mobile ultra-fast)
  if (!shouldLoadEmbed) {
    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/14] sm:aspect-[9/15] max-h-[520px] overflow-hidden bg-slate-50 flex flex-col justify-between group ${className}`}
      >
        {previewImage ? (
          <img
            src={previewImage}
            alt={title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0b5c37]/20 via-slate-50 to-slate-50" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/45" />

        {/* Top Badge Row */}
        <div className="relative z-10 p-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-slate-200 text-[10px] font-bold uppercase tracking-wider text-white">
            <Film className="w-3 h-3 text-[#0b5c37]" />
            <span>Instagram Reel</span>
          </span>

          <a
            href={parsed.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={`Open ${title} on Instagram`}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-slate-200 text-[10px] font-semibold text-white transition-colors"
          >
            <span>Instagram</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Center Play Trigger */}
        <div className="relative z-10 flex flex-col items-center justify-center px-4 text-center">
          <button
            type="button"
            onClick={() => setShouldLoadEmbed(true)}
            aria-label={`Play Instagram Reel: ${title}`}
            className="w-16 h-16 rounded-full bg-[#0b5c37] hover:bg-[#08482b] text-white shadow-xl ring-4 ring-[#0b5c37]/25 flex items-center justify-center transition-transform duration-200 group-hover:scale-105 cursor-pointer"
          >
            <Play className="w-7 h-7 fill-white ml-0.5" />
          </button>
          <span className="mt-3 px-3 py-1 rounded-full bg-black/60 backdrop-blur-xs text-[11px] font-bold text-white">
            Tap to Play Reel
          </span>
        </div>

        {/* Bottom Caption Preview */}
        <div className="relative z-10 p-3.5">
          <p className="text-xs font-bold text-slate-900 line-clamp-1 drop-shadow-xs">{title}</p>
        </div>
      </div>
    );
  }

  // 3. Active Official Instagram Embed iframe (lazy-loaded on demand)
  return (
    <div
      ref={containerRef}
      className={`relative w-full aspect-[9/14] sm:aspect-[9/15] max-h-[540px] overflow-hidden bg-slate-50 flex flex-col ${className}`}
    >
      {!iframeLoaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/95 text-slate-600">
          <Loader2 className="w-6 h-6 animate-spin text-[#0b5c37]" />
          <span className="text-[11px] font-medium">Loading Instagram Reel...</span>
        </div>
      )}

      <iframe
        src={parsed.embedUrl}
        title={title}
        loading="lazy"
        allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setIframeLoaded(true)}
        onError={() => setEmbedFailed(true)}
        className="w-full h-full border-0 bg-slate-50"
      />

      {/* Always-accessible graceful fallback bar if Instagram restricts embed on this Reel */}
      <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-[10px] text-slate-600 shrink-0">
        <span className="truncate">Embedded via Instagram</span>
        <a
          href={parsed.canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-bold text-[#0b5c37] hover:text-[#08482b] shrink-0"
        >
          <span>Open on Instagram</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
};
