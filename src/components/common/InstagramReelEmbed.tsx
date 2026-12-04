import React, { useEffect, useRef, useState } from 'react';
import { Film, Loader2, Play } from 'lucide-react';
import { isSafeHttpUrl, parseInstagramReelUrl } from '../../utils/instagram';

interface InstagramReelEmbedProps {
  url: string;
  title: string;
  thumbnailUrl?: string | null;
  productImageUrl?: string | null;
  /**
   * When true, automatically mounts the official embed iframe once the card
   * enters the viewport. When false (recommended for multi-card grids), shows
   * a lightweight lazy preview poster until the shopper taps Play.
   */
  autoLoadWhenVisible?: boolean;
  className?: string;
  theme?: 'dark' | 'light';
}

export const InstagramReelEmbed: React.FC<InstagramReelEmbedProps> = ({
  url,
  title,
  thumbnailUrl,
  productImageUrl,
  autoLoadWhenVisible = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [shouldLoadIframe, setShouldLoadIframe] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [embedFailed, setEmbedFailed] = useState(false);

  const parsed = parseInstagramReelUrl(url);
  const previewImage =
    (thumbnailUrl && isSafeHttpUrl(thumbnailUrl) ? thumbnailUrl : null) ||
    (productImageUrl && isSafeHttpUrl(productImageUrl) ? productImageUrl : null);

  // Reset embed state whenever the video URL changes
  useEffect(() => {
    setIframeLoaded(false);
    setEmbedFailed(false);
    setShouldLoadIframe(false);
  }, [url]);

  // Lazy-observe visibility before mounting any iframe
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      if (autoLoadWhenVisible) setShouldLoadIframe(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisible(true);
            if (autoLoadWhenVisible) {
              setShouldLoadIframe(true);
            }
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: '160px 0px', threshold: 0.1 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [autoLoadWhenVisible, url]);

  const handleTriggerPlay = () => {
    setShouldLoadIframe(true);
    setEmbedFailed(false);
  };

  // 1. Invalid URL or unavailable playback fallback (clean Shopcart UI, no extra external branding)
  if (!parsed.valid || embedFailed) {
    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/16] bg-slate-100 overflow-hidden flex flex-col items-center justify-center text-center p-6 ${className}`}
      >
        {previewImage && (
          <img
            src={previewImage}
            alt={title}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover opacity-25"
          />
        )}
        <div className="relative z-10 max-w-[240px] space-y-2.5">
          <div className="w-11 h-11 rounded-full bg-white border border-slate-200 flex items-center justify-center mx-auto text-slate-500 shadow-xs">
            <Film className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-slate-900 line-clamp-2">{title}</p>
          <p className="text-xs text-slate-600 leading-relaxed">
            This product video is currently unavailable for playback.
          </p>
        </div>
      </div>
    );
  }

  // 2. Lightweight lazy poster facade before mounting iframe (fast scrolling on mobile)
  if (!shouldLoadIframe || !isVisible) {
    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/16] bg-slate-100 overflow-hidden group ${className}`}
      >
        {previewImage ? (
          <img
            src={previewImage}
            alt={title}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-slate-100 via-slate-200/70 to-slate-200 flex items-center justify-center">
            <Film className="w-12 h-12 text-slate-400" />
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/45 via-slate-950/10 to-transparent" />

        <button
          type="button"
          onClick={handleTriggerPlay}
          aria-label={`Play product video: ${title}`}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0b5c37] focus-visible:ring-inset"
        >
          <span className="w-14 h-14 rounded-full bg-[#0b5c37] group-hover:bg-[#08482b] text-white shadow-lg flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
            <Play className="w-6 h-6 fill-white ml-0.5" />
          </span>
          <span className="text-xs font-semibold text-white tracking-wide drop-shadow-xs">
            Watch Video
          </span>
        </button>
      </div>
    );
  }

  // 3. Active official Instagram embed iframe (true 9:16 vertical aspect ratio, caption hidden via supported option)
  return (
    <div
      ref={containerRef}
      className={`relative w-full aspect-[9/16] bg-slate-100 overflow-hidden ${className}`}
    >
      {!iframeLoaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-100 text-slate-600">
          <Loader2 className="w-6 h-6 animate-spin text-[#0b5c37]" />
          <span className="text-xs font-medium">Loading video...</span>
        </div>
      )}

      <iframe
        key={parsed.embedUrl}
        src={parsed.embedUrl}
        title={title}
        loading="lazy"
        allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setIframeLoaded(true)}
        onError={() => setEmbedFailed(true)}
        className="w-full h-full border-0 bg-white block"
      />
    </div>
  );
};
