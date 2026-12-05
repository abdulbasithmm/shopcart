import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Film,
  Loader2,
  Play,
  RotateCcw,
  VolumeX,
} from 'lucide-react';
import {
  buildVideoDownloadUrl,
  isSafeHttpUrl,
  parseCleanVideoUrl,
} from '../../utils/videoSource';
import { NativeHtml5VideoControls } from './NativeHtml5VideoControls';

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
  /**
   * When true, fills parent container height/width edge-to-edge (used for full-screen mobile Reels)
   * while preserving the video's native aspect ratio via object-contain without distortion.
   */
  fullBleed?: boolean;
  className?: string;
}

const ACTIVE_PLAY_EVENT = 'shopcart:native-video-play';

export const ProductVideoPlayer: React.FC<ProductVideoPlayerProps> = ({
  url,
  title,
  thumbnailUrl,
  productImageUrl,
  isActive = true,
  autoPlayWhenActive = true,
  autoLoadWhenVisible = true,
  fullBleed = false,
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
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [seekFeedback, setSeekFeedback] = useState<string | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const [embedReloadKey, setEmbedReloadKey] = useState(0);
  const [autoplayMutedHint, setAutoplayMutedHint] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [productImgFailed, setProductImgFailed] = useState(false);
  const [providerPosterFailed, setProviderPosterFailed] = useState(false);
  // Explicit user opt-in before loading any legacy social iframe or YouTube embed (hides idle YouTube splash logos!)
  const [userOpenedExternalFallback, setUserOpenedExternalFallback] = useState(false);
  const [userClickedYouTubePlay, setUserClickedYouTubePlay] = useState(false);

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
  const validProviderPosterUrl =
    !providerPosterFailed && parsed.valid && parsed.posterUrl && isSafeHttpUrl(parsed.posterUrl)
      ? parsed.posterUrl
      : null;
  const posterImage = validThumbUrl || validProductUrl || validProviderPosterUrl;

  const handlePosterError = () => {
    if (validThumbUrl) {
      setThumbFailed(true);
    } else if (validProductUrl) {
      setProductImgFailed(true);
    } else if (validProviderPosterUrl) {
      setProviderPosterFailed(true);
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
    setBufferedEnd(0);
    setSeekFeedback(null);
    setEmbedReloadKey(0);
    setAutoplayMutedHint(false);
    setUserOpenedExternalFallback(false);
    setUserClickedYouTubePlay(false);
    setThumbFailed(false);
    setProductImgFailed(false);
    setProviderPosterFailed(false);
  }, [url, thumbnailUrl, productImageUrl]);

  // Keep fullscreen icon state synced with native browser fullscreen API
  useEffect(() => {
    if (typeof document === 'undefined' || !isDirectVideo) return;
    const syncFullscreen = () => {
      const fsEl =
        document.fullscreenElement || (document as any).webkitFullscreenElement || null;
      const activeHere =
        Boolean(fsEl) && (fsEl === containerRef.current || fsEl === videoRef.current);
      setIsFullscreen(activeHere);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
      if (seekFeedbackTimerRef.current) {
        window.clearTimeout(seekFeedbackTimerRef.current);
      }
    };
  }, [isDirectVideo]);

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
      setUserClickedYouTubePlay(false);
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

  const flashSeekFeedback = (label: string) => {
    setSeekFeedback(label);
    if (seekFeedbackTimerRef.current) {
      window.clearTimeout(seekFeedbackTimerRef.current);
    }
    seekFeedbackTimerRef.current = window.setTimeout(() => {
      setSeekFeedback(null);
    }, 650);
  };

  const handleSeekBy = (deltaSeconds: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    const maxDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
    const next = Math.max(0, Math.min(maxDur || 0, (video.currentTime || 0) + deltaSeconds));
    video.currentTime = next;
    setCurrentTime(next);
    flashSeekFeedback(deltaSeconds < 0 ? `${deltaSeconds}s` : `+${deltaSeconds}s`);
    if (hasEnded && next < (maxDur || 0)) {
      setHasEnded(false);
    }
  };

  const handleSeekTo = (nextTime: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(nextTime)) return;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
    if (hasEnded) setHasEnded(false);
  };

  const handleToggleMute = (e?: React.MouseEvent) => {
    e?.stopPropagation();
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

  const handleVolumeStep = (delta: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const baseVol = isMuted ? 0 : volume;
    applyVolume(baseVol + delta);
  };

  const handleFullscreen = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const container = containerRef.current as any;
    const video = videoRef.current as any;
    const doc = document as any;
    const fsEl = typeof document !== 'undefined' ? document.fullscreenElement || doc.webkitFullscreenElement : null;
    if (fsEl) {
      (document.exitFullscreen?.() || doc.webkitExitFullscreen?.())?.catch?.(() => {});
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

  const handleNativeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isDirectVideo) return;
    const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === ' ' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      void handleTogglePlay();
    } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
      e.preventDefault();
      handleSeekBy(-10);
    } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
      e.preventDefault();
      handleSeekBy(10);
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      handleToggleMute();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      handleFullscreen();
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
        className={`relative w-full ${
          fullBleed ? 'h-full bg-black' : 'aspect-[9/16] bg-white'
        } overflow-hidden flex flex-col items-center justify-center text-center p-6 ${className}`}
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

  // Enforce consistent full portrait 9:16 dimensions on cards, or full container height on mobile Reels
  const frameSizeClass = fullBleed ? 'h-full' : 'aspect-[9/16]';

  // 2. Direct HTML5 Native Video Player (PRIMARY — Shopcart Supabase Storage MP4s & direct playable video URLs)
  //    Full real native controls: Play/Pause, Replay, -10s/+10s seek, Timeline, Mute/Unmute, Volume -/slider/+, Fullscreen, Download
  if (parsed.kind === 'direct') {
    if (!isActivated || !isVisible) {
      return (
        <div
          ref={containerRef}
          className={`relative w-full ${frameSizeClass} bg-black overflow-hidden group ${className}`}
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
            <div className="absolute inset-0 bg-slate-900 flex items-center justify-center">
              <Film className="w-12 h-12 text-slate-600" />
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

    return (
      <div
        ref={containerRef}
        tabIndex={0}
        onKeyDown={handleNativeKeyDown}
        aria-label={`Native video player: ${title}`}
        className={`relative w-full ${
          isFullscreen || fullBleed ? 'h-full' : 'aspect-[9/16]'
        } bg-black overflow-hidden group select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0b5c37] ${className}`}
      >
        <video
          ref={videoRef}
          key={`${parsed.playUrl}-${embedReloadKey}`}
          src={parsed.playUrl}
          poster={posterImage || undefined}
          controls={false}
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
          onProgress={(e) => {
            const v = e.currentTarget;
            if (v.buffered && v.buffered.length > 0) {
              setBufferedEnd(v.buffered.end(v.buffered.length - 1));
            }
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            setCurrentTime(v.currentTime || 0);
            if (v.buffered && v.buffered.length > 0) {
              setBufferedEnd(v.buffered.end(v.buffered.length - 1));
            }
          }}
          onError={() => setMediaError(true)}
          className="w-full h-full object-contain bg-black block cursor-pointer"
        />

        {/* Transient ±10s seek visual feedback */}
        {seekFeedback && (
          <div
            aria-live="polite"
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 px-3.5 py-2 rounded-xl bg-slate-950/80 text-white text-sm font-extrabold tabular-nums backdrop-blur-xs shadow-lg"
          >
            {seekFeedback}
          </div>
        )}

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

        {/* Dedicated Self-Hosted HTML5 Controls — strictly isolated from third-party embeds */}
        <NativeHtml5VideoControls
          isPlaying={isPlaying}
          hasEnded={hasEnded}
          currentTime={currentTime}
          duration={duration}
          bufferedEnd={bufferedEnd}
          volume={volume}
          isMuted={isMuted}
          isFullscreen={isFullscreen}
          canDownload={canLegallyDownload}
          isDownloading={isDownloading}
          onTogglePlay={(e) => {
            e.stopPropagation();
            void handleTogglePlay();
          }}
          onReplay={handleReplayDirect}
          onSeekBy={handleSeekBy}
          onSeekTo={handleSeekTo}
          onToggleMute={handleToggleMute}
          onVolumeChange={applyVolume}
          onVolumeStep={handleVolumeStep}
          onToggleFullscreen={handleFullscreen}
          onDownload={handleDownloadDirect}
        />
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
          className={`relative w-full ${frameSizeClass} bg-black overflow-hidden flex flex-col items-center justify-center text-center p-5 ${className}`}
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
            <div className="absolute inset-0 bg-slate-900 flex items-center justify-center">
              <Film className="w-12 h-12 text-slate-600" />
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
      <div
        ref={containerRef}
        className={`w-full ${fullBleed ? 'h-full flex flex-col bg-black' : 'bg-white'} ${className}`}
      >
        <div className={`relative w-full ${fullBleed ? 'flex-1 min-h-0 bg-black' : `${frameSizeClass} bg-white`} overflow-hidden`}>
          {!iframeLoaded && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-950 text-white/80">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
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
            className={`w-full h-full border-0 block ${fullBleed ? 'bg-black' : 'bg-white'}`}
          />
        </div>

        <div
          className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] shrink-0 ${
            fullBleed
              ? 'bg-slate-950 border-t border-white/10 text-slate-300'
              : 'bg-white border-t border-slate-100 text-slate-500'
          }`}
        >
          <span className="truncate font-medium">External fallback player</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleReplayEmbed}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors cursor-pointer ${
                fullBleed
                  ? 'border-white/15 bg-white/10 hover:bg-white/20 text-white'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
              }`}
            >
              <RotateCcw className="w-3 h-3 text-emerald-500" />
              <span>Replay</span>
            </button>
            <button
              type="button"
              onClick={() => setUserOpenedExternalFallback(false)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors cursor-pointer ${
                fullBleed
                  ? 'border-white/15 bg-transparent hover:bg-white/10 text-slate-200'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
              }`}
            >
              <span>Close</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isYouTubeVideo = parsed.provider === 'youtube';

  // 4. Clean Hosted Video Embeds (YouTube, Vimeo, Cloudflare Stream, Mux, Bunny Stream, Dailymotion, Streamable)
  //    For YouTube: display Shopcart's clean portrait cover until user clicks Play (eliminates idle YouTube
  //    splash logo & "Watch on YouTube" chrome). On tap, mounts minimal-branding autoplay iframe keeping Volume,
  //    Captions/Language, Timeline, and Fullscreen working natively.
  const needsTapToPlay = isYouTubeVideo
    ? !userClickedYouTubePlay || !isActive
    : !isActivated || !isVisible || !isActive;

  if (needsTapToPlay) {
    return (
      <div
        ref={containerRef}
        className={`relative w-full ${frameSizeClass} bg-black overflow-hidden group ${className}`}
      >
        {posterImage ? (
          <img
            src={posterImage}
            alt={title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={handlePosterError}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="absolute inset-0 bg-slate-900 flex items-center justify-center">
            <Film className="w-12 h-12 text-slate-600" />
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/55 via-transparent to-slate-950/20" />
        <button
          type="button"
          onClick={() => {
            setIsVisible(true);
            setIsActivated(true);
            if (isYouTubeVideo) {
              setIframeLoaded(false);
              setUserClickedYouTubePlay(true);
            }
          }}
          aria-label={`Play video: ${title}`}
          className="absolute inset-0 z-10 flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0b5c37] focus-visible:ring-inset"
        >
          <span className="w-16 h-16 rounded-full bg-[#0b5c37]/95 group-hover:bg-[#08482b] text-white shadow-xl flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
            <Play className="w-7 h-7 fill-white ml-0.5" />
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`w-full ${
        fullBleed ? 'h-full flex flex-col bg-black' : isYouTubeVideo ? 'bg-slate-950' : 'bg-white'
      } ${className}`}
    >
      <div
        className={`relative w-full ${
          fullBleed
            ? 'flex-1 min-h-0 bg-black'
            : `${frameSizeClass} ${isYouTubeVideo ? 'bg-slate-950' : 'bg-white'}`
        } overflow-hidden`}
      >
        {!iframeLoaded && (
          <div
            className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 ${
              isYouTubeVideo || fullBleed ? 'bg-black text-white/80' : 'bg-white text-slate-600'
            }`}
          >
            <Loader2
              className={`w-6 h-6 animate-spin ${
                isYouTubeVideo || fullBleed ? 'text-white' : 'text-[#0b5c37]'
              }`}
            />
            <span className="text-xs font-medium">Loading video...</span>
          </div>
        )}

        <iframe
          key={`${parsed.playUrl}-${embedReloadKey}`}
          src={parsed.playUrl}
          title={title}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setIframeLoaded(true)}
          onError={() => setMediaError(true)}
          className={`w-full h-full border-0 block ${
            isYouTubeVideo || fullBleed ? 'bg-black' : 'bg-white'
          }`}
        />
      </div>

      {!isYouTubeVideo && (
        <div
          className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] shrink-0 ${
            fullBleed
              ? 'bg-slate-950 border-t border-white/10 text-slate-300'
              : 'bg-white border-t border-slate-100 text-slate-500'
          }`}
        >
          <span className="inline-flex items-center gap-1 truncate font-medium">
            <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
            <span>External player</span>
          </span>
          <button
            type="button"
            onClick={handleReplayEmbed}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors cursor-pointer shrink-0 ${
              fullBleed
                ? 'border-white/15 bg-white/10 hover:bg-white/20 text-white'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
            }`}
          >
            <RotateCcw className="w-3 h-3 text-emerald-500" />
            <span>Replay</span>
          </button>
        </div>
      )}
    </div>
  );
};
