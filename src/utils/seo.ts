import { Product } from '../types';
import {
  CANONICAL_SITE_ORIGIN,
  SITE_BRAND,
  buildCanonicalUrl,
  getGoogleSiteVerificationToken,
} from '../config/seo';

export interface PageSeoInput {
  title: string;
  description: string;
  canonicalPath: string;
  noindex?: boolean;
  ogType?: 'website' | 'product';
  ogImage?: string;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

function serializeJsonLdSafely(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function upsertMetaTag(
  attrName: 'name' | 'property',
  attrValue: string,
  content: string
): void {
  if (typeof document === 'undefined') return;
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertGoogleVerificationMeta(): void {
  if (typeof document === 'undefined') return;
  const token = getGoogleSiteVerificationToken();
  const existing = document.head.querySelector<HTMLMetaElement>(
    'meta[name="google-site-verification"]'
  );
  if (!token) {
    // Only clean up an unreplaced build placeholder; never remove a valid static token
    if (existing) {
      const currentVal = (existing.getAttribute('content') || '').trim();
      if (!currentVal || currentVal === '%VITE_GOOGLE_SITE_VERIFICATION%') {
        existing.remove();
      }
    }
    return;
  }
  if (existing) {
    if (existing.getAttribute('content') !== token) {
      existing.setAttribute('content', token);
    }
  } else {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'google-site-verification');
    meta.setAttribute('content', token);
    document.head.appendChild(meta);
  }
}

export function buildOrganizationJsonLd(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_BRAND.name,
    alternateName: SITE_BRAND.alternateName,
    url: `${CANONICAL_SITE_ORIGIN}/`,
    logo: SITE_BRAND.logoUrl,
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: SITE_BRAND.supportPhone,
      email: SITE_BRAND.supportEmail,
      contactType: 'customer service',
      areaServed: 'IN',
      availableLanguage: ['English', 'Malayalam', 'Hindi'],
    },
  };
}

export function buildWebsiteJsonLd(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_BRAND.name,
    url: `${CANONICAL_SITE_ORIGIN}/`,
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${CANONICAL_SITE_ORIGIN}/shop?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildProductJsonLd(product: Product): Record<string, unknown> {
  const canonicalUrl = buildCanonicalUrl(`/product/${encodeURIComponent(product.id)}`);
  const rawImages = [
    ...(Array.isArray(product.images) ? product.images : []),
    ...(product.image ? [product.image] : []),
  ]
    .map((img) => String(img || '').trim())
    .filter((img) => /^https?:\/\//i.test(img));

  const uniqueImages = Array.from(new Set(rawImages));
  const availability =
    product.inStock && (product.stockCount ?? 1) > 0
      ? 'https://schema.org/InStock'
      : 'https://schema.org/OutOfStock';

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.shortDescription || product.fullDescription || product.name,
    sku: product.sku || product.id,
    image: uniqueImages.length > 0 ? uniqueImages : [SITE_BRAND.defaultOgImage],
    brand: {
      '@type': 'Brand',
      name: product.brand || SITE_BRAND.name,
    },
    category: product.category,
    url: canonicalUrl,
    offers: {
      '@type': 'Offer',
      url: canonicalUrl,
      priceCurrency: SITE_BRAND.currency,
      price: Number(product.price || 0).toFixed(2),
      availability,
      itemCondition: 'https://schema.org/NewCondition',
      seller: {
        '@type': 'Organization',
        name: SITE_BRAND.name,
      },
    },
  };

  if (product.reviewsCount > 0 && product.rating > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(product.rating).toFixed(1),
      reviewCount: product.reviewsCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return schema;
}

export function applyPageSeo(input: PageSeoInput): void {
  if (typeof document === 'undefined') return;

  const title = input.title.trim() || SITE_BRAND.defaultTitle;
  const description = (input.description || SITE_BRAND.defaultDescription).trim().slice(0, 300);
  const canonicalUrl = buildCanonicalUrl(input.canonicalPath);
  const robotsValue = input.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large';
  const ogImage =
    input.ogImage && /^https?:\/\//i.test(input.ogImage)
      ? input.ogImage
      : SITE_BRAND.defaultOgImage;

  document.title = title;
  upsertMetaTag('name', 'description', description);
  upsertMetaTag('name', 'robots', robotsValue);
  upsertCanonicalLink(canonicalUrl);
  upsertGoogleVerificationMeta();

  // Open Graph
  upsertMetaTag('property', 'og:site_name', SITE_BRAND.name);
  upsertMetaTag('property', 'og:type', input.ogType || 'website');
  upsertMetaTag('property', 'og:title', title);
  upsertMetaTag('property', 'og:description', description);
  upsertMetaTag('property', 'og:url', canonicalUrl);
  upsertMetaTag('property', 'og:image', ogImage);
  upsertMetaTag('property', 'og:locale', SITE_BRAND.locale);

  // Twitter Card
  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', title);
  upsertMetaTag('name', 'twitter:description', description);
  upsertMetaTag('name', 'twitter:image', ogImage);

  // Structured Data JSON-LD
  const scriptId = 'shopcart-structured-data';
  let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (!scriptEl) {
    scriptEl = document.createElement('script');
    scriptEl.id = scriptId;
    scriptEl.type = 'application/ld+json';
    document.head.appendChild(scriptEl);
  }

  const baseSchemas: Array<Record<string, unknown>> = [
    buildOrganizationJsonLd(),
    buildWebsiteJsonLd(),
  ];

  const extraSchemas = input.jsonLd
    ? Array.isArray(input.jsonLd)
      ? input.jsonLd
      : [input.jsonLd]
    : [];

  const combined = [...baseSchemas, ...extraSchemas];
  scriptEl.textContent = serializeJsonLdSafely(combined.length === 1 ? combined[0] : combined);
}
