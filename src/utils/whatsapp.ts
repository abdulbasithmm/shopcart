import { buildProductShareUrl } from './share';

/**
 * Shopcart WhatsApp Business Checkout Utilities
 * Official WhatsApp Business Number: +91 8547515968
 */

export const SHOPCART_WHATSAPP_NUMBER_DISPLAY = '+91 8547515968';
export const WHATSAPP_BUSINESS_DISPLAY = SHOPCART_WHATSAPP_NUMBER_DISPLAY;
export const SHOPCART_WHATSAPP_NUMBER_E164 = '918547515968';
export const SHOPCART_WHATSAPP_BASE_URL = `https://wa.me/${SHOPCART_WHATSAPP_NUMBER_E164}`;

export interface WhatsAppOrderItemInput {
  productId?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal?: number;
  productUrl?: string;
  productImageUrl?: string | null;
  selectedColor?: string | null;
  selectedSize?: string | null;
}

export interface WhatsAppOrderMessageInput {
  orderNumber?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  country?: string;
  houseBuilding: string;
  streetRoad?: string;
  street?: string;
  landmark?: string;
  city: string;
  district?: string;
  state: string;
  pinCode: string;
  deliveryInstructions?: string;
  items: WhatsAppOrderItemInput[];
  subtotal: number;
  discountAmount?: number;
  shippingFee?: number;
  deliveryCharge?: number;
  taxAmount?: number;
  grandTotal: number;
}

function formatInrPlain(amount: number): string {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const rounded = Number(safe.toFixed(2));
  return rounded.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export function resolveProductPageUrl(item: Pick<WhatsAppOrderItemInput, 'productId' | 'productUrl'>): string {
  if (item.productUrl && item.productUrl.trim()) {
    return item.productUrl.trim();
  }
  if (item.productId && item.productId.trim()) {
    const built = buildProductShareUrl(item.productId.trim());
    if (built) return built;
    return `https://shopcart-olive.vercel.app/product/${encodeURIComponent(item.productId.trim())}`;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/shop`;
  }
  return 'https://shopcart-olive.vercel.app/shop';
}

function resolveProductImageUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/') && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${trimmed}`;
  }
  return null;
}

/**
 * Formats a clean, professional WhatsApp order message for Direct WhatsApp Checkout.
 */
export function formatWhatsAppOrderMessage(input: WhatsAppOrderMessageInput): string {
  const safeCountry = (input.country || 'India').trim();
  const safeHouse = (input.houseBuilding || '').trim() || 'N/A';
  const safeStreet = (input.streetRoad || input.street || '').trim() || 'N/A';
  const safeLandmark = (input.landmark || '').trim() || 'N/A';
  const safeCity = (input.city || '').trim() || 'N/A';
  const safeState = (input.state || '').trim() || 'N/A';
  const safePin = (input.pinCode || '').trim() || 'N/A';
  const safeInstructions = (input.deliveryInstructions || '').trim() || 'None';
  const safeEmail = (input.customerEmail || '').trim();
  const safeOrderNumber = (input.orderNumber || '').trim();

  const productBlocks = input.items.map((item, idx) => {
    const variantParts = [
      item.selectedColor ? `Color: ${item.selectedColor}` : '',
      item.selectedSize ? `Size: ${item.selectedSize}` : '',
    ].filter(Boolean);
    const displayName =
      variantParts.length > 0 ? `${item.name} (${variantParts.join(', ')})` : item.name;
    const itemHeading = input.items.length > 1 ? `${idx + 1}. ${displayName}` : displayName;
    const productLink = resolveProductPageUrl(item);
    const imageLink = resolveProductImageUrl(item.productImageUrl);
    const qty = Math.max(1, Number(item.quantity || 1));
    const unitPrice = Number(item.unitPrice || 0);
    const linePrice =
      item.lineTotal !== undefined && Number.isFinite(Number(item.lineTotal))
        ? Number(item.lineTotal)
        : unitPrice * qty;

    const itemLines = [
      itemHeading,
      `Product Link: ${productLink}`,
      ...(imageLink ? [`Product Image: ${imageLink}`] : []),
      `Quantity: ${qty}`,
      `Price: ₹${formatInrPlain(unitPrice)} each`,
      ...(qty > 1 ? [`Item Total: ₹${formatInrPlain(linePrice)}`] : []),
    ];

    return itemLines.join('\n');
  });

  const resolvedShipping = Number(input.shippingFee ?? input.deliveryCharge ?? 0);
  const shippingLabel =
    resolvedShipping > 0 ? `₹${formatInrPlain(resolvedShipping)}` : '₹0 (FREE)';
  const discountValue = Math.max(0, Number(input.discountAmount || 0));

  const lines: string[] = [
    'SHOPCART – NEW WHATSAPP ORDER',
    ...(safeOrderNumber ? ['', `Order Number: ${safeOrderNumber}`] : []),
    '',
    'CUSTOMER DETAILS',
    `Name: ${input.customerName.trim()}`,
    `Phone: ${input.customerPhone.trim()}`,
    ...(safeEmail ? [`Email: ${safeEmail}`] : []),
    '',
    'DELIVERY ADDRESS',
    `House/Building: ${safeHouse}`,
    `Street/Road: ${safeStreet}`,
    `Landmark: ${safeLandmark}`,
    `City: ${safeCity}`,
    ...(input.district?.trim() ? [`District: ${input.district.trim()}`] : []),
    `State: ${safeState}`,
    `PIN / Postal Code: ${safePin}`,
    `Country: ${safeCountry}`,
    `Delivery Instructions: ${safeInstructions}`,
    '',
    'ORDER ITEMS',
    productBlocks.join('\n\n'),
    '',
    'PRICE SUMMARY',
    `Cart Subtotal: ₹${formatInrPlain(input.subtotal)}`,
    ...(discountValue > 0 ? [`Discount: -₹${formatInrPlain(discountValue)}`] : []),
    `Shipping Charge: ${shippingLabel}`,
    ...(Number(input.taxAmount || 0) > 0 ? [`GST / Tax: ₹${formatInrPlain(Number(input.taxAmount))}`] : []),
    `Final Total: ₹${formatInrPlain(input.grandTotal)}`,
    '',
    'Please confirm availability, payment details, and delivery timeline for this order.',
  ];

  return lines.join('\n');
}

/**
 * Generates the URL-encoded WhatsApp redirect URL (https://wa.me/918547515968?text=...)
 */
export function buildWhatsAppOrderUrl(input: WhatsAppOrderMessageInput): string {
  const message = formatWhatsAppOrderMessage(input);
  return `${SHOPCART_WHATSAPP_BASE_URL}?text=${encodeURIComponent(message)}`;
}

/**
 * Safely launches an external WhatsApp URL using a synthetic anchor click
 * (works reliably across desktop, mobile browsers, and iframe previews without window.open popups).
 */
export function openWhatsAppUrl(url: string): void {
  if (typeof document === 'undefined' || !url) return;
  try {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch {
    if (typeof window !== 'undefined') {
      window.location.href = url;
    }
  }
}

/**
 * Builds a clean WhatsApp chat link to contact a customer directly from Admin Orders.
 * Normalizes 10-digit Indian phone numbers by prefixing country code 91.
 */
export function buildCustomerWhatsAppChatUrl(
  rawPhone?: string | null,
  prefillMessage?: string
): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 8) return null;
  const e164 = digits.length === 10 ? `91${digits}` : digits;
  const base = `https://wa.me/${e164}`;
  return prefillMessage ? `${base}?text=${encodeURIComponent(prefillMessage)}` : base;
}

