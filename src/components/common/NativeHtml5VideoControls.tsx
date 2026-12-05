import React from 'react';
import {
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';

export interface NativeHtml5VideoControlsProps {
  isPlaying: boolean;
  hasEnded: boolean;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  volume: number;
  isMuted: boolean;
  isFullscreen: boolean;
  canDownload: boolean;
  isDownloading: boolean;
  onTogglePlay: (e: React.MouseEvent) => void;
  onReplay: (e: React.MouseEvent) => void;
  onSeekBy: (deltaSeconds: number, e: React.MouseEvent) => void;
  onSeekTo: (timeSeconds: number) => void;
  onToggleMute: (e: React.MouseEvent) => void;
  onVolumeChange: (nextVolume: number) => void;
  onVolumeStep: (delta: number, e: React.MouseEvent) => void;
  onToggleFullscreen: (e: React.MouseEvent) => void;
  onDownload: (e: React.MouseEvent) => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Self-hosted HTML5 <video> control deck.
 * Rendered strictly for Shopcart native/direct <video> streams — never mounted on third-party embeds.
 */
export const NativeHtml5VideoControls: React.FC<NativeHtml5VideoControlsProps> = ({
  isPlaying,
  hasEnded,
  currentTime,
  duration,
  bufferedEnd,
  volume,
  isMuted,
  isFullscreen,
  canDownload,
  isDownloading,
  onTogglePlay,
  onReplay,
  onSeekBy,
  onSeekTo,
  onToggleMute,
  onVolumeChange,
  onVolumeStep,
  onToggleFullscreen,
  onDownload,
}) => {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const clampedCurrent = safeDuration > 0 ? Math.min(currentTime, safeDuration) : 0;
  const playedPercent = safeDuration > 0 ? (clampedCurrent / safeDuration) * 100 : 0;
  const bufferedPercent =
    safeDuration > 0 ? Math.min(100, (Math.max(bufferedEnd, clampedCurrent) / safeDuration) * 100) : 0;
  const effectiveVolume = isMuted ? 0 : volume;

  const VolumeIcon =
    effectiveVolume === 0 ? VolumeX : effectiveVolume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      data-native-video-controls="true"
      data-no-swipe="true"
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={`absolute inset-x-0 bottom-0 z-20 px-2.5 pb-2.5 pt-9 bg-gradient-to-t from-slate-950/92 via-slate-950/65 to-transparent space-y-2 transition-opacity duration-200 ${
        isPlaying ? 'opacity-100 sm:opacity-95 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100' : 'opacity-100'
      }`}
    >
      {/* Interactive Progress Bar + Buffered Track + Time Readout */}
      <div className="flex items-center gap-2 text-white">
        <span className="text-[11px] font-semibold tabular-nums shrink-0 text-white/95 min-w-[30px]">
          {formatTime(clampedCurrent)}
        </span>

        <div className="relative flex-1 h-5 flex items-center group/progress">
          {/* Track background */}
          <div className="w-full h-1.5 rounded-full bg-white/25 overflow-hidden relative">
            {/* Buffered bar */}
            <div
              className="absolute inset-y-0 left-0 bg-white/40 transition-[width] duration-150"
              style={{ width: `${bufferedPercent}%` }}
            />
            {/* Played progress bar */}
            <div
              className="absolute inset-y-0 left-0 bg-emerald-400 transition-[width] duration-75"
              style={{ width: `${playedPercent}%` }}
            />
          </div>

          {/* Scrub handle dot */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-sm ring-2 ring-emerald-500 transition-transform group-hover/progress:scale-115"
            style={{ left: `${playedPercent}%` }}
          />

          {/* Accessible range input overlay for smooth click/drag/keyboard seeking */}
          <input
            type="range"
            min={0}
            max={safeDuration > 0 ? safeDuration : 100}
            step={0.1}
            value={clampedCurrent}
            disabled={safeDuration <= 0}
            onChange={(e) => {
              e.stopPropagation();
              const next = Number(e.target.value);
              if (Number.isFinite(next)) onSeekTo(next);
            }}
            aria-label="Video progress bar"
            aria-valuetext={`${formatTime(clampedCurrent)} of ${formatTime(safeDuration)}`}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default"
          />
        </div>

        <span className="text-[11px] font-medium tabular-nums shrink-0 text-white/85 min-w-[30px] text-right">
          {formatTime(safeDuration)}
        </span>
      </div>

      {/* Transport (-10s, Play/Pause/Replay, +10s) + Volume (-/slider/+, Mute) + Download + Fullscreen */}
      <div className="flex items-center justify-between gap-1 text-white min-w-0">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={hasEnded ? onReplay : onTogglePlay}
            aria-label={hasEnded ? 'Replay video' : isPlaying ? 'Pause video' : 'Play video'}
            title={hasEnded ? 'Replay' : isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 flex items-center justify-center cursor-pointer transition-colors"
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
            onClick={(e) => onSeekBy(-10, e)}
            aria-label="Seek backward 10 seconds"
            title="Rewind 10s (Left Arrow)"
            className="h-7 sm:h-8 px-1 sm:px-1.5 rounded-md hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 inline-flex items-center gap-0.5 text-[10px] sm:text-[11px] font-bold tabular-nums cursor-pointer transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>10s</span>
          </button>

          <button
            type="button"
            onClick={(e) => onSeekBy(10, e)}
            aria-label="Seek forward 10 seconds"
            title="Forward 10s (Right Arrow)"
            className="h-7 sm:h-8 px-1 sm:px-1.5 rounded-md hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 inline-flex items-center gap-0.5 text-[10px] sm:text-[11px] font-bold tabular-nums cursor-pointer transition-colors whitespace-nowrap"
          >
            <span>10s</span>
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={effectiveVolume === 0 ? 'Unmute video' : 'Mute video'}
            title={effectiveVolume === 0 ? 'Unmute (M)' : 'Mute (M)'}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 flex items-center justify-center cursor-pointer transition-colors"
          >
            <VolumeIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => onVolumeStep(-0.15, e)}
            aria-label="Decrease volume"
            title="Volume down"
            className="w-5 h-7 rounded hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 flex items-center justify-center cursor-pointer transition-colors"
          >
            <Minus className="w-3 h-3" />
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={effectiveVolume}
            onChange={(e) => {
              e.stopPropagation();
              const v = Number(e.target.value);
              if (Number.isFinite(v)) onVolumeChange(v);
            }}
            aria-label="Volume level"
            aria-valuetext={`${Math.round(effectiveVolume * 100)}%`}
            className="w-10 sm:w-12 h-1.5 accent-emerald-400 cursor-pointer"
          />

          <button
            type="button"
            onClick={(e) => onVolumeStep(0.15, e)}
            aria-label="Increase volume"
            title="Volume up"
            className="w-5 h-7 rounded hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 flex items-center justify-center cursor-pointer transition-colors"
          >
            <Plus className="w-3 h-3" />
          </button>

          {canDownload && (
            <button
              type="button"
              onClick={onDownload}
              disabled={isDownloading}
              aria-label="Download video"
              title="Download MP4"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 flex items-center justify-center cursor-pointer text-white disabled:opacity-50 transition-colors"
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
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 flex items-center justify-center cursor-pointer transition-colors"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
