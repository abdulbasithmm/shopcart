import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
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
import { isSafeHttpUrl, parseCleanVideoUrl } from '../../utils/videoSource';

interface ProductVideoPlayerProps {
  url: string;
  title: string;
  thumbnailUrl?: string | null;
  productImageUrl?: string | null;
  /**
   * True when this video is the currently active slide in the Reels feed.
   * Active videos auto-play (HTML5) or mount cleanly (embeds); inactive videos pause/unload
   * so background audio never overlaps and returning always resets playback cleanly.
   */
  isActive?: boolean;
  /**
   * When true, loads automatically once visible via IntersectionObserver.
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
  isActive = true,
  autoLoadWhenVisible = true,
  className = '',
}) => {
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

  const parsed = parseCleanVideoUrl(url);
  const posterImage =
    (thumbnailUrl && isSafeHttpUrl(thumbnailUrl) ? thumbnailUrl : null) ||
    (productImageUrl && isSafeHttpUrl(productImageUrl) ? productImageUrl : null);

  const isDirectVideo = parsed.valid && parsed.kind === 'direct';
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
      { rootMargin: '160px 0px', threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [autoLoadWhenVisible, url]);

  // Auto-play active video & auto-pause inactive video (HTML5 direct videos)
  useEffect(() => {
    if (!isDirectVideo) return;
    const video = videoRef.current;
    if (!video) return;

    if (isActive && isVisible && isActivated && !mediaError) {
      if (video.ended || hasEnded) {
        video.currentTime = 0;
        setHasEnded(false);
      }
      video.volume = volume;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Browser blocked unmuted autoplay -> fall back cleanly to muted autoplay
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
  }, [isActive, isVisible, isActivated, isDirectVideo, mediaError]);

  // For cross-origin embeds: reset iframe loaded flag when slide deactivates/reactivates
  // so scrolling away stops background audio and scrolling back always starts fresh & replayable
  useEffect(() => {
    if (isDirectVideo) return;
    if (!isActive) {
      setIframeLoaded(false);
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
        await video.play();
        return;
      }
      if (video.paused) {
        await video.play();
      } else {
        video.pause();
      }
    } catch {
      try {
        video.muted = true;
        setIsMuted(true);
        await video.play();
      } catch {
        setMediaError(true);
      }
    }
  };

  const handleReplayDirect = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    setMediaError(false);
    setHasEnded(false);
    setAutoplayMutedHint(false);
    try {
      video.currentTime = 0;
      setCurrentTime(0);
      await video.play();
    } catch {
      try {
        video.muted = true;
        setIsMuted(true);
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
    const video = videoRef.current as any;
    if (!video) return;
    if (typeof video.requestFullscreen === 'function') {
      video.requestFullscreen().catch(() => {});
    } else if (typeof video.webkitEnterFullscreen === 'function') {
      video.webkitEnterFullscreen();
    }
  };

  // 1. Honest fallback when a platform does not support inline embedding or media fails
  if (!parsed.valid || !parsed.embedSupported || parsed.kind === 'unsupported_embed' || mediaError) {
    const fallbackHeading =
      mediaError
        ? 'Could not load video'
        : parsed.valid && !parsed.embedSupported
          ? `${parsed.providerLabel} cannot play inline`
          : 'Video playback unavailable';
    const fallbackDetail =
      mediaError
        ? 'The video stream failed to load. You can retry playback or view the featured product below.'
        : parsed.valid && parsed.fallbackReason
          ? parsed.fallbackReason
          : 'This video source does not support direct embedded playback. Explore the featured product below to order.';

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
        ? 'min-h-[450px] sm:min-h-[480px]'
        : 'aspect-[9/16]';

  // 2. Lightweight poster when offscreen, not activated, OR when an embed slide is inactive
  //    (Unmounting inactive cross-origin iframes guarantees inactive Reels pause & stop audio!)
  if (!isActivated || !isVisible || (!isDirectVideo && !isActive)) {
    return (
      <div
        ref={containerRef}
        className={`relative w-full ${aspectClass} bg-white overflow-hidden group ${className}`}
      >
        {posterImage ? (
          <img
            src={posterImage}
            alt={title}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="absolute inset-0 bg-slate-50 flex items-center justify-center">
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

  // 3. Direct HTML5 Video Player with Full Real Native Controls
  //    (Play/Pause, Replay, -10s/+10s seek, Timeline, Mute/Unmute, Volume -/slider/+, Fullscreen, Download)
  if (parsed.kind === 'direct') {
    const progressMax = duration > 0 ? duration : 100;

    return (
      <div
        ref={containerRef}
        className={`relative w-full aspect-[9/16] bg-white overflow-hidden group select-none ${className}`}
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
          className="w-full h-full object-cover block cursor-pointer bg-white"
        />

        {/* Autoplay muted quick-unmute badge */}
        {autoplayMutedHint && isMuted && isPlaying && (
          <button
            type="button"
            onClick={handleToggleMute}
            className="absolute top-3 right-3 z-20 px-2.5 py-1.5 rounded-lg bg-slate-950/75 hover:bg-slate-950/90 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer backdrop-blur-xs"
          >
            <VolumeX className="w-3.5 h-3.5" />
            <span>Tap for sound</span>
          </button>
        )}

        {isBuffering && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/25">
            <Loader2 className="w-7 h-7 animate-spin text-[#0b5c37]" />
          </div>
        )}

        {/* Center Play or Replay trigger when paused/ended */}
        {!isPlaying && !isBuffering && (
          <button
            type="button"
            onClick={hasEnded ? handleReplayDirect : handleTogglePlay}
            aria-label={hasEnded ? `Replay ${title}` : `Play ${title}`}
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-950/15 cursor-pointer focus:outline-none"
          >
            <span className="w-14 h-14 rounded-full bg-[#0b5c37]/95 hover:bg-[#08482b] text-white shadow-lg flex items-center justify-center transition-transform hover:scale-105">
              {hasEnded ? (
                <RotateCcw className="w-6 h-6" />
              ) : (
                <Play className="w-6 h-6 fill-white ml-0.5" />
              )}
            </span>
            {hasEnded && (
              <span className="px-3 py-1 rounded-full bg-slate-950/75 text-white text-xs font-bold">
                Replay video
              </span>
            )}
          </button>
        )}

        {/* Full Native Playback Control Deck */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 z-20 px-3 pb-2.5 pt-7 bg-gradient-to-t from-slate-950/85 via-slate-950/55 to-transparent space-y-2 transition-opacity duration-200 ${
            isPlaying ? 'opacity-100 sm:opacity-95 sm:group-hover:opacity-100' : 'opacity-100'
          }`}
        >
          {/* Timeline / Progress Bar + Time Readout */}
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
            <span className="text-[11px] font-medium tabular-nums shrink-0 text-white/80">
              {duration > 0 ? formatTime(duration) : '0:00'}
            </span>
          </div>

          {/* Primary Transport + Volume + Fullscreen + Legal Download */}
          <div className="flex items-center justify-between gap-1 text-white">
            <div className="flex items-center gap-1">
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

            {/* Volume Controls (Mute/Unmute + Decrease/Slider/Increase) */}
            <div className="flex items-center gap-1">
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
                className="w-12 sm:w-14 h-1 accent-[#0b5c37] cursor-pointer"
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
                <a
                  href={parsed.playUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Download video"
                  title="Download video"
                  className="w-7 h-7 rounded-md hover:bg-white/15 flex items-center justify-center cursor-pointer text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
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

  // Helper: thin honest Replay bar beneath embedded iframes so watched videos can ALWAYS
  // be replayed inside Shopcart (even after Instagram/Facebook shows an end-card) without
  // creating fake timeline/volume controls for cross-origin iframes.
  const renderEmbedReplayBar = () => (
    <div className="px-3 py-1.5 bg-white border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
      <span className="truncate font-medium">Product Reel</span>
      <button
        type="button"
        onClick={handleReplayEmbed}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold transition-colors cursor-pointer shrink-0"
      >
        <RotateCcw className="w-3 h-3 text-[#0b5c37]" />
        <span>Replay</span>
      </button>
    </div>
  );

  // 4. Instagram Reels / Posts (?hidecaption=1)
  //    Responsive white 9:16 clipped viewport trims Instagram's top profile bar (~54px) and
  //    bottom social bar (Like/Comment/Share/Save/Watch on Instagram/View more on Instagram ~138px)
  //    without breaking playback or overlaying clicks.
  if (parsed.kind === 'instagram') {
    return (
      <div ref={containerRef} className={`w-full bg-white ${className}`}>
        <div className="relative w-full aspect-[9/16] bg-white overflow-hidden">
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
            scrolling="no"
            allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setIframeLoaded(true)}
            onError={() => setMediaError(true)}
            className="w-full h-[calc(100%+192px)] -mt-[54px] border-0 block bg-white"
          />
        </div>
        {renderEmbedReplayBar()}
      </div>
    );
  }

  // 5. Facebook Reels & Videos (official plugins/video.php?show_text=false)
  if (parsed.kind === 'facebook') {
    return (
      <div ref={containerRef} className={`w-full bg-white ${className}`}>
        <div className={`relative w-full ${aspectClass} bg-white overflow-hidden`}>
          {!iframeLoaded && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin text-[#0b5c37]" />
              <span className="text-xs font-medium">Loading Facebook video...</span>
            </div>
          )}

          <iframe
            key={`${parsed.playUrl}-${embedReloadKey}`}
            src={parsed.playUrl}
            title={title}
            loading="lazy"
            scrolling="no"
            allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setIframeLoaded(true)}
            onError={() => setMediaError(true)}
            className="w-full h-full border-0 block bg-white"
          />
        </div>
        {renderEmbedReplayBar()}
      </div>
    );
  }

  // 6. X (Twitter) Video Posts
  if (parsed.kind === 'x') {
    return (
      <div ref={containerRef} className={`w-full bg-white ${className}`}>
        <div className="relative w-full min-h-[450px] sm:min-h-[490px] bg-white overflow-hidden">
          {!iframeLoaded && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin text-[#0b5c37]" />
              <span className="text-xs font-medium">Loading X video...</span>
            </div>
          )}

          <iframe
            key={`${parsed.playUrl}-${embedReloadKey}`}
            src={parsed.playUrl}
            title={title}
            loading="lazy"
            scrolling="no"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setIframeLoaded(true)}
            onError={() => setMediaError(true)}
            className="w-full h-[542px] sm:h-[582px] border-0 block bg-white"
          />
        </div>
        {renderEmbedReplayBar()}
      </div>
    );
  }

  // 7. Reddit Video Posts
  if (parsed.kind === 'reddit') {
    return (
      <div ref={containerRef} className={`w-full bg-white ${className}`}>
        <div className="relative w-full min-h-[430px] sm:min-h-[470px] bg-white overflow-hidden">
          {!iframeLoaded && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin text-[#0b5c37]" />
              <span className="text-xs font-medium">Loading Reddit video...</span>
            </div>
          )}

          <iframe
            key={`${parsed.playUrl}-${embedReloadKey}`}
            src={parsed.playUrl}
            title={title}
            loading="lazy"
            scrolling="no"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setIframeLoaded(true)}
            onError={() => setMediaError(true)}
            className="w-full h-[486px] sm:h-[526px] border-0 block bg-white"
          />
        </div>
        {renderEmbedReplayBar()}
      </div>
    );
  }

  // 8. TikTok Vertical Embed
  if (parsed.kind === 'tiktok') {
    return (
      <div ref={containerRef} className={`w-full bg-white ${className}`}>
        <div className="relative w-full aspect-[9/16] bg-white overflow-hidden">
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
            scrolling="no"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setIframeLoaded(true)}
            onError={() => setMediaError(true)}
            className="w-full h-full border-0 block bg-white"
          />
        </div>
        {renderEmbedReplayBar()}
      </div>
    );
  }

  // 9. Other Supported Clean Embeds (YouTube, YouTube Shorts, Vimeo, Dailymotion, Streamable, Cloudflare, Mux, Bunny)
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
      {renderEmbedReplayBar()}
    </div>
  );
};
