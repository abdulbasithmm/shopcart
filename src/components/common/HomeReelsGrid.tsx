import React, { useState } from 'react';
import { Film, Heart, Play } from 'lucide-react';
import { Product, VideoItem } from '../../types';
import { isSafeHttpUrl, parseCleanVideoUrl } from '../../utils/videoSource';
import { formatPrice } from '../../utils/format';

interface HomeReelsGridProps {
  videos: VideoItem[];
  products: Product[];
  onOpenReel: (videoId: string) => void;
  maxItems?: number;
}

function isSocialPageUrl(candidate: string): boolean {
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
}

const HomeReelCard: React.FC<{
  video: VideoItem;
  linkedProduct: Product | null;
  onOpenReel: (videoId: string) => void;
}> = ({ video, linkedProduct, onOpenReel }) => {
  const parsed = parseCleanVideoUrl(video.videoUrl);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [prodFailed, setProdFailed] = useState(false);
  const [providerPosterFailed, setProviderPosterFailed] = useState(false);

  const validThumb =
    !thumbFailed && video.thumbnailUrl && isSafeHttpUrl(video.thumbnailUrl) && !isSocialPageUrl(video.thumbnailUrl)
      ? video.thumbnailUrl
      : null;
  const linkedImg = linkedProduct?.image || linkedProduct?.images?.[0] || null;
  const validProd = !prodFailed && linkedImg && isSafeHttpUrl(linkedImg) ? linkedImg : null;
  const validProviderPoster =
    !providerPosterFailed && parsed.valid && parsed.posterUrl && isSafeHttpUrl(parsed.posterUrl)
      ? parsed.posterUrl
      : null;

  const coverImage = validThumb || validProd || validProviderPoster;
  const isDirectVideo = parsed.valid && parsed.kind === 'direct';

  const handleImgError = () => {
    if (validThumb) {
      setThumbFailed(true);
    } else if (validProd) {
      setProdFailed(true);
    } else if (validProviderPoster) {
      setProviderPosterFailed(true);
    }
  };

  return (
    <button
      type="button"
      onClick={() => onOpenReel(video.id)}
      aria-label={`Watch reel: ${video.title}`}
      className="group relative w-full aspect-[9/16] rounded-2xl overflow-hidden bg-slate-950 border border-slate-200/80 shadow-xs text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0b5c37] focus-visible:ring-offset-2"
    >
      {coverImage ? (
        <img
          src={coverImage}
          alt={video.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={handleImgError}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : isDirectVideo ? (
        <video
          src={parsed.playUrl}
          muted
          playsInline
          preload="metadata"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 bg-slate-900 flex items-center justify-center">
          <Film className="w-10 h-10 text-slate-600" />
        </div>
      )}

      {/* Measured contrast scrim for legible bottom metadata */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-slate-950/10" />

      {/* Clean Shopcart Play Affordance — zero YouTube/platform branding */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#0b5c37]/92 group-hover:bg-[#08482b] text-white shadow-lg flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
          <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-white ml-0.5" />
        </span>
      </div>

      {/* Bottom Title, Price & Likes */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 space-y-1">
        <p className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2 drop-shadow-xs">
          {video.title}
        </p>
        <div className="flex items-center justify-between gap-2 text-[11px] text-white/90">
          {linkedProduct ? (
            <span className="font-bold text-emerald-300 tabular-nums truncate">
              {formatPrice(linkedProduct.price)}
            </span>
          ) : (
            <span className="font-medium text-white/75 truncate">Watch reel</span>
          )}
          <span className="inline-flex items-center gap-1 tabular-nums shrink-0 text-white/90">
            <Heart className="w-3 h-3 fill-white/90 text-white/90" />
            <span>{video.likesCount}</span>
          </span>
        </div>
      </div>
    </button>
  );
};

/**
 * Instagram-style Portrait (9:16) Video Preview Grid for the Shopcart Homepage.
 * Tapping any portrait card opens the Play / Reels section directly on that video
 * so shoppers can vertically scroll through all reels seamlessly.
 */
export const HomeReelsGrid: React.FC<HomeReelsGridProps> = ({
  videos,
  products,
  onOpenReel,
  maxItems = 8,
}) => {
  const displayed = videos.slice(0, maxItems);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
      {displayed.map((video) => {
        const linkedProduct =
          video.product ||
          (video.productId ? products.find((p) => p.id === video.productId) || null : null);
        return (
          <HomeReelCard
            key={video.id}
            video={video}
            linkedProduct={linkedProduct}
            onOpenReel={onOpenReel}
          />
        );
      })}
    </div>
  );
};
