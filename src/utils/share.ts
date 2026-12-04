export interface SharePayload {
  title: string;
  text: string;
  url: string;
  productUrl?: string;
}

export function buildProductShareUrl(productId: string): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/product/${encodeURIComponent(productId)}`;
}

export function buildVideoShareUrl(videoId: string): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/play?video=${encodeURIComponent(videoId)}`;
}

/**
 * Builds a Shopcart-native share payload for a product video, always including
 * the Shopcart video page URL and, when linked, the associated Shopcart product URL.
 * Never links out to Instagram.
 */
export function buildVideoSharePayload(params: {
  videoId: string;
  title: string;
  description?: string;
  productId?: string | null;
  productName?: string | null;
}): SharePayload {
  const videoUrl = buildVideoShareUrl(params.videoId);
  const productUrl = params.productId ? buildProductShareUrl(params.productId) : undefined;
  const parts: string[] = [];

  if (params.description && params.description.trim()) {
    parts.push(params.description.trim());
  } else {
    parts.push(`Watch "${params.title}" on Shopcart`);
  }

  if (productUrl) {
    const productLabel = params.productName ? `Shop ${params.productName}` : 'Shop featured product';
    parts.push(`${productLabel}: ${productUrl}`);
  }

  return {
    title: params.title,
    text: parts.join('\n'),
    url: videoUrl,
    productUrl,
  };
}

export async function triggerNativeShare(payload: SharePayload): Promise<'shared' | 'aborted' | 'fallback'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return 'aborted';
      }
      return 'fallback';
    }
  }
  return 'fallback';
}
