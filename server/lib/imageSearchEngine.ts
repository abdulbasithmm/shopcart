// Server-side AI Image Search Validation, Visual Analysis Parsing & Grounded Catalog Matching
//
// Security & Accuracy Guarantees:
// 1. Strictly validates MIME type, file size (<= 5 MB), and binary magic bytes (JPEG/PNG/WEBP).
// 2. Never persists uploaded customer images to disk or database — callers discard Buffer after use.
// 3. Searches ONLY actual active Supabase products using name, category, descriptions, features,
//    specs, colors, tags, and verified image_url / images gallery fields.
// 4. Never invents products, prices, stock, specs, or images.
// 5. Enforces strict relevance gating so unavailable products return empty matches with the exact
//    honest message: "I couldn't find a matching product in Shopcart right now."

import type { DigitalProduct, Product } from '../../src/types/index.js';
import { levenshteinDistance, runSmartCatalogSearch } from '../../src/utils/smartSearch.js';

export const NO_IMAGE_MATCH_EXACT_TEXT =
  "I couldn't find a matching product in Shopcart right now.";

export const MAX_IMAGE_SEARCH_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ImageSearchContext {
  detectedItem: string;
  productType: string;
  category: string;
  colors: string[];
  shape: string;
  materials: string[];
  visibleFeatures: string[];
  visualDescription: string;
  keywords: string[];
  matchedProductIds: string[];
}

export interface ParsedVisionAnalysis {
  detectedItem: string;
  productType: string;
  category: string;
  colors: string[];
  shape: string;
  materials: string[];
  visibleFeatures: string[];
  visualDescription: string;
  keywords: string[];
}

export interface ValidatedImagePayload {
  ok: true;
  buffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
}

export interface InvalidImagePayload {
  ok: false;
  error: string;
}

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function detectMagicByteMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Validates uploaded image MIME type, base64 encoding, byte length, and binary magic bytes.
 */
export function validateUploadedImage(
  contentType: unknown,
  base64Data: unknown
): ValidatedImagePayload | InvalidImagePayload {
  const normalizedMime = String(contentType || '').toLowerCase().trim();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    return {
      ok: false,
      error: 'Unsupported image format. Please upload a JPG, JPEG, PNG, or WEBP image.',
    };
  }

  if (typeof base64Data !== 'string' || !base64Data.trim()) {
    return {
      ok: false,
      error: 'Image data is required. Please choose a valid JPG, PNG, or WEBP image.',
    };
  }

  const trimmed = base64Data.trim();
  const dataUriMatch = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/s.exec(trimmed);
  if (dataUriMatch) {
    const uriMime = dataUriMatch[1].toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(uriMime)) {
      return {
        ok: false,
        error: 'Unsupported image format. Please upload a JPG, JPEG, PNG, or WEBP image.',
      };
    }
  }

  const rawBase64 = (dataUriMatch ? dataUriMatch[2] : trimmed).replace(/\s+/g, '');
  if (!rawBase64 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
    return {
      ok: false,
      error: 'Invalid image data. Please upload a valid JPG, PNG, or WEBP image file.',
    };
  }

  // Quick pre-check before Buffer allocation to avoid oversized payloads
  const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
  if (estimatedBytes > MAX_IMAGE_SEARCH_BYTES + 1024) {
    return {
      ok: false,
      error: 'Image is too large. Please upload a JPG, PNG, or WEBP image up to 5 MB.',
    };
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (!buffer.length || buffer.length > MAX_IMAGE_SEARCH_BYTES) {
    return {
      ok: false,
      error: 'Image must be between 1 byte and 5 MB.',
    };
  }

  const actualMime = detectMagicByteMime(buffer);
  if (!actualMime) {
    return {
      ok: false,
      error:
        'This file does not appear to be a valid JPG, PNG, or WEBP image. Please upload a real photo.',
    };
  }

  return {
    ok: true,
    buffer,
    mimeType: actualMime,
    sizeBytes: buffer.length,
  };
}