export interface DigitalWhatsAppOrderInput {
  productId: string;
  title: string;
  categoryName: string;
  fileFormat: string;
  version?: string;
  licenseType?: string;
  price: number;
  customerName?: string;
  customerEmail?: string;
  productUrl?: string;
}

export function formatDigitalWhatsAppOrderMessage(input: DigitalWhatsAppOrderInput): string {
  const safeUrl =
    input.productUrl?.trim() ||
    (typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/digital/${encodeURIComponent(input.productId)}`
      : `https://shopcart-olive.vercel.app/digital/${encodeURIComponent(input.productId)}`);

  const lines: string[] = [
    'SHOPCART DIGITAL – INSTANT DOWNLOAD ORDER',
    '',
    'DIGITAL ITEM',
    `Product: ${input.title.trim()}`,
    `Category: ${input.categoryName.trim()}`,
    `Format: ${input.fileFormat.trim()}${input.version?.trim() ? ` (${input.version.trim()})` : ''}`,
    ...(input.licenseType?.trim() ? [`License: ${input.licenseType.trim()}`] : []),
    `Price: ₹${formatInrPlain(input.price)}`,
    `Product Link: ${safeUrl}`,
  ];

  if (input.customerName?.trim() || input.customerEmail?.trim()) {
    lines.push('', 'BUYER DETAILS');
    if (input.customerName?.trim()) lines.push(`Name: ${input.customerName.trim()}`);
    if (input.customerEmail?.trim()) lines.push(`Delivery Email: ${input.customerEmail.trim()}`);
  }

  lines.push(
    '',
    'Please share payment details and instant download access for this digital product.'
  );

  return lines.join('\n');
}

export function buildDigitalWhatsAppOrderUrl(input: DigitalWhatsAppOrderInput): string {
  const message = formatDigitalWhatsAppOrderMessage(input);
  return `${SHOPCART_WHATSAPP_BASE_URL}?text=${encodeURIComponent(message)}`;
}

export interface DigitalCartWhatsAppOrderItemInput {
  productId: string;
  title: string;
  categoryName: string;
  fileFormat: string;
  version?: string;
  licenseType?: string;
  price: number;
  quantity: number;
}

export interface DigitalCartWhatsAppOrderInput {
  items: DigitalCartWhatsAppOrderItemInput[];
  total: number;
  customerName?: string;
  customerEmail?: string;
}

export function formatDigitalCartWhatsAppOrderMessage(
  input: DigitalCartWhatsAppOrderInput
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://shopcart-olive.vercel.app';

  const itemBlocks = input.items.map((item, idx) => {
    const qty = Math.max(1, Number(item.quantity || 1));
    const lineTotal = item.price * qty;
    const productUrl = `${origin}/digital/${encodeURIComponent(item.productId)}`;
    return [
      `${idx + 1}. ${item.title.trim()}`,
      `Category: ${item.categoryName.trim()} | Format: ${item.fileFormat.trim()}${item.version?.trim() ? ` (${item.version.trim()})` : ''}`,
      ...(item.licenseType?.trim() ? [`License: ${item.licenseType.trim()}`] : []),
      `Quantity: ${qty} × ₹${formatInrPlain(item.price)} = ₹${formatInrPlain(lineTotal)}`,
      `Link: ${productUrl}`,
    ].join('\n');
  });

  const lines: string[] = [
    'SHOPCART DIGITAL – DIGITAL CART ORDER',
    '',
    'DIGITAL ITEMS',
    itemBlocks.join('\n\n'),
    '',
    'ORDER SUMMARY',
    `Total Digital Items: ${input.items.reduce((sum, i) => sum + Math.max(1, i.quantity), 0)}`,
    'Delivery: Instant Digital Delivery (No Physical Shipping)',
    `Grand Total: ₹${formatInrPlain(input.total)}`,
  ];

  if (input.customerName?.trim() || input.customerEmail?.trim()) {
    lines.push('', 'BUYER DETAILS');
    if (input.customerName?.trim()) lines.push(`Name: ${input.customerName.trim()}`);
    if (input.customerEmail?.trim()) lines.push(`Delivery Email: ${input.customerEmail.trim()}`);
  }

  lines.push(
    '',
    'Please share payment details and instant download access for these digital products.'
  );

  return lines.join('\n');
}

export function buildDigitalCartWhatsAppOrderUrl(input: DigitalCartWhatsAppOrderInput): string {
  const message = formatDigitalCartWhatsAppOrderMessage(input);
  return `${SHOPCART_WHATSAPP_BASE_URL}?text=${encodeURIComponent(message)}`;
}

export interface StudioWhatsAppInquiryInput {
  projectType?: string;
  serviceName?: string;
  customMessage?: string;
  projectIdea?: string;
}

/**
 * Formats a clean WhatsApp inquiry message for Shopcart Studio services.
 */
export function formatStudioWhatsAppMessage(input?: StudioWhatsAppInquiryInput): string {
  const custom = input?.customMessage?.trim();
  const idea = input?.projectIdea?.trim();
  const projectType = input?.projectType?.trim();
  const serviceName = input?.serviceName?.trim();

  if (custom && !idea) {
    return custom;
  }

  const lines: string[] = [];
  if (custom) {
    lines.push(custom);
  } else if (serviceName) {
    lines.push(
      `Hello Shopcart Studio, I want to build a ${serviceName}. Please share the details and pricing.`
    );
  } else if (projectType) {
    lines.push(
      `Hello Shopcart Studio, I am interested in ${projectType}. Please share the details and pricing.`
    );
  } else {
    lines.push(
      'Hello Shopcart Studio, I want to build a website/app. Please share the details and pricing.'
    );
  }

  if (idea) {
    lines.push('', `Project Idea: ${idea}`);
  }

  return lines.join('\n');
}

export function buildStudioWhatsAppUrl(input?: StudioWhatsAppInquiryInput): string {
  const message = formatStudioWhatsAppMessage(input);
  return `${SHOPCART_WHATSAPP_BASE_URL}?text=${encodeURIComponent(message)}`;
}
