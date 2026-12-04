export const CANONICAL_SITE_ORIGIN = 'https://shopcart-olive.vercel.app';

export const SITE_BRAND = {
  name: 'Shopcart',
  alternateName: 'Shop Cart',
  defaultTitle: 'Shopcart — Premium Online Shopping & Direct WhatsApp Ordering',
  defaultDescription:
    'Shop electronics, audio, fashion, home essentials, and curated deals on Shopcart with fast delivery across India and instant WhatsApp ordering.',
  defaultOgImage: `${CANONICAL_SITE_ORIGIN}/icons/icon-512x512.png`,
  logoUrl: `${CANONICAL_SITE_ORIGIN}/icons/icon-512x512.png`,
  supportEmail: 'basithmm08@gmail.com',
  supportPhone: '+91-8547515968',
  currency: 'INR',
  locale: 'en_IN',
} as const;

/**
 * Reads the Google Search Console HTML meta verification token from environment variables.
 * Never invents or hardcodes a fake token — returns empty string if not configured.
 */
export function getGoogleSiteVerificationToken(): string {
  const raw =
    (typeof import.meta !== 'undefined' &&
      (import.meta as any).env &&
      (import.meta as any).env.VITE_GOOGLE_SITE_VERIFICATION) ||
    '';
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const metaContentMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  if (metaContentMatch && metaContentMatch[1]) {
    return metaContentMatch[1].trim();
  }
  return trimmed.replace(/^["']|["']$/g, '').trim();
}

export function buildCanonicalUrl(pathname: string): string {
  const clean = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const normalized = clean === '/' ? '/' : clean.replace(/\/+$/, '');
  return `${CANONICAL_SITE_ORIGIN}${normalized}`;
}

export const PRIVATE_NOINDEX_PAGES = new Set([
  'admin',
  'admin-login',
  'access-denied',
  'login',
  'register',
  'forgot-password',
  'reset-password',
  'account',
  'checkout',
  'cart',
  'track-order',
]);