export const GEMINI_VISION_SYSTEM_PROMPT =
  'You are Shopcart AI Visual Product Analyst. Examine the uploaded image and describe ONLY clearly visible product attributes. ' +
  'NEVER invent hidden specifications such as wattage, battery capacity, exact dimensions, model numbers, warranties, or brand names that are not visibly readable in the image. ' +
  'Return valid JSON ONLY with these exact keys: ' +
  '{"detectedItem": string, "productType": string, "category": string, "colors": string[], "shape": string, "materials": string[], "visibleFeatures": string[], "visualDescription": string, "keywords": string[]}. ' +
  'Keep visualDescription to 1-2 concise factual sentences describing only what is visibly seen. Include 5-10 practical shopping search keywords in keywords.';

export function buildVisionUserPrompt(caption?: string): string {
  const cleanCaption = String(caption || '').trim().slice(0, 240);
  const base =
    'Analyze the main shoppable product visible in this image. Identify the visible product name/type, likely e-commerce category, dominant colors, shape/form factor, visible materials, observable physical features, a brief factual visual description, and concise search keywords.';
  return cleanCaption
    ? `${base}\nCustomer note accompanying the image: "${cleanCaption}"`
    : base;
}

function sanitizeStringArray(val: unknown, maxItems = 10, maxLen = 60): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    const clean = String(item || '').trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function parseVisionJsonResponse(rawText: string): ParsedVisionAnalysis | null {
  const cleanJson = String(rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleanJson) return null;

  let parsed: any = null;
  try {
    parsed = JSON.parse(cleanJson);
  } catch {
    const start = cleanJson.indexOf('{');
    const end = cleanJson.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        parsed = JSON.parse(cleanJson.slice(start, end + 1));
      } catch {
        return null;
      }
    }
  }

  if (!parsed || typeof parsed !== 'object') return null;

  const detectedItem = String(parsed.detectedItem || parsed.item || '').trim().slice(0, 120);
  const productType = String(parsed.productType || parsed.type || detectedItem).trim().slice(0, 100);
  const category = String(parsed.category || '').trim().slice(0, 80);
  const colors = sanitizeStringArray(parsed.colors, 6, 32);
  const shape = String(parsed.shape || '').trim().slice(0, 80);
  const materials = sanitizeStringArray(parsed.materials, 6, 40);
  const visibleFeatures = sanitizeStringArray(parsed.visibleFeatures, 8, 80);
  const keywords = sanitizeStringArray(parsed.keywords, 12, 48);

  const fallbackDescParts = [
    detectedItem || productType,
    colors.length ? `in ${colors.join(', ')}` : '',
    materials.length ? `made with visible ${materials.join(', ')}` : '',
    shape ? `with a ${shape} shape` : '',
  ].filter(Boolean);

  const visualDescription =
    String(parsed.visualDescription || '').trim().slice(0, 320) ||
    (fallbackDescParts.length ? `${fallbackDescParts.join(' ')}.` : '');

  if (!detectedItem && !productType && keywords.length === 0) {
    return null;
  }

  return {
    detectedItem: detectedItem || productType || 'Uploaded item',
    productType: productType || detectedItem || '',
    category,
    colors,
    shape,
    materials,
    visibleFeatures,
    visualDescription,
    keywords,
  };
}

