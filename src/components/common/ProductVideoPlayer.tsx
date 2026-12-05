import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  buildVideoDownloadUrl,
  isSafeHttpUrl,
  parseCleanVideoUrl,
} from '../../utils/videoSource';

interface ProductVideoPlayerProps {
  url: string;
  title: string;
  thumbnailUrl?: string | null;
  productImageUrl?: string | null;
  /**
   * True when this video is currently active in the mobile Reels feed or focused view.
   */
  isActive?: boolean;
  /**
   * When true, active direct HTML5 videos automatically start playing (used on Mobile Reels).
   * Set to false on Desktop Grid so videos wait for user click and don't play simultaneously.
   */
  autoPlayWhenActive?: boolean;
  /**
   * When true, mounts direct HTML5 media metadata once visible via IntersectionObserver.
   */
  autoLoadWhenVisible?: boolean;
  className?: string;
}

const ACTIVE_PLAY_EVENT = 'shopcart:native-video-play';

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
  isActive = true,
  autoPlayWhenActive = true,
  autoLoadWhenVisible = true,
  className = '',
}) => {
  const playerId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [isVisible, setIsVisible] = useState(false);
  const [isActivated, setIsActivated] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isBuffering, setIsBuffering] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [embedReloadKey, setEmbedReloadKey] = useState(0);
  const [autoplayMutedHint, setAutoplayMutedHint] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [productImgFailed, setProductImgFailed] = useState(false);
  // Explicit user opt-in before loading any legacy social iframe (never auto-mounts Instagram UI!)
  const [userOpenedExternalFallback, setUserOpenedExternalFallback] = useState(false);

  const parsed = parseCleanVideoUrl(url);

  const isLikelySocialWebpageUrl = (candidate: string): boolean => {
    try {
      const h = new URL(candidate).hostname.toLowerCase();
      return (
        h.includes('instagram.com') ||
        h.includes('facebook.com') ||
        h === 'fb.watch' ||
        h === 'x.com' ||
        h.endsWith('.x.com') ||
        h.includes('twitter.com') ||
        h.includes('reddit.com') ||
        h.includes('tiktok.com') ||
        h.includes('youtube.com') ||
        h === 'youtu.be'
      );
    } catch {
      return false;
    }
  };

  const validThumbUrl =
    !thumbFailed && thumbnailUrl && isSafeHttpUrl(thumbnailUrl) && !isLikelySocialWebpageUrl(thumbnailUrl)
      ? thumbnailUrl
      : null;
  const validProductUrl =
    !productImgFailed && productImageUrl && isSafeHttpUrl(productImageUrl)
      ? productImageUrl
      : null;
  const posterImage = validThumbUrl || validProductUrl;

  const handlePosterError = () => {
    if (validThumbUrl) {
      setThumbFailed(true);
    } else if (validProductUrl) {
      setProductImgFailed(true);
    }
  };

  const isDirectVideo = parsed.valid && parsed.kind === 'direct';
  const isLegacySocialFallback =
    parsed.valid &&
    (parsed.kind === 'instagram' ||
      parsed.kind === 'facebook' ||
      parsed.kind === 'x' ||
      parsed.kind === 'reddit' ||
      parsed.kind === 'tiktok');
  const canLegallyDownload = Boolean(isDirectVideo && parsed.valid && parsed.allowDownload === true);

  // Reset all playback state cleanly whenever video source changes
  useEffect(() => {
    setIsActivated(false);
    setIsPlaying(false);
    setHasEnded(false);
    setIsBuffering(false);
    setIframeLoaded(false);
    setMediaError(false);
    setCurrentTime(0);
    setDuration(0);
    setEmbedReloadKey(0);
    setAutoplayMutedHint(false);
    setUserOpenedExternalFallback(false);
    setThumbFailed(false);
    setProductImgFailed(false);
  }, [url, thumbnailUrl, productImageUrl]);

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
      { rootMargin: '160px 0px', threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [autoLoadWhenVisible, url]);

  // Coordinate playback across desktop grid cards: when another Shopcart video starts playing, pause this one
  useEffect(() => {
    if (typeof window === 'undefined' || !isDirectVideo) return;
    const onOtherVideoPlay = (evt: Event) => {
      const detail = (evt as CustomEvent<{ playerId?: string }>).detail;
      if (detail?.playerId && detail.playerId !== playerId) {
        const video = videoRef.current;
        if (video && !video.paused) {
          video.pause();
        }
      }
    };
    window.addEventListener(ACTIVE_PLAY_EVENT, onOtherVideoPlay);
    return () => window.removeEventListener(ACTIVE_PLAY_EVENT, onOtherVideoPlay);
  }, [isDirectVideo, playerId]);

  const notifyOtherPlayers = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ACTIVE_PLAY_EVENT, { detail: { playerId } }));
    }
  };

  // Auto-play active native video (on Mobile Reels) & auto-pause inactive video
  useEffect(() => {
    if (!isDirectVideo) return;
    const video = videoRef.current;
    if (!video) return;

    if (isActive && autoPlayWhenActive && isVisible && isActivated && !mediaError) {
      if (video.ended || hasEnded) {
        video.currentTime = 0;
        setHasEnded(false);
      }
      video.volume = volume;
      notifyOtherPlayers();
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Browser blocked unmuted autoplay -> fall back cleanly to muted autoplay with quick unmute pill
          video.muted = true;
          setIsMuted(true);
          setAutoplayMutedHint(true);
          video.play().catch(() => {
            setIsPlaying(false);
          });
        });
      }
    } else if (!isActive) {
      if (!video.paused) {
        video.pause();
      }
      setIsPlaying(false);
    }
  }, [isActive, autoPlayWhenActive, isVisible, isActivated, isDirectVideo, mediaError]);

  // For fallback embeds: deactivate cleanly when slide leaves active viewport
  useEffect(() => {
    if (isDirectVideo) return;
    if (!isActive) {
      setIframeLoaded(false);
      setUserOpenedExternalFallback(false);
    } else if (isVisible && autoLoadWhenVisible) {
      setIsActivated(true);
    }
  }, [isActive, isDirectVideo, isVisible, autoLoadWhenVisible]);

  const handleTogglePlay = async () => {
    const video = videoRef.current;
    if (!video) return;
    setAutoplayMutedHint(false);
    try {
      if (video.ended || hasEnded) {
        video.currentTime = 0;
        setCurrentTime(0);
        setHasEnded(false);
        notifyOtherPlayers();
        await video.play();
        return;
      }
      if (video.paused) {
        notifyOtherPlayers();
        await video.play();
      } else {
        video.pause();
      }
    } catch {
      try {
        video.muted = true;
        setIsMuted(true);
        notifyOtherPlayers();
        await video.play();
      } catch {
        setMediaError(true);
      }
    }
  };

  const handleReplayDirect = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const video = videoRef.current;
    if (!video) {
      setMediaError(false);
      setEmbedReloadKey((k) => k + 1);
      return;
    }
    setMediaError(false);
    setHasEnded(false);
    setAutoplayMutedHint(false);
    try {
      video.currentTime = 0;
      setCurrentTime(0);
      notifyOtherPlayers();
      await video.play();
    } catch {
      try {
        video.muted = true;
        setIsMuted(true);
        notifyOtherPlayers();
        await video.play();
      } catch {
        setMediaError(true);
      }
    }
  };

  const handleReplayEmbed = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setMediaError(false);
    setIframeLoaded(false);
    setIsActivated(true);
    setEmbedReloadKey((k) => k + 1);
  };

  const handleSeekBy = (deltaSeconds: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    const maxDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
    const next = Math.max(0, Math.min(maxDur || 0, (video.currentTime || 0) + deltaSeconds));
    video.currentTime = next;
    setCurrentTime(next);
    if (hasEnded && next < (maxDur || 0)) {
      setHasEnded(false);
    }
  };

  const handleSeekSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    const nextTime = Number(e.target.value);
    if (Number.isFinite(nextTime)) {
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
      if (hasEnded) setHasEnded(false);
    }
  };

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    setAutoplayMutedHint(false);
    if (!nextMuted && video.volume === 0) {
      video.volume = 0.7;
      setVolume(0.7);
    }
  };

  const applyVolume = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, Number(nextVol.toFixed(2))));
    setVolume(clamped);
    const video = videoRef.current;
    if (!video) return;
    video.volume = clamped;
    const shouldMute = clamped === 0;
    video.muted = shouldMute;
    setIsMuted(shouldMute);
    if (!shouldMute) setAutoplayMutedHint(false);
  };

  const handleVolumeSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    applyVolume(Number(e.target.value));
  };

  const handleVolumeStep = (delta: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const baseVol = isMuted ? 0 : volume;
    applyVolume(baseVol + delta);
  };

  const handleFullscreen = (e: React.MouseEvent) => {
    e.stopPropagation();
    const container = containerRef.current as any;
    const video = videoRef.current as any;
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    if (container && typeof container.requestFullscreen === 'function') {
      container.requestFullscreen().catch(() => {
        if (video && typeof video.requestFullscreen === 'function') {
          video.requestFullscreen().catch(() => {});
        }
      });
    } else if (video && typeof video.requestFullscreen === 'function') {
      video.requestFullscreen().catch(() => {});
    } else if (video && typeof video.webkitEnterFullscreen === 'function') {
      video.webkitEnterFullscreen();
    }
  };

  const handleDownloadDirect = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!parsed.valid || !canLegallyDownload || isDownloading) return;
    const downloadUrl = buildVideoDownloadUrl(parsed.playUrl, title);
    const safeFilename = `${
      String(title || 'shopcart-video')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'shopcart-video'
    }.mp4`;

    // Supabase Storage public URLs natively trigger an attachment download via ?download=...
    if (downloadUrl.includes('?download=') || downloadUrl.includes('&download=')) {
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = safeFilename;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }

    // For other direct MP4 URLs, try CORS blob download first so the browser downloads the file
    setIsDownloading(true);
    try {
      const res = await fetch(parsed.playUrl);
      if (res.ok) {
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = safeFilename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
        return;
      }
    } catch {
      // Cross-origin without CORS headers — fall back to direct browser link
    } finally {
      setIsDownloading(false);
    }

    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = safeFilename;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // 1. Honest fallback when a platform does not support inline playback or media fails
  if (!parsed.valid || !parsed.embedSupported || parsed.kind === 'unsupported_embed' || mediaError) {
    const fallbackHeading = mediaError
      ? 'Could not load video'
      : parsed.valid && !parsed.embedSupported
        ? 'External video unavailable inline'
        : 'Video playback unavailable';
    const fallbackDetail = mediaError
      ? 'The video stream failed to load. You can retry playback or view the featured product below.'
      : parsed.valid && parsed.fallbackReason
        ? parsed.fallbackReason
        : 'This external source does not provide a direct playable video stream. Explore the featured product below to order.';

    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/16] bg-white overflow-hidden flex flex-col items-center justify-center text-center p-6 ${className}`}
      >
        {posterImage && (
          <img
            src={posterImage}
            alt={title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={handlePosterError}
            className="absolute inset-0 w-full h-full object-cover opacity-20"
          />
        )}
        <div className="relative z-10 max-w-[270px] space-y-2.5 bg-white/95 border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-700">
            <AlertCircle className="w-5 h-5" />
          </div>
          <p className="text-xs font-bold text-slate-900">{fallbackHeading}</p>
          <p className="text-[11px] text-slate-600 leading-relaxed">{fallbackDetail}</p>
          {mediaError && (
            <button
              type="button"
              onClick={isDirectVideo ? handleReplayDirect : handleReplayEmbed}
              className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry Video</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const aspectClass =
    parsed.aspect === 'landscape'
      ? 'aspect-video'
      : parsed.aspect === 'embed'
        ? 'min-h-[420px] sm:min-h-[460px]'
        : 'aspect-[9/16]';

  // 2. Direct HTML5 Native Video Player (PRIMARY — Shopcart Supabase Storage MP4s & direct playable video URLs)
  //    Full real native controls: Play/Pause, Replay, -10s/+10s seek, Timeline, Mute/Unmute, Volume -/slider/+, Fullscreen, Download
  if (parsed.kind === 'direct') {
    if (!isActivated || !isVisible) {
      return (
        <div
          ref={containerRef}
          className={`relative w-full aspect-[9/16] bg-slate-950 overflow-hidden group ${className}`}
        >
          {posterImage ? (
            <img
              src={posterImage}
              alt={title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={handlePosterError}
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="absolute inset-0 bg-slate-100 flex items-center justify-center">
              <Film className="w-12 h-12 text-slate-300" />
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setIsVisible(true);
              setIsActivated(true);
            }}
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

    const progressMax = duration > 0 ? duration : 100;

    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/16] bg-slate-950 overflow-hidden group select-none ${className}`}
      >
        <video
          ref={videoRef}
          key={`${parsed.playUrl}-${embedReloadKey}`}
          src={parsed.playUrl}
          poster={posterImage || undefined}
          playsInline
          muted={isMuted}
          preload="metadata"
          onClick={handleTogglePlay}
          onPlay={() => {
            setIsPlaying(true);
            setHasEnded(false);
            setIsBuffering(false);
          }}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setHasEnded(true);
          }}
          onWaiting={() => setIsBuffering(true)}
          onCanPlay={() => setIsBuffering(false)}
          onLoadedMetadata={(e) => {
            setDuration(e.currentTarget.duration || 0);
            e.currentTarget.volume = volume;
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
          onError={() => setMediaError(true)}
          className="w-full h-full object-contain bg-slate-950 block cursor-pointer"
        />

        {/* Autoplay muted quick-unmute trigger */}
        {autoplayMutedHint && isMuted && isPlaying && (
          <button
            type="button"
            onClick={handleToggleMute}
            className="absolute top-3 right-3 z-20 px-2.5 py-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-950 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer backdrop-blur-xs"
          >
            <VolumeX className="w-3.5 h-3.5" />
            <span>Tap for sound</span>
          </button>
        )}

        {isBuffering && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/30">
            <Loader2 className="w-7 h-7 animate-spin text-white" />
          </div>
        )}

        {/* Center Play or Replay trigger when paused/ended */}
        {!isPlaying && !isBuffering && (
          <button
            type="button"
            onClick={hasEnded ? handleReplayDirect : handleTogglePlay}
            aria-label={hasEnded ? `Replay ${title}` : `Play ${title}`}
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-950/20 cursor-pointer focus:outline-none"
          >
            <span className="w-14 h-14 rounded-full bg-[#0b5c37]/95 hover:bg-[#08482b] text-white shadow-lg flex items-center justify-center transition-transform hover:scale-105">
              {hasEnded ? (
                <RotateCcw className="w-6 h-6" />
              ) : (
                <Play className="w-6 h-6 fill-white ml-0.5" />
              )}
            </span>
            {hasEnded && (
              <span className="px-3 py-1 rounded-lg bg-slate-950/80 text-white text-xs font-bold">
                Replay video
              </span>
            )}
          </button>
        )}

        {/* Full Native HTML5 Playback Control Deck */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 z-20 px-3 pb-2.5 pt-8 bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-transparent space-y-2 transition-opacity duration-200 ${
            isPlaying ? 'opacity-100 sm:opacity-95 sm:group-hover:opacity-100' : 'opacity-100'
          }`}
        >
          {/* Timeline / Seek Slider + Time Readout */}
          <div className="flex items-center gap-2 text-white">
            <span className="text-[11px] font-medium tabular-nums shrink-0 text-white/95">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={progressMax}
              step={0.1}
              value={Math.min(currentTime, progressMax)}
              onChange={handleSeekSlider}
              aria-label="Video timeline"
              className="flex-1 h-1.5 accent-[#0b5c37] cursor-pointer"
            />
            <span className="text-[11px] font-medium tabular-nums shrink-0 text-white/85">
              {duration > 0 ? formatTime(duration) : '0:00'}
            </span>
          </div>

          {/* Transport (-10s, Play/Pause/Replay, +10s) + Volume (-/slider/+, Mute) + Download + Fullscreen */}
          <div className="flex items-center justify-between gap-1 text-white">
            <div className="flex items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={hasEnded ? handleReplayDirect : handleTogglePlay}
                aria-label={hasEnded ? 'Replay video' : isPlaying ? 'Pause video' : 'Play video'}
                title={hasEnded ? 'Replay' : isPlaying ? 'Pause' : 'Play'}
                className="w-7 h-7 rounded-md hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                {hasEnded ? (
                  <RotateCcw className="w-4 h-4" />
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 fill-white" />
                ) : (
                  <Play className="w-4 h-4 fill-white ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={(e) => handleSeekBy(-10, e)}
                aria-label="Seek backward 10 seconds"
                title="Back 10s"
                className="h-7 px-1.5 rounded-md hover:bg-white/15 inline-flex items-center gap-0.5 text-[10px] font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>10</span>
              </button>

              <button
                type="button"
                onClick={(e) => handleSeekBy(10, e)}
                aria-label="Seek forward 10 seconds"
                title="Forward 10s"
                className="h-7 px-1.5 rounded-md hover:bg-white/15 inline-flex items-center gap-0.5 text-[10px] font-bold cursor-pointer"
              >
                <span>10</span>
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                title={isMuted ? 'Unmute' : 'Mute'}
                className="w-7 h-7 rounded-md hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={(e) => handleVolumeStep(-0.15, e)}
                aria-label="Decrease volume"
                title="Volume down"
                className="w-6 h-6 rounded hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <Minus className="w-3 h-3" />
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeSlider}
                aria-label="Volume level"
                className="w-11 sm:w-14 h-1 accent-[#0b5c37] cursor-pointer"
              />

              <button
                type="button"
                onClick={(e) => handleVolumeStep(0.15, e)}
                aria-label="Increase volume"
                title="Volume up"
                className="w-6 h-6 rounded hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>

              {canLegallyDownload && (
                <button
                  type="button"
                  onClick={handleDownloadDirect}
                  disabled={isDownloading}
                  aria-label="Download video"
                  title="Download MP4"
                  className="w-7 h-7 rounded-md hover:bg-white/15 flex items-center justify-center cursor-pointer text-white disabled:opacity-50"
                >
                  {isDownloading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleFullscreen}
                aria-label="Fullscreen"
                title="Fullscreen"
                className="w-7 h-7 rounded-md hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Legacy External Social URL Fallback (Instagram, Facebook, X, Reddit, TikTok)
  //    By default, displays ZERO Instagram profile info, ZERO third-party social controls,
  //    ZERO promotional links, and performs ZERO cross-origin iframe manipulation.
  //    Existing records remain intact and playable via explicit user fallback opt-in.
  if (isLegacySocialFallback) {
    if (!userOpenedExternalFallback || !isActive) {
      return (
        <div
          ref={containerRef}
          className={`relative w-full aspect-[9/16] bg-slate-50 overflow-hidden flex flex-col items-center justify-center text-center p-5 ${className}`}
        >
          {posterImage ? (
            <img
              src={posterImage}
              alt={title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={handlePosterError}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-slate-100 flex items-center justify-center">
              <Film className="w-12 h-12 text-slate-300" />
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-slate-950/20" />

          <div className="relative z-10 flex flex-col items-center gap-3 max-w-[260px]">
            <button
              type="button"
              onClick={() => {
                setIsVisible(true);
                setIsActivated(true);
                setUserOpenedExternalFallback(true);
              }}
              aria-label={`Play fallback video: ${title}`}
              className="w-14 h-14 rounded-full bg-[#0b5c37] hover:bg-[#08482b] text-white shadow-lg flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
            >
              <Play className="w-6 h-6 fill-white ml-0.5" />
            </button>
            <div className="space-y-1">
              <p className="text-xs font-bold text-white drop-shadow-xs">
                External video fallback
              </p>
              <p className="text-[11px] text-white/85 leading-relaxed">
                Uses the external source player. Native Shopcart controls apply to uploaded MP4 videos.
              </p>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div ref={containerRef} className={`w-full bg-white ${className}`}>
        <div className={`relative w-full ${aspectClass} bg-white overflow-hidden`}>
          {!iframeLoaded && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin text-[#0b5c37]" />
              <span className="text-xs font-medium">Loading external video...</span>
            </div>
          )}

          {/* Standard unmodified external embed — never manipulates cross-origin iframe contents */}
          <iframe
            key={`${parsed.playUrl}-${embedReloadKey}`}
            src={parsed.playUrl}
            title={title}
            loading="lazy"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setIframeLoaded(true)}
            onError={() => setMediaError(true)}
            className="w-full h-full border-0 block bg-white"
          />
        </div>

        <div className="px-3 py-1.5 bg-white border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="truncate font-medium">External fallback player</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleReplayEmbed}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3 text-[#0b5c37]" />
              <span>Replay</span>
            </button>
            <button
              type="button"
              onClick={() => setUserOpenedExternalFallback(false)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold transition-colors cursor-pointer"
            >
              <span>Close</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Clean Hosted Video Embeds (YouTube, Vimeo, Cloudflare Stream, Mux, Bunny Stream, Dailymotion, Streamable)
  //    Standard unmodified iframe with honest Replay bar (never fakes native timeline/volume/download controls).
  if (!isActivated || !isVisible || !isActive) {
    return (
      <div
        ref={containerRef}
        className={`relative w-full ${aspectClass} bg-slate-100 overflow-hidden group ${className}`}
      >
        {posterImage ? (
          <img
            src={posterImage}
            alt={title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={handlePosterError}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Film className="w-12 h-12 text-slate-300" />
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            setIsVisible(true);
            setIsActivated(true);
          }}
          aria-label={`Play video: ${title}`}
          className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/15 cursor-pointer"
        >
          <span className="w-14 h-14 rounded-full bg-[#0b5c37] hover:bg-[#08482b] text-white shadow-lg flex items-center justify-center">
            <Play className="w-6 h-6 fill-white ml-0.5" />
          </span>
        </button>
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`w-full bg-white ${className}`}>
      <div className={`relative w-full ${aspectClass} bg-white overflow-hidden`}>
        {!iframeLoaded && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white text-slate-600">
            <Loader2 className="w-6 h-6 animate-spin text-[#0b5c37]" />
            <span className="text-xs font-medium">Loading video...</span>
          </div>
        )}

        <iframe
          key={`${parsed.playUrl}-${embedReloadKey}`}
          src={parsed.playUrl}
          title={title}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setIframeLoaded(true)}
          onError={() => setMediaError(true)}
          className="w-full h-full border-0 block bg-white"
        />
      </div>

      <div className="px-3 py-1.5 bg-white border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1 truncate font-medium">
          <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
          <span>External player</span>
        </span>
        <button
          type="button"
          onClick={handleReplayEmbed}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold transition-colors cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3 h-3 text-[#0b5c37]" />
          <span>Replay</span>
        </button>
      </div>
    </div>
  );
};
