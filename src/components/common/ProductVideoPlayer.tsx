import React, { useEffect, useRef, useState } from 'react';
import {
  Film,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { isSafeHttpUrl, parseCleanVideoUrl } from '../../utils/videoSource';

interface ProductVideoPlayerProps {
  url: string;
  title: string;
  thumbnailUrl?: string | null;
  productImageUrl?: string | null;
  /**
   * When true, mounts the player as soon as it scrolls into view (ideal for the active
   * showcase video on PlayPage). When false (recommended for multi-card grids), shows
   * a lightweight lazy preview poster until the shopper taps Play.
   */
  autoLoadWhenVisible?: boolean;
  className?: string;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const ProductVideoPlayer: React.FC<ProductVideoPlayerProps> = ({
  url,
  title,
  thumbnailUrl,
  productImageUrl,
  autoLoadWhenVisible = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [isVisible, setIsVisible] = useState(false);
  const [isActivated, setIsActivated] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const parsed = parseCleanVideoUrl(url);
  const posterImage =
    (thumbnailUrl && isSafeHttpUrl(thumbnailUrl) ? thumbnailUrl : null) ||
    (productImageUrl && isSafeHttpUrl(productImageUrl) ? productImageUrl : null);

  // Reset player state when video source changes
  useEffect(() => {
    setIsActivated(false);
    setIsPlaying(false);
    setIsBuffering(false);
    setIframeLoaded(false);
    setMediaError(false);
    setCurrentTime(0);
    setDuration(0);
  }, [url]);

  // Lazy-load on intersection
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      if (autoLoadWhenVisible) setIsActivated(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisible(true);
            if (autoLoadWhenVisible) {
              setIsActivated(true);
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

  const handleTogglePlay = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (video.paused) {
        await video.play();
      } else {
        video.pause();
      }
    } catch {
      // Fallback: if unmuted autoplay is blocked by browser, retry muted
      try {
        video.muted = true;
        setIsMuted(true);
        await video.play();
      } catch {
        setMediaError(true);
      }
    }
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    const nextTime = Number(e.target.value);
    if (Number.isFinite(nextTime)) {
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  };

  const handleFullscreen = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current as any;
    if (!video) return;
    if (typeof video.requestFullscreen === 'function') {
      video.requestFullscreen().catch(() => {});
    } else if (typeof video.webkitEnterFullscreen === 'function') {
      video.webkitEnterFullscreen();
    }
  };

  // 1. Unsupported / legacy URL or media playback failure:
  //    NEVER render an Instagram iframe, logo, username, or external redirect link.
  if (!parsed.valid || mediaError) {
    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/16] bg-slate-100 overflow-hidden flex flex-col items-center justify-center text-center p-6 ${className}`}
      >
        {posterImage && (
          <img
            src={posterImage}
            alt={title}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover opacity-30"
          />
        )}
        <div className="relative z-10 max-w-[240px] space-y-2.5 bg-white/90 backdrop-blur-xs border border-slate-200 rounded-xl p-4">
          <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto text-slate-500">
            <Film className="w-5 h-5" />
          </div>
          <p className="text-xs font-bold text-slate-900 line-clamp-2">{title}</p>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            Video stream unavailable. View the featured product below to order.
          </p>
        </div>
      </div>
    );
  }

  // 2. Lightweight lazy poster facade before activation (fast scrolling in grids)
  if (!isActivated || !isVisible) {
    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/16] bg-slate-100 overflow-hidden group ${className}`}
      >
        {posterImage ? (
          <img
            src={posterImage}
            alt={title}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-slate-100 via-slate-200/75 to-slate-200 flex items-center justify-center">
            <Film className="w-12 h-12 text-slate-400" />
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-transparent" />

        <button
          type="button"
          onClick={() => setIsActivated(true)}
          aria-label={`Play video: ${title}`}
          className="absolute inset-0 z-10 flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0b5c37] focus-visible:ring-inset"
        >
          <span className="w-14 h-14 rounded-full bg-[#0b5c37] group-hover:bg-[#08482b] text-white shadow-lg flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
            <Play className="w-6 h-6 fill-white ml-0.5" />
          </span>
        </button>
      </div>
    );
  }

  // 3. Direct HTML5 Video Player (100% clean, vertical 9:16, standard playback controls only)
  if (parsed.kind === 'direct') {
    const progressMax = duration > 0 ? duration : 100;

    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/16] bg-slate-100 overflow-hidden group select-none ${className}`}
      >
        <video
          ref={videoRef}
          key={parsed.playUrl}
          src={parsed.playUrl}
          poster={posterImage || undefined}
          playsInline
          loop
          muted={isMuted}
          preload="metadata"
          autoPlay={!autoLoadWhenVisible}
          onClick={handleTogglePlay}
          onPlay={() => {
            setIsPlaying(true);
            setIsBuffering(false);
          }}
          onPause={() => setIsPlaying(false)}
          onWaiting={() => setIsBuffering(true)}
          onCanPlay={() => setIsBuffering(false)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
          onError={() => setMediaError(true)}
          className="w-full h-full object-cover block cursor-pointer"
        />

        {/* Buffering indicator */}
        {isBuffering && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/15">
            <Loader2 className="w-7 h-7 animate-spin text-white drop-shadow-xs" />
          </div>
        )}

        {/* Center play trigger when paused */}
        {!isPlaying && !isBuffering && (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={`Play ${title}`}
            className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/15 cursor-pointer focus:outline-none"
          >
            <span className="w-14 h-14 rounded-full bg-[#0b5c37]/95 hover:bg-[#08482b] text-white shadow-lg flex items-center justify-center transition-transform hover:scale-105">
              <Play className="w-6 h-6 fill-white ml-0.5" />
            </span>
          </button>
        )}

        {/* Standard minimal bottom playback bar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 z-20 px-3 pb-2.5 pt-6 bg-gradient-to-t from-slate-950/75 via-slate-950/35 to-transparent transition-opacity duration-200 ${
            isPlaying ? 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100' : 'opacity-100'
          }`}
        >
          <div className="flex items-center gap-2 text-white">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
              className="w-7 h-7 rounded-md hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
            </button>

            <input
              type="range"
              min={0}
              max={progressMax}
              step={0.1}
              value={Math.min(currentTime, progressMax)}
              onChange={handleSeek}
              aria-label="Seek video"
              className="flex-1 h-1 accent-[#0b5c37] cursor-pointer"
            />

            <span className="text-[11px] font-medium tabular-nums shrink-0 text-white/90">
              {formatTime(currentTime)}
              {duration > 0 ? ` / ${formatTime(duration)}` : ''}
            </span>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'Unmute video' : 'Mute video'}
              className="w-7 h-7 rounded-md hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleFullscreen}
              aria-label="Fullscreen"
              className="w-7 h-7 rounded-md hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Clean Hosted Video Embed (Cloudflare Stream, Mux, Bunny Stream, Vimeo clean, YouTube nocookie)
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
        key={parsed.playUrl}
        src={parsed.playUrl}
        title={title}
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setIframeLoaded(true)}
        onError={() => setMediaError(true)}
        className="w-full h-full border-0 block"
      />
    </div>
  );
};