// Generic descriptors that should boost a real match, NOT trigger a false-positive match on their own
const GENERIC_NON_SUBJECT_TOKENS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'item',
  'product',
  'object',
  'thing',
  'shopcart',
  'home',
  'kitchen',
  'house',
  'household',
  'daily',
  'modern',
  'portable',
  'mini',
  'small',
  'large',
  'medium',
  'compact',
  'handheld',
  'manual',
  'electric',
  'wireless',
  'smart',
  'set',
  'pack',
  'kit',
  'tool',
  'tools',
  'accessory',
  'accessories',
  'device',
  'gadget',
  'design',
  'style',
  'stylish',
  'new',
  'best',
  'good',
  'quality',
  'premium',
  'white',
  'black',
  'grey',
  'gray',
  'silver',
  'blue',
  'red',
  'green',
  'yellow',
  'orange',
  'pink',
  'purple',
  'brown',
  'beige',
  'clear',
  'transparent',
  'gold',
  'golden',
  'metallic',
  'plastic',
  'metal',
  'steel',
  'stainless',
  'wood',
  'wooden',
  'glass',
  'fabric',
  'cotton',
  'leather',
  'silicone',
  'rubber',
  'ceramic',
  'acrylic',
  'round',
  'square',
  'rectangular',
  'cylindrical',
  'flat',
  'curved',
  'oval',
  'slim',
  'handle',
  'lid',
  'cap',
  'cover',
  'box',
  'holder',
  'stand',
  'rack',
  'case',
  'bag',
  'use',
  'multi',
  'multipurpose',
  'general',
  'other',
  'unknown',
  'photo',
  'image',
  'picture',
]);

// Visual similarity synonym groups for everyday e-commerce categories
const VISUAL_SYNONYM_GROUPS: string[][] = [
  ['mop', 'squeegee', 'wiper', 'scrubber', 'sponge', 'cleaning', 'cleaner', 'duster', 'sweeper', 'foldable', 'foltable'],
  ['jar', 'jars', 'container', 'containers', 'canister', 'canisters', 'storage', 'airtight', 'pantry', 'organizer', 'bottle', 'bottles', 'dabba', 'tiffin'],
  ['earbuds', 'earphones', 'headphones', 'headset', 'airpods', 'buds', 'audio'],
  ['watch', 'smartwatch', 'wristwatch', 'timepiece', 'band', 'tracker'],
  ['shoe', 'shoes', 'sneaker', 'sneakers', 'footwear', 'sandals', 'slippers', 'boots', 'loafers'],
  ['shirt', 'tshirt', 'tee', 'top', 'polo', 'kurta', 'dress', 'hoodie', 'jacket', 'apparel', 'clothing'],
  ['mug', 'cup', 'tumbler', 'flask', 'thermos', 'sipper', 'drinkware'],
  ['lamp', 'light', 'lantern', 'bulb', 'led', 'lighting', 'torch'],
  ['backpack', 'handbag', 'tote', 'purse', 'wallet', 'pouch', 'luggage', 'sling'],
  ['phone', 'smartphone', 'mobile', 'charger', 'cable', 'adapter', 'powerbank'],
  ['serum', 'cream', 'lotion', 'moisturizer', 'cleanser', 'skincare', 'cosmetic', 'perfume', 'makeup'],
  ['ebook', 'book', 'guide', 'template', 'notion', 'figma', 'ui', 'course', 'software', 'digital'],
];

function tokenize(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

function singularize(token: string): string {
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 3 && token.endsWith('es') && !token.endsWith('ses')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

function expandWithSynonyms(tokens: string[]): Set<string> {
  const expanded = new Set<string>();
  for (const raw of tokens) {
    const s = singularize(raw);
    expanded.add(raw);
    expanded.add(s);
    for (const group of VISUAL_SYNONYM_GROUPS) {
      if (group.includes(raw) || group.includes(s)) {
        for (const syn of group) expanded.add(syn);
      }
    }
  }
  return expanded;
}

function tokensMatchFuzzy(a: string, b: string): boolean {
  const sa = singularize(a);
  const sb = singularize(b);
  if (a === b || sa === sb) return true;
  if (sa.length >= 4 && sb.length >= 4 && (sa.startsWith(sb) || sb.startsWith(sa))) return true;
  if (sa.length >= 5 && sb.length >= 5 && levenshteinDistance(sa, sb) <= 1) return true;
  return false;
}

function extractBudgetFromCaption(caption?: string): { minPrice?: number; maxPrice?: number } {
  const text = String(caption || '');
  const maxMatch = /(?:under|below|less\s+than|max|upto|up\s+to|within)\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})/i.exec(text);
  const minMatch = /(?:above|over|more\s+than|min)\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})/i.exec(text);
  return {
    maxPrice: maxMatch ? Number(maxMatch[1]) : undefined,
    minPrice: minMatch ? Number(minMatch[1]) : undefined,
  };
}

/**
 * Removes generic marketplace legal/supplier disclaimer boilerplate (e.g., "storage instructions
 * and conditions", manufacturer/importer notices) so boilerplate words never trigger false matches.
 */
function stripSupplierDisclaimer(text?: string): string {
  const raw = String(text || '');
  if (!raw) return '';
  const disclaimerIdx = raw.search(
    /\b(?:legal\s+disclaimer|supplier\s+information|manufacturer\s+information|importer\s+information|packer\s+information|country\s+of\s+origin\s*:|disclaimer\s*:)\b/i
  );
  return disclaimerIdx >= 0 ? raw.slice(0, disclaimerIdx).trim() : raw;
}

/**
 * Matches an analyzed product image strictly against active Supabase physical & digital products.
 * Returns empty arrays when no genuinely similar product exists in Shopcart.
 */
export function matchCatalogByVisualAnalysis(
  analysis: ParsedVisionAnalysis,
  physicalProducts: Product[],
  digitalProducts: DigitalProduct[],
  userCaption?: string
): { physical: Product[]; digital: DigitalProduct[] } {
  const subjectRawTokens = tokenize(
    [analysis.detectedItem, analysis.productType, ...analysis.keywords].join(' ')
  ).filter((t) => !GENERIC_NON_SUBJECT_TOKENS.has(t));

  const expandedSubjectTokens = expandWithSynonyms(subjectRawTokens);
  const categoryTokens = tokenize(analysis.category);
  const colorTokens = tokenize(analysis.colors.join(' '));
  const materialTokens = tokenize(analysis.materials.join(' '));
  const featureTokens = tokenize([...analysis.visibleFeatures, analysis.shape].join(' ')).filter(
    (t) => !GENERIC_NON_SUBJECT_TOKENS.has(t)
  );
  const budget = extractBudgetFromCaption(userCaption);

  // Also run smart catalog search with the concise core terms to capture any high-confidence matches
  const coreQuery = [analysis.detectedItem, analysis.productType, ...analysis.keywords.slice(0, 4)]
    .filter(Boolean)
    .join(' ');
  const smartRes = coreQuery
    ? runSmartCatalogSearch(coreQuery, physicalProducts, digitalProducts, {
        limitPhysical: 6,
        limitDigital: 3,
      })
    : { physical: [], digital: [] };
  const smartPhysicalIds = new Set(smartRes.physical.map((p) => p.id));
  const smartDigitalIds = new Set(smartRes.digital.map((d) => d.id));

  const scoredPhysical: Array<{ product: Product; score: number }> = [];

  for (const prod of physicalProducts) {
    if (prod.isActive === false) continue;
    if (budget.maxPrice !== undefined && prod.price > budget.maxPrice) continue;
    if (budget.minPrice !== undefined && prod.price < budget.minPrice) continue;

    const nameTokens = tokenize(prod.name);
    const cleanedFullDesc = stripSupplierDisclaimer(prod.fullDescription);
    const primaryCorpusTokens = tokenize(
      [
        prod.name,
        prod.brand,
        prod.shortDescription,
        ...(prod.features || []),
        ...(prod.tags || []),
        ...Object.values(prod.specs || {}),
      ].join(' ')
    );
    const descCorpusTokens = tokenize(
      [
        prod.name,
        prod.brand,
        prod.category,
        prod.shortDescription,
        cleanedFullDesc,
        ...(prod.features || []),
        ...(prod.tags || []),
        ...Object.values(prod.specs || {}),
      ].join(' ')
    );
    const prodColorTokens = tokenize(
      (prod.colors || []).map((c) => (typeof c === 'string' ? c : c?.name || '')).join(' ')
    );
    const prodCategoryTokens = tokenize(prod.category);

    let subjectNameHits = 0;
    let subjectPrimaryHits = 0;
    let subjectDescHits = 0;
    let directSubjectHits = 0;

    for (const st of subjectRawTokens) {
      if (nameTokens.some((nt) => tokensMatchFuzzy(st, nt))) {
        directSubjectHits += 1;
        subjectNameHits += 1;
      } else if (primaryCorpusTokens.some((pt) => tokensMatchFuzzy(st, pt))) {
        directSubjectHits += 1;
        subjectPrimaryHits += 1;
      } else if (descCorpusTokens.some((dt) => tokensMatchFuzzy(st, dt))) {
        directSubjectHits += 1;
        subjectDescHits += 1;
      }
    }

    let synonymHits = 0;
    for (const ext of expandedSubjectTokens) {
      if (GENERIC_NON_SUBJECT_TOKENS.has(ext)) continue;
      if (nameTokens.some((nt) => tokensMatchFuzzy(ext, nt))) {
        synonymHits += 2;
      } else if (primaryCorpusTokens.some((pt) => tokensMatchFuzzy(ext, pt))) {
        synonymHits += 1;
      } else if (descCorpusTokens.some((dt) => tokensMatchFuzzy(ext, dt))) {
        synonymHits += 0.5;
      }
    }

    // Strict relevance gate: MUST match at least one concrete product subject token or synonym
    // (prevents a random guitar or unrelated item from falsely matching catalog items)
    const hasConcreteSubjectMatch =
      subjectNameHits > 0 ||
      subjectPrimaryHits > 0 ||
      subjectDescHits >= 2 ||
      synonymHits >= 2;
    if (!hasConcreteSubjectMatch) continue;

    let score =
      directSubjectHits * 8 +
      subjectNameHits * 7 +
      subjectPrimaryHits * 4 +
      subjectDescHits * 2 +
      Math.min(synonymHits, 8) * 2;

    // Category alignment boost
    if (
      categoryTokens.length > 0 &&
      categoryTokens.some((ct) => prodCategoryTokens.some((pct) => tokensMatchFuzzy(ct, pct)))
    ) {
      score += 4;
    }

    // Color alignment boost
    if (
      colorTokens.length > 0 &&
      colorTokens.some(
        (ct) =>
          prodColorTokens.some((pct) => tokensMatchFuzzy(ct, pct)) ||
          descCorpusTokens.some((dt) => tokensMatchFuzzy(ct, dt))
      )
    ) {
      score += 2;
    }

    // Material & feature alignment boost
    if (
      materialTokens.length > 0 &&
      materialTokens.some((mt) => descCorpusTokens.some((dt) => tokensMatchFuzzy(mt, dt)))
    ) {
      score += 2;
    }
    if (
      featureTokens.length > 0 &&
      featureTokens.some((ft) => descCorpusTokens.some((dt) => tokensMatchFuzzy(ft, dt)))
    ) {
      score += 2;
    }

    // Smart catalog search corroboration
    if (smartPhysicalIds.has(prod.id)) {
      score += 3;
    }

    // Slight tie-breaker for products with verified real image_url / gallery images and in-stock status
    const hasVerifiedImage = Boolean(prod.image || (prod.images && prod.images.length > 0));
    if (hasVerifiedImage) score += 0.5;
    if (prod.inStock) score += 0.5;

    if (score >= 10) {
      scoredPhysical.push({ product: prod, score });
    }
  }

  scoredPhysical.sort((a, b) => b.score - a.score);

  // Drop weak trailing false-positives when a strong visual match is found
  const topPhysicalScore = scoredPhysical[0]?.score ?? 0;
  const filteredPhysical =
    topPhysicalScore >= 20
      ? scoredPhysical.filter((entry) => entry.score >= topPhysicalScore * 0.45)
      : scoredPhysical;

  // Only match digital products if the uploaded image genuinely depicts a digital product/template/ebook/UI/software
  const looksDigitalImage =
    /\b(ebook|book|template|notion|figma|ui|dashboard|software|app|course|digital|pdf|worksheet|planner|mockup|website|code)\b/i.test(
      [analysis.detectedItem, analysis.productType, analysis.category, ...analysis.keywords].join(' ')
    );

  const scoredDigital: Array<{ product: DigitalProduct; score: number }> = [];
  if (looksDigitalImage || filteredPhysical.length === 0) {
    for (const dig of digitalProducts) {
      if (dig.isActive === false) continue;
      if (budget.maxPrice !== undefined && dig.price > budget.maxPrice) continue;
      if (budget.minPrice !== undefined && dig.price < budget.minPrice) continue;

      const titleTokens = tokenize(dig.title);
      const corpusTokens = tokenize(
        [
          dig.title,
          dig.categoryName,
          dig.tagline,
          dig.shortDescription,
          dig.fullDescription,
          dig.fileFormat,
        ].join(' ')
      );

      let directHits = 0;
      let titleHits = 0;
      for (const st of subjectRawTokens) {
        if (titleTokens.some((tt) => tokensMatchFuzzy(st, tt))) {
          directHits += 1;
          titleHits += 1;
        } else if (corpusTokens.some((ct) => tokensMatchFuzzy(st, ct))) {
          directHits += 1;
        }
      }

      if (directHits === 0) continue;
      // Require stronger match for digital items unless the image clearly depicts something digital
      const score =
        directHits * 6 + titleHits * 5 + (smartDigitalIds.has(dig.id) ? 3 : 0);
      const minThreshold = looksDigitalImage ? 8 : 14;
      if (score >= minThreshold) {
        scoredDigital.push({ product: dig, score });
      }
    }
    scoredDigital.sort((a, b) => b.score - a.score);
  }

  return {
    physical: filteredPhysical.slice(0, 6).map((s) => s.product),
    digital: scoredDigital.slice(0, 3).map((s) => s.product),
  };
}

/**
 * Formats an honest, concise, Markdown-formatted assistant summary for image search results.
 */
export function buildImageSearchReply(options: {
  analysis: ParsedVisionAnalysis;
  physicalProducts: Product[];
  digitalProducts: DigitalProduct[];
  isMalayalam?: boolean;
}): string {
  const { analysis, physicalProducts, digitalProducts, isMalayalam } = options;
  const totalMatches = physicalProducts.length + digitalProducts.length;

  const attributeBits: string[] = [];
  if (analysis.category) attributeBits.push(`**Category:** ${analysis.category}`);
  if (analysis.colors.length > 0) attributeBits.push(`**Colour:** ${analysis.colors.join(', ')}`);
  if (analysis.materials.length > 0)
    attributeBits.push(`**Visible Material:** ${analysis.materials.join(', ')}`);
  if (analysis.shape) attributeBits.push(`**Shape:** ${analysis.shape}`);

  const summaryBlock = [
    `**Visual Analysis:** ${analysis.detectedItem}`,
    analysis.visualDescription ? analysis.visualDescription : null,
    attributeBits.length > 0 ? attributeBits.join(' · ') : null,
  ]
    .filter(Boolean)
    .join('\n');

  if (totalMatches === 0) {
    return isMalayalam
      ? `${summaryBlock}\n\n${NO_IMAGE_MATCH_EXACT_TEXT}\n*(നിലവിൽ Shopcart-ൽ ഇതിനോട് സാമ്യമുള്ള പ്രോഡക്റ്റ് കണ്ടെത്താനായില്ല.)*`
      : `${summaryBlock}\n\n${NO_IMAGE_MATCH_EXACT_TEXT}`;
  }

  const introLine = isMalayalam
    ? `Shopcart കാറ്റലോഗിൽ **${totalMatches}** സാമ്യമുള്ള ${totalMatches === 1 ? 'പ്രോഡക്റ്റ്' : 'പ്രോഡക്റ്റുകൾ'} കണ്ടെത്തി:`
    : `Found **${totalMatches}** matching ${totalMatches === 1 ? 'product' : 'products'} in Shopcart's catalogue:`;

  return `${summaryBlock}\n\n${introLine}`;
}
