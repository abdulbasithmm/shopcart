import type { DigitalProduct, Product } from '../../src/types/index.js';

function hasMalayalamScript(text: string): boolean {
  return /[\u0D00-\u0D7F]/.test(text);
}

/**
 * Official Shopcart WhatsApp Support & Ordering Desk.
 * Verified from src/utils/whatsapp.ts and user specification.
 */
export const SHOPCART_SUPPORT_WHATSAPP_DISPLAY = '+91 8547515968';
export const SHOPCART_SUPPORT_WHATSAPP_E164 = '918547515968';
export const SHOPCART_SUPPORT_WHATSAPP_BASE_URL = `https://wa.me/${SHOPCART_SUPPORT_WHATSAPP_E164}`;
export const SHOPCART_SUPPORT_HOURS = '9:00 AM – 10:00 PM IST';
export const SHOPCART_SUPPORT_EMAIL = 'basithmm08@gmail.com';
export const SHOPCART_HUB_LOCATION = 'Kondotty, Malappuram, Kerala, India (PIN 673638)';

export type SupportIssueTopic =
  | 'delivery_shipping'
  | 'returns_refunds'
  | 'order_status_cancel'
  | 'product_stock_info'
  | 'account_auth'
  | 'cart_checkout'
  | 'whatsapp_ordering'
  | 'payment_billing'
  | 'general_store'
  | 'human_escalation';

export type SupportLanguage = 'en' | 'ml' | 'manglish';

export interface SupportIssueMemory {
  activeTopic: SupportIssueTopic;
  topicLabel: string;
  issueSummary: string;
  relatedProductId?: string | null;
  relatedProductName?: string | null;
  lastUserQuery: string;
  needsHumanEscalation: boolean;
  language: SupportLanguage;
}

export interface SupportActionButton {
  label: string;
  page: string;
}

export interface SupportEscalationPayload {
  recommended: boolean;
  label: string;
  phoneDisplay: string;
  whatsappUrl: string;
  prefilledMessage: string;
  reason: string;
}

export interface SupportPayload {
  topic: SupportIssueTopic;
  topicLabel: string;
  language: SupportLanguage;
  escalation: SupportEscalationPayload;
  actions: SupportActionButton[];
  suggestedFollowUps: string[];
  privacyWarning?: string | null;
}

export interface SupportIntentAnalysis {
  isSupportQuery: boolean;
  isSupportFollowUp: boolean;
  topic: SupportIssueTopic;
  topicLabel: string;
  language: SupportLanguage;
  needsHumanEscalation: boolean;
  escalationReason: string;
  asksAboutProductStockOrUsage: boolean;
  asksAboutOrderRecords: boolean;
  containsSensitiveCredentials: boolean;
  asksOtherCustomerData: boolean;
}

const TOPIC_LABELS: Record<SupportIssueTopic, string> = {
  delivery_shipping: 'Delivery & Shipping',
  returns_refunds: 'Returns & Refunds',
  order_status_cancel: 'Order Status & Cancellation',
  product_stock_info: 'Product Availability & Usage',
  account_auth: 'Account & Login Help',
  cart_checkout: 'Cart & Checkout Help',
  whatsapp_ordering: 'WhatsApp Ordering Guide',
  payment_billing: 'Payment & Billing',
  general_store: 'Shopcart Help',
  human_escalation: 'Human Support Assistance',
};

const VALID_TOPICS = new Set<string>(Object.keys(TOPIC_LABELS));

/**
 * Detects whether customer message is written in Malayalam script, Manglish
 * (Malayalam written in Latin script), or English.
 */
export function detectSupportLanguage(text: string): SupportLanguage {
  if (hasMalayalamScript(text)) return 'ml';
  const lower = text.toLowerCase();
  const manglishMarkers =
    /\b(entha|enthanu|engane|eppol|eppo|evide|ethra|undo|undu|illa|patti|pattumo|pattunilla|cheyyam|cheyyan|cheyyuka|cheyyumo|kittum|kittumo|venam|vendath|enikku|ente|ninte|ningalude|aano|aakum|aanu|divasam|tharum|tharumo|sahayam|vilikkan|kurichu|parayamo|nokkamo|nalla|randum|ithu|athu|evideya|varum|varumo|kodukkan|kooduthal)\b/i;
  if (manglishMarkers.test(lower)) return 'manglish';
  return 'en';
}

/**
 * Sanitizes client-submitted support issue memory on the server.
 */
export function sanitizeSupportIssueMemory(raw: any): SupportIssueMemory | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawTopic = String(raw.activeTopic || '').trim();
  if (!VALID_TOPICS.has(rawTopic)) return null;
  const activeTopic = rawTopic as SupportIssueTopic;
  const rawLang = String(raw.language || '').trim();
  const language: SupportLanguage =
    rawLang === 'ml' || rawLang === 'manglish' ? rawLang : 'en';
  const relatedProductId =
    typeof raw.relatedProductId === 'string' && raw.relatedProductId.trim()
      ? raw.relatedProductId.trim().slice(0, 120)
      : null;
  const relatedProductName =
    typeof raw.relatedProductName === 'string' && raw.relatedProductName.trim()
      ? raw.relatedProductName.trim().slice(0, 180)
      : null;
  const issueSummary = String(raw.issueSummary || '')
    .trim()
    .slice(0, 320);
  const lastUserQuery = String(raw.lastUserQuery || '')
    .trim()
    .slice(0, 320);

  return {
    activeTopic,
    topicLabel: TOPIC_LABELS[activeTopic],
    issueSummary: issueSummary || TOPIC_LABELS[activeTopic],
    relatedProductId,
    relatedProductName,
    lastUserQuery,
    needsHumanEscalation: Boolean(raw.needsHumanEscalation),
    language,
  };
}

/**
 * Redacts accidental sensitive data (OTP codes, card numbers, CVV, passwords)
 * before building any prefilled WhatsApp support message or memory summary.
 */
export function redactSensitiveText(input: string): string {
  return String(input || '')
    // 12–19 digit payment card-like sequences
    .replace(/\b(?:\d[ -]?){12,19}\b/g, '[redacted-number]')
    // Explicit password / OTP / CVV / PIN assignments (with optional "is" / ":" / "=" / "-")
    .replace(
      /\b(password|passcode|otp|cvv|cvc|upi\s*pin|atm\s*pin|pin\s*number)\s*(?:(?:is|are)\s+|[:=\-]\s*)?\S+/gi,
      '$1: [redacted]'
    )
    .trim();
}

/**
 * Checks if the message appears to share sensitive auth/payment secrets
 * or asks for another customer's personal information.
 */
export function detectPrivacyOrSecurityRisk(message: string): {
  containsSensitiveCredentials: boolean;
  asksOtherCustomerData: boolean;
} {
  const lower = message.toLowerCase();
  const containsSensitiveCredentials =
    /\b(?:\d[ -]?){13,19}\b/.test(message) ||
    /\b(my\s+password\s+is|here\s+is\s+my\s+(?:password|otp|cvv|card|pin)|otp\s*[:=]\s*\d{4,8}|cvv\s*[:=]\s*\d{3,4}|card\s*number\s*[:=]?\s*\d{4})\b/i.test(
      lower
    );

  const asksOtherCustomerData =
    /\b(other\s+customer|another\s+(?:customer|user|buyer)|someone\s+else'?s\s+(?:order|account|address|phone|email|details)|all\s+customer\s+(?:emails|phones|orders|data)|list\s+all\s+users)\b/i.test(
      lower
    ) ||
    /മറ്റൊരു\s*(?:കസ്റ്റമർ|ഉപഭോക്താവിന്റെ)|മറ്റുള്ളവരുടെ\s*(?:ഓർഡർ|വിവരങ്ങൾ|അക്കൗണ്ട്)/i.test(
      message
    );

  return { containsSensitiveCredentials, asksOtherCustomerData };
}

/**
 * Analyzes customer message + prior support memory to detect all 8 customer support
 * areas, follow-up continuity, human escalation needs, and privacy risks in
 * English, Malayalam, and Manglish.
 */
export function detectCustomerSupportIntent(params: {
  message: string;
  requestedMode: 'auto' | 'shopping' | 'support';
  previousSupportIssue?: SupportIssueMemory | null;
  hasResolvedProductTarget: boolean;
  isComparisonRequest: boolean;
  isRecommendationRequest: boolean;
  isTimeOrDateQuery: boolean;
}): SupportIntentAnalysis {
  const {
    message,
    requestedMode,
    previousSupportIssue,
    hasResolvedProductTarget,
    isComparisonRequest,
    isRecommendationRequest,
    isTimeOrDateQuery,
  } = params;
  const lower = message.toLowerCase().trim();
  const language = detectSupportLanguage(message);
  const { containsSensitiveCredentials, asksOtherCustomerData } =
    detectPrivacyOrSecurityRisk(message);

  // 1. Human escalation / speak to support agent
  const explicitHumanPattern =
    /\b(talk\s+to\s+(?:a\s+)?(?:human|agent|person|someone|support|team)|connect\s+(?:me\s+)?(?:to|with)\s+(?:support|agent|human|whatsapp)|customer\s*(?:care|service|support)|help\s*desk|support\s*(?:number|whatsapp|phone|email|contact)|contact\s*(?:shopcart|support|team)|complaint|escalate|speak\s+to\s+someone)\b/i.test(
      lower
    ) ||
    /കസ്റ്റമർ\s*(?:കെയർ|സപ്പോർട്ട്|സർവീസ്)|സപ്പോർട്ട്\s*(?:നമ്പർ|ടീം|ബന്ധപ്പെട)|ആളുമായി\s*സംസാരിക്ക|പരാതി|സഹായം\s*വേണം/i.test(
      message
    ) ||
    /\b(support\s*number|customer\s*care|agent.*samsarikkan|sahayam\s*venam|whatsapp\s*support)\b/i.test(
      lower
    );

  // 2. Order status / tracking / cancellation (NO backend order records exist!)
  const orderStatusPattern =
    /\b(track\s*(?:my\s*)?order|order\s*(?:status|tracking|id|number|delay|delayed|not\s*received|missing|where)|where\s+is\s+my\s+order|cancel\s*(?:my\s*)?order|order\s*cancel(?:lation)?|wrong\s*(?:item|product)\s*(?:received|delivered)|damaged\s*(?:item|product|parcel|package)|broken\s*(?:item|product))\b/i.test(
      lower
    ) ||
    /ഓർഡർ\s*(?:സ്റ്റാറ്റസ്|ട്രാക്ക്|എവിടെ|കാൻസൽ|റദ്ദാക്ക|വൈകി|കിട്ടിയില്ല)|എന്റെ\s*ഓർഡർ|പൊട്ടിയ|കേടായ\s*ഉൽപ്പന്നം/i.test(
      message
    ) ||
    /\b(ente\s*order|order\s*(?:evide|status|cancel|track|kittiyilla|vaiki)|order\s*cancel\s*cheyy)\b/i.test(
      lower
    );

  // 3. Returns, refunds, exchanges, warranty
  const returnsRefundsPattern =
    /\b(return\s*(?:policy|item|product|order|window|process)?|refund\s*(?:policy|money|status|process|time)?|replace(?:ment)?|exchange\s*(?:policy|item|product)?|money\s*back|warranty\s*(?:policy|claim)?)\b/i.test(
      lower
    ) ||
    /റിട്ടേൺ|റീഫണ്ട്|തിരിച്ചു\s*(?:നൽക|കൊടുക്ക|അയക്ക)|പണം\s*തിരികെ|എക്സ്ചേഞ്ച്|മാറ്റി\s*നൽക|വാറന്റി/i.test(
      message
    ) ||
    /\b(return\s*(?:cheyy|pattumo|undo|policy)|refund\s*(?:kittumo|eppol|undo|policy)|thirichu\s*(?:kodukkan|ayakkan)|maatti\s*tharumo)\b/i.test(
      lower
    );

  // 4. Delivery & shipping questions
  const deliveryShippingPattern =
    /\b(deliver(?:y|ed|ing)?\s*(?:time|days|charge|charges|fee|cost|policy|available|to|in|kerala|india|pin\s*code|speed)?|ship(?:ping)?\s*(?:time|charge|charges|fee|cost|policy|free|rate|days)?|free\s*(?:shipping|delivery)|how\s*(?:long|many\s*days)\s*(?:for|to)\s*(?:deliver|delivery|ship|shipping|arrive)|cod\b|cash\s*on\s*delivery|pin\s*code\s*(?:check|deliver|delivery))\b/i.test(
      lower
    ) ||
    /ഡെലിവറി|ഷിപ്പിംഗ്|എത്ര\s*ദിവസം|ചാർജ്\s*(?:ഉണ്ടോ|എത്ര)|ഫ്രീ\s*ഡെലിവറി|കേരളത്തിൽ\s*എത്തുമോ|ക്യാഷ്\s*ഓൺ\s*ഡെലിവറി|പിൻ\s*കോഡ്/i.test(
      message
    ) ||
    /\b(delivery\s*(?:ethra|eppol|charge|fee|free|undo|varum|kerala)|shipping\s*(?:charge|fee|free|ethra)|ethra\s*divasam\s*(?:aakum|edukkum)|free\s*delivery\s*undo)\b/i.test(
      lower
    );

  // 5. WhatsApp ordering guidance
  const whatsappOrderingPattern =
    /\b(whatsapp\s*(?:order|ordering|buy|checkout|purchase)|how\s+(?:to|do\s+i|can\s+i)\s+(?:order|buy|place\s+an?\s+order|purchase)(?:\s+on\s+shopcart|\s+here|\s+via\s+whatsapp)?|order\s+(?:process|steps|guide|via\s+whatsapp|on\s+whatsapp))\b/i.test(
      lower
    ) ||
    /വാട്സാപ്പ്\s*(?:വഴി|ഓർഡർ)|എങ്ങനെ\s*(?:ഓർഡർ|വാങ്ങ)|ഓർഡർ\s*(?:ചെയ്യാൻ|ചെയ്യേണ്ടത്|എങ്ങനെയാണ്)/i.test(
      message
    ) ||
    /\b(whatsapp\s*(?:vazhi|vazi|order|il)\s*(?:order|engane|cheyyam)|engane\s*(?:order|vaangam|buy)\s*(?:cheyyam|cheyyuka)?|order\s*engane\s*cheyy)\b/i.test(
      lower
    );

  // 6. Cart & checkout assistance
  const cartCheckoutPattern =
    /\b(cart\s*(?:issue|problem|help|empty|checkout|total|coupon|discount)?|checkout\s*(?:issue|problem|help|error|not\s*working|steps)?|how\s+to\s+(?:checkout|use\s+cart|add\s+to\s+cart|apply\s+coupon)|coupon\s*(?:code|not\s*working|apply)|gst\s*(?:in\s*cart|calculation|bill)|proceed\s+to\s+checkout)\b/i.test(
      lower
    ) ||
    /കാർട്ട്|ചെക്ക്\s*ഔട്ട്|ചെക്കൗട്ട്|കൂപ്പൺ|ബിൽ|കാർട്ടിൽ/i.test(message) ||
    /\b(cart(?:-?il)?\s*(?:add|checkout|problem|issue|pattunilla)|checkout\s*(?:cheyyan|pattunilla|engane))\b/i.test(
      lower
    );

  // 7. Account registration & login assistance
  const accountAuthPattern =
    /\b(account\s*(?:create|register|sign\s*up|login|help|issue|problem|delete)?|sign\s*in|sign\s*up|log\s*in|login\s*(?:issue|problem|error|help|not\s*working|failed)?|register|registration|create\s*(?:an?\s*)?account|forgot\s*password|reset\s*password|can'?t\s*(?:log\s*in|sign\s*in|register)|saved\s*address|wishlist)\b/i.test(
      lower
    ) ||
    /അക്കൗണ്ട്|ലോഗിൻ|സൈൻ\s*(?:ഇൻ|അപ്പ്)|രജിസ്റ്റർ|പാസ്‌വേഡ്|പാസ്വേഡ്|വിഷ്‌ലിസ്റ്റ്|അഡ്രസ്സ്/i.test(
      message
    ) ||
    /\b(login\s*(?:cheyyan|pattunilla|issue|problem)|account\s*(?:create|thudangan|undakkan|open)|register\s*(?:cheyyan|engane)|password\s*(?:marannu|reset))\b/i.test(
      lower
    );

  // 8. Payment & billing questions
  const paymentBillingPattern =
    /\b(payment\s*(?:method|methods|options?|issue|failed|gateway|upi|gpay|phonepe|card|online)?|how\s+(?:to|do\s+i|can\s+i)\s+pay|upi|gpay|google\s*pay|phonepe|credit\s*card|debit\s*card|invoice|receipt)\b/i.test(
      lower
    ) ||
    /പേയ്‌മെന്റ്|പെയ്മെന്റ്|പണം\s*അടയ്ക്ക|യുപിഐ|ഗൂഗിൾ\s*പേ|ബിൽ\s*കിട്ടുമോ/i.test(message) ||
    /\b(payment\s*(?:engane|method|online|upi|gpay|cheyyam)|panam\s*adaykkan|pay\s*cheyyan)\b/i.test(
      lower
    );

  // 9. Product availability, stock & usage enquiries
  const productUsageOrStockPattern =
    /\b(how\s+(?:to|do\s+i|can\s+i)\s+use|usage|how\s+does\s+(?:it|this|that)\s+work|is\s+(?:it|this|that|.+)\s+(?:in\s*stock|available|still\s*available)|stock\s*(?:status|available|count|left|check)?|availability|out\s*of\s*stock|when\s+will\s+.+\s+be\s+back\s+in\s+stock|restock)\b/i.test(
      lower
    ) ||
    /എങ്ങനെ\s*ഉപയോഗിക്ക|ഉപയോഗം|സ്റ്റോക്ക്\s*(?:ഉണ്ടോ|എത്ര|ലഭ്യമാണോ)|ലഭ്യമാണോ|സ്റ്റോക്കിലുണ്ടോ/i.test(
      message
    ) ||
    /\b(engane\s*(?:use|upayogikkam)|stock\s*(?:undo|ethra|available)|available\s*aano|use\s*cheyyunna\s*vidham)\b/i.test(
      lower
    );

  // 10. General Shopcart store questions
  const generalStorePattern =
    /\b(what\s+is\s+shopcart|about\s+shopcart|where\s+is\s+shopcart\s+located|shopcart\s+(?:location|address|hours|timing|timings|office|hub|store|safe|trusted|legit|website|app)|is\s+shopcart\s+(?:safe|trusted|legit|real))\b/i.test(
      lower
    ) ||
    /ഷോപ്പ്കാർട്ട്\s*(?:എന്താണ്|എവിടെയാണ്|വിശ്വസിക്കാമോ|സമയം|ലൊക്കേഷൻ)/i.test(message) ||
    /\b(shopcart\s*(?:enthanu|evideya|evideyanu|safe\s*aano|timing|location))\b/i.test(lower);

  // Check if this is a short follow-up continuing an active support conversation
  const isShortFollowUp =
    Boolean(previousSupportIssue) &&
    !isComparisonRequest &&
    !isRecommendationRequest &&
    !isTimeOrDateQuery &&
    message.length <= 160 &&
    (/\b(what\s+about|and\s+(?:what|how)|how\s+(?:long|much|about|do\s+i)|does\s+(?:it|that)|is\s+(?:it|that|there)|can\s+i|will\s+(?:it|they|you)|what\s+if|still\s+not\s+working|didn'?t\s+work|help\s+me|any\s+charge|any\s+fee|for\s+kerala|in\s+kerala|for\s+digital|and\s+refund|and\s+return|okay\s+how|ok\s+how|then\s+how)\b/i.test(
      lower
    ) ||
      /അതിനു|ഇതിനു|കേരളത്തിൽ|എത്ര\s*സമയം|ചാർജ്|അപ്പോൾ|പിന്നെ|എങ്ങനെ|ശരിയായില്ല|കഴിയുന്നില്ല/i.test(
        message
      ) ||
      /\b(athinu|ithinu|pinne|appol|keralathil|shariyayilla|pattunilla|charge\s*undo)\b/i.test(
        lower
      ));

  let topic: SupportIssueTopic = 'general_store';
  let matchedExplicit = false;
  let needsHumanEscalation = false;
  let escalationReason = '';

  if (asksOtherCustomerData) {
    topic = 'account_auth';
    matchedExplicit = true;
    needsHumanEscalation = false;
  } else if (explicitHumanPattern) {
    topic = 'human_escalation';
    matchedExplicit = true;
    needsHumanEscalation = true;
    escalationReason = 'Direct human assistance requested on WhatsApp.';
  } else if (orderStatusPattern) {
    topic = 'order_status_cancel';
    matchedExplicit = true;
    needsHumanEscalation = true;
    escalationReason =
      'Order records and cancellation/delivery updates are handled directly by the Shopcart WhatsApp team.';
  } else if (returnsRefundsPattern) {
    topic = 'returns_refunds';
    matchedExplicit = true;
    needsHumanEscalation = true;
    escalationReason =
      'Specific return, replacement, and refund eligibility must be confirmed by the Shopcart support team.';
  } else if (deliveryShippingPattern) {
    topic = 'delivery_shipping';
    matchedExplicit = true;
    needsHumanEscalation = true;
    escalationReason =
      'Exact delivery dates and PIN-code shipping availability are confirmed directly by Shopcart Support on WhatsApp.';
  } else if (whatsappOrderingPattern) {
    topic = 'whatsapp_ordering';
    matchedExplicit = true;
    needsHumanEscalation = false;
    escalationReason = 'Direct WhatsApp ordering desk is available whenever you are ready to order.';
  } else if (cartCheckoutPattern) {
    topic = 'cart_checkout';
    matchedExplicit = true;
    needsHumanEscalation = /\b(error|not\s*working|issue|problem|failed|stuck|pattunilla)\b/i.test(
      lower
    );
    escalationReason = needsHumanEscalation
      ? 'If checkout still has an issue, Shopcart Support can help complete your order on WhatsApp.'
      : '';
  } else if (accountAuthPattern) {
    topic = 'account_auth';
    matchedExplicit = true;
    needsHumanEscalation =
      /\b(error|not\s*working|issue|problem|failed|can'?t|cannot|unable|locked|blocked|pattunilla)\b/i.test(
        lower
      );
    escalationReason = needsHumanEscalation
      ? 'If login or registration still fails, Shopcart Support can assist on WhatsApp.'
      : '';
  } else if (paymentBillingPattern) {
    topic = 'payment_billing';
    matchedExplicit = true;
    needsHumanEscalation = true;
    escalationReason =
      'Payment options, UPI/payment links, and billing confirmation are handled directly by Shopcart on WhatsApp.';
  } else if (
    productUsageOrStockPattern &&
    (hasResolvedProductTarget || requestedMode === 'support' || /\b(how\s+to\s+use|usage|how\s+does\s+it\s+work|ഉപയോഗിക്ക|upayogikkam|restock)\b/i.test(lower))
  ) {
    topic = 'product_stock_info';
    matchedExplicit = true;
    needsHumanEscalation = false;
  } else if (generalStorePattern) {
    topic = 'general_store';
    matchedExplicit = true;
    needsHumanEscalation = false;
  } else if (isShortFollowUp && previousSupportIssue) {
    topic = previousSupportIssue.activeTopic;
    needsHumanEscalation =
      previousSupportIssue.needsHumanEscalation ||
      ['delivery_shipping', 'returns_refunds', 'order_status_cancel', 'payment_billing', 'human_escalation'].includes(
        previousSupportIssue.activeTopic
      );
    escalationReason = needsHumanEscalation
      ? 'Shopcart human support can verify the exact details for your follow-up on WhatsApp.'
      : '';
  }

  // Note: Never steal explicit comparison or recommendation requests unless mode === 'support'
  const isSupportQuery =
    requestedMode === 'support' ||
    (!isComparisonRequest &&
      !isRecommendationRequest &&
      (matchedExplicit || isShortFollowUp || containsSensitiveCredentials));

  return {
    isSupportQuery,
    isSupportFollowUp: !matchedExplicit && isShortFollowUp,
    topic,
    topicLabel: TOPIC_LABELS[topic],
    language,
    needsHumanEscalation,
    escalationReason,
    asksAboutProductStockOrUsage:
      topic === 'product_stock_info' || productUsageOrStockPattern,
    asksAboutOrderRecords: orderStatusPattern,
    containsSensitiveCredentials,
    asksOtherCustomerData,
  };
}

/**
 * Builds a verified WhatsApp support escalation URL (https://wa.me/918547515968)
 * with a clean, redacted prefilled enquiry containing the customer's topic & question.
 */
export function buildWhatsAppSupportEscalation(params: {
  topic: SupportIssueTopic;
  topicLabel: string;
  userMessage: string;
  previousIssueSummary?: string | null;
  relatedProduct?: { name: string; price?: number } | null;
  recommended: boolean;
  reason?: string;
  language: SupportLanguage;
}): SupportEscalationPayload {
  const { containsSensitiveCredentials } = detectPrivacyOrSecurityRisk(params.userMessage);
  const safeQuery = containsSensitiveCredentials
    ? 'I need assistance with my Shopcart account or payment enquiry (sensitive details omitted for privacy).'
    : redactSensitiveText(params.userMessage).slice(0, 260);
  const safePrev = params.previousIssueSummary
    ? redactSensitiveText(params.previousIssueSummary).slice(0, 180)
    : '';

  const lines: string[] = [
    'Hello Shopcart Support,',
    '',
    `Topic: ${params.topicLabel}`,
  ];

  if (params.relatedProduct?.name) {
    const priceSuffix =
      typeof params.relatedProduct.price === 'number' && params.relatedProduct.price > 0
        ? ` (₹${params.relatedProduct.price.toLocaleString('en-IN')})`
        : '';
    lines.push(`Product: ${params.relatedProduct.name}${priceSuffix}`);
  }

  if (safePrev && safePrev.toLowerCase() !== safeQuery.toLowerCase() && safePrev.length > 4) {
    lines.push(`Context: ${safePrev}`);
  }

  lines.push(`Enquiry: ${safeQuery || 'I need assistance from Shopcart Support.'}`);
  lines.push('', 'Please assist me with this enquiry.');

  const prefilledMessage = lines.join('\n');
  const whatsappUrl = `${SHOPCART_SUPPORT_WHATSAPP_BASE_URL}?text=${encodeURIComponent(
    prefilledMessage
  )}`;

  const label =
    params.language === 'ml'
      ? 'Shopcart സപ്പോർട്ടുമായി ബന്ധപ്പെടുക (WhatsApp)'
      : 'Contact Shopcart Support';

  return {
    recommended: params.recommended,
    label,
    phoneDisplay: SHOPCART_SUPPORT_WHATSAPP_DISPLAY,
    whatsappUrl,
    prefilledMessage,
    reason:
      params.reason ||
      (params.language === 'ml'
        ? 'കൃത്യമായ സ്ഥിരീകരണത്തിന് Shopcart സപ്പോർട്ട് ടീമിന് WhatsApp സന്ദേശം അയയ്ക്കാം.'
        : 'Message the Shopcart support team directly on WhatsApp for human confirmation.'),
  };
}

/**
 * Returns helpful in-app navigation buttons relevant to the support topic.
 */
export function getSupportActionsForTopic(
  topic: SupportIssueTopic,
  relatedProduct?: { id: string; type: 'physical' | 'digital' } | null
): SupportActionButton[] {
  const actions: SupportActionButton[] = [];

  if (relatedProduct) {
    actions.push({
      label: relatedProduct.type === 'digital' ? 'View Digital Product' : 'View Product',
      page: relatedProduct.type === 'digital' ? 'digital' : 'shop',
    });
  }

  switch (topic) {
    case 'account_auth':
      actions.push(
        { label: 'Sign In', page: 'login' },
        { label: 'Create Account', page: 'register' },
        { label: 'Your Account', page: 'account' }
      );
      break;
    case 'cart_checkout':
      actions.push(
        { label: 'Open Cart', page: 'cart' },
        { label: 'Go to Checkout', page: 'checkout' }
      );
      break;
    case 'whatsapp_ordering':
      actions.push(
        { label: 'Browse Shop', page: 'shop' },
        { label: 'Open Cart', page: 'cart' },
        { label: 'Digital Products', page: 'digital' }
      );
      break;
    case 'delivery_shipping':
    case 'returns_refunds':
    case 'order_status_cancel':
    case 'payment_billing':
    case 'human_escalation':
      actions.push({ label: 'Contact Page', page: 'contact' });
      break;
    case 'product_stock_info':
      actions.push(
        { label: 'Browse Shop', page: 'shop' },
        { label: 'Categories', page: 'categories' }
      );
      break;
    case 'general_store':
    default:
      actions.push(
        { label: 'Browse Shop', page: 'shop' },
        { label: 'Digital Products', page: 'digital' },
        { label: 'Contact Page', page: 'contact' }
      );
      break;
  }

  // Deduplicate by page
  const seen = new Set<string>();
  return actions.filter((a) => {
    if (seen.has(a.page)) return false;
    seen.add(a.page);
    return true;
  }).slice(0, 3);
}

/**
 * Returns contextual follow-up question chips in the customer's language.
 */
export function getSuggestedSupportFollowUps(
  topic: SupportIssueTopic,
  language: SupportLanguage
): string[] {
  if (language === 'ml') {
    switch (topic) {
      case 'delivery_shipping':
        return [
          'WhatsApp വഴി എങ്ങനെ ഓർഡർ ചെയ്യാം?',
          'റിട്ടേൺ, റീഫണ്ട് പോളിസി എന്താണ്?',
          'കസ്റ്റമർ സപ്പോർട്ടുമായി ബന്ധപ്പെടണം',
        ];
      case 'returns_refunds':
        return [
          'ഡെലിവറി എങ്ങനെയാണ്?',
          'എന്റെ ഓർഡർ കാൻസൽ ചെയ്യാൻ കഴിയുമോ?',
          'കസ്റ്റമർ സപ്പോർട്ടുമായി ബന്ധപ്പെടണം',
        ];
      case 'account_auth':
        return [
          'കാർട്ടിൽ നിന്ന് എങ്ങനെ ചെക്ക്ഔട്ട് ചെയ്യാം?',
          'WhatsApp വഴി എങ്ങനെ ഓർഡർ ചെയ്യാം?',
          'കസ്റ്റമർ സപ്പോർട്ടുമായി ബന്ധപ്പെടണം',
        ];
      case 'cart_checkout':
      case 'whatsapp_ordering':
        return [
          'ഡെലിവറി ചാർജ് എത്രയാണ്?',
          'പേയ്‌മെന്റ് എങ്ങനെയാണ് ചെയ്യേണ്ടത്?',
          'ലഭ്യമായ പ്രോഡക്റ്റുകൾ കാണിക്കൂ',
        ];
      default:
        return [
          'WhatsApp വഴി എങ്ങനെ ഓർഡർ ചെയ്യാം?',
          'ഡെലിവറി വിവരങ്ങൾ അറിയണം',
          'റിട്ടേൺ പോളിസി എന്താണ്?',
        ];
    }
  }

  if (language === 'manglish') {
    switch (topic) {
      case 'delivery_shipping':
        return [
          'WhatsApp vazhi engane order cheyyam?',
          'Return and refund policy enthanu?',
          'Support team-ine contact cheyyanam',
        ];
      case 'returns_refunds':
        return [
          'Delivery details parayamo?',
          'Payment engane cheyyam?',
          'Support team-ine contact cheyyanam',
        ];
      case 'account_auth':
        return [
          'Cart checkout engane cheyyam?',
          'WhatsApp order engane cheyyam?',
          'Support team-ine contact cheyyanam',
        ];
      default:
        return [
          'WhatsApp vazhi engane order cheyyam?',
          'Delivery charge ethra aakum?',
          'Return policy enthanu?',
        ];
    }
  }

  switch (topic) {
    case 'delivery_shipping':
      return [
        'How do I order via WhatsApp?',
        'What is the return and refund policy?',
        'How do I pay for my order?',
      ];
    case 'returns_refunds':
      return [
        'How does shipping and delivery work?',
        'How do I order via WhatsApp?',
        'Contact Shopcart support',
      ];
    case 'order_status_cancel':
      return [
        'What is the return and refund policy?',
        'How does WhatsApp ordering work?',
        'What are Shopcart support hours?',
      ];
    case 'account_auth':
      return [
        'How do I checkout from my cart?',
        'How do I order via WhatsApp?',
        'Contact Shopcart support',
      ];
    case 'cart_checkout':
    case 'whatsapp_ordering':
      return [
        'How does shipping work?',
        'What payment options are available?',
        'Show available products',
      ];
    default:
      return [
        'How do I order via WhatsApp?',
        'How does shipping and delivery work?',
        'What is the return and refund policy?',
      ];
  }
}

/**
 * Builds the strictly verified Shopcart Knowledge Base block injected into the
 * Gemini/Groq system prompt. Contains ONLY facts directly verified from the
 * live Shopcart codebase and Supabase database.
 */
export function buildVerifiedSupportKnowledgeBlock(params: {
  physicalCategories: string[];
  digitalCategories: string[];
  productGroundingText?: string;
  previousSupportIssue?: SupportIssueMemory | null;
  analysis: SupportIntentAnalysis;
}): string {
  const {
    physicalCategories,
    digitalCategories,
    productGroundingText,
    previousSupportIssue,
    analysis,
  } = params;

  const lines: string[] = [
    'VERIFIED SHOPCART CONFIGURATION & SUPPORT FACTS (ONLY USE THESE FACTS):',
    `- Store Name: Shopcart (India online storefront, INR pricing).`,
    `- Storefront Sections: "Shop" (Physical Products) and "Digital Products" (digital downloads/assets).`,
    `- Active Physical Categories in live Supabase DB: ${physicalCategories.join(', ') || 'Currently being updated'}.`,
    `- Active Digital Categories in live Supabase DB: ${digitalCategories.join(', ') || 'Currently being updated'}.`,
    `- Official WhatsApp Ordering & Customer Support Desk: ${SHOPCART_SUPPORT_WHATSAPP_DISPLAY} (${SHOPCART_SUPPORT_WHATSAPP_BASE_URL}).`,
    `- Official Support Hours (from Contact page): ${SHOPCART_SUPPORT_HOURS}.`,
    `- Official Support Email (from Contact page): ${SHOPCART_SUPPORT_EMAIL}.`,
    `- Fulfillment / Distribution Hub (from Contact page): ${SHOPCART_HUB_LOCATION}.`,
    `- Direct WhatsApp Ordering Process (VERIFIED): Customers can tap "Add to Cart" -> open Cart -> enter delivery details on Checkout -> tap "Order via WhatsApp" (or tap WhatsApp Order on a product/AI card). This opens WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) with a prefilled order summary so the Shopcart team can confirm availability, payment, and delivery.`,
    `- Cart & Checkout Summary (VERIFIED from CartContext): The Cart displays item subtotal, optional promo discounts, product GST (if configured), and an in-cart shipping estimate (FREE in cart for physical subtotals ₹499+, ₹49 below ₹499). Final delivery availability, exact courier charges for a PIN code, and delivery dates are NOT automated and MUST be confirmed by the Shopcart team on WhatsApp.`,
    `- Digital Products Delivery (VERIFIED): Digital products have no physical shipping; open any digital product to view its format/details and use its configured Purchase link or WhatsApp ordering.`,
    `- Order Management & Order Records (VERIFIED): Shopcart currently operates in Direct WhatsApp Ordering mode (no automated online payment gateway and no connected order-tracking database). Shopcart AI has ZERO access to order records, order status, shipments, or payment status.`,
    `- Delivery Dates, Return Window & Refund Policy (UNVERIFIED — DO NOT INVENT): Specific delivery timelines (e.g., number of days), Cash on Delivery availability, return periods (e.g., 7-day/30-day), refund processing durations, or store-wide warranty rules are NOT stored as verified policies in the system. Whenever asked, clearly state that exact delivery dates / return periods / refund rules cannot currently be verified automatically here and direct the customer to the "Contact Shopcart Support" WhatsApp button (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}).`,
    `- Account Registration & Login (VERIFIED): Customers can create an account on the Register page or sign in on the Login page using Email + Password or Google Sign-In, reset forgotten passwords via Forgot/Reset Password, and manage saved addresses and Wishlist inside Your Account.`,
  ];

  if (productGroundingText) {
    lines.push('', `VERIFIED LIVE SUPABASE PRODUCT RECORD:\n${productGroundingText}`);
  }

  if (previousSupportIssue) {
    lines.push(
      '',
      'ACTIVE SUPPORT CONVERSATION MEMORY (DO NOT RE-ASK ALREADY PROVIDED INFO):',
      `- Current Support Topic: ${previousSupportIssue.topicLabel}`,
      `- Previous Issue Summary: ${previousSupportIssue.issueSummary}`,
      previousSupportIssue.relatedProductName
        ? `- Related Product: ${previousSupportIssue.relatedProductName}`
        : ''
    );
  }

  if (analysis.containsSensitiveCredentials) {
    lines.push(
      '',
      'SECURITY ALERT: The customer appears to have shared sensitive credentials or payment details (password/OTP/card/PIN). Immediately remind them NOT to share passwords, OTPs, PINs, or payment card details in chat.'
    );
  }

  if (analysis.asksOtherCustomerData) {
    lines.push(
      '',
      'PRIVACY ALERT: The customer asked for another customer’s personal information or orders. Firmly and politely refuse — explain that Shopcart AI protects customer privacy and never accesses or shares any other customer’s personal data.'
    );
  }

  return lines.filter(Boolean).join('\n');
}

/**
 * Formats a verified live product snapshot for Support prompts (strictly from Supabase fields).
 */
export function formatVerifiedProductForSupport(
  product: Product | DigitalProduct,
  kind: 'physical' | 'digital'
): string {
  if (kind === 'digital') {
    const d = product as DigitalProduct;
    return [
      `Digital Product Name: ${d.title}`,
      `Category: ${d.categoryName}`,
      `Price: ₹${d.price.toLocaleString('en-IN')}`,
      `File Format: ${d.fileFormat || 'Not specified'}`,
      d.shortDescription ? `Summary: ${d.shortDescription}` : null,
      d.fullDescription ? `Details: ${d.fullDescription.slice(0, 600)}` : null,
      d.deliveryNote ? `Delivery Note: ${d.deliveryNote}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  }

  const p = product as Product;
  const specEntries = Object.entries(p.specs || {})
    .filter(([, v]) => String(v || '').trim())
    .map(([k, v]) => `${k}: ${v}`);

  return [
    `Product Name: ${p.name}`,
    `Brand / Store: ${p.brand || 'Shopcart'}`,
    `Category: ${p.category}`,
    `Selling Price: ₹${p.price.toLocaleString('en-IN')}${
      p.originalPrice > p.price ? ` (MRP ₹${p.originalPrice.toLocaleString('en-IN')})` : ''
    }`,
    `Availability: ${
      p.inStock
        ? p.stockCount > 0
          ? `In Stock (${p.stockCount} available)`
          : 'In Stock'
        : 'Out of Stock'
    }`,
    p.shortDescription ? `Short Description / Usage Info: ${p.shortDescription}` : null,
    p.fullDescription ? `Full Description: ${p.fullDescription.slice(0, 700)}` : null,
    p.features && p.features.length > 0 ? `Listed Features: ${p.features.join('; ')}` : null,
    specEntries.length > 0 ? `Verified Specifications: ${specEntries.join(' | ')}` : null,
    p.colors && p.colors.length > 0
      ? `Available Colors: ${p.colors.map((c) => c.name).join(', ')}`
      : null,
    p.sizes && p.sizes.length > 0 ? `Available Sizes: ${p.sizes.join(', ')}` : null,
    p.reviewsCount > 0 && p.rating > 0
      ? `Verified Customer Rating: ${p.rating.toFixed(1)}/5 (${p.reviewsCount} reviews)`
      : 'Verified Customer Rating: Not available (no verified reviews yet)',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Builds an honest, strictly verified multilingual fallback reply when AI providers
 * are temporarily unavailable (zero hallucinated policies, delivery dates, or order status).
 */
export function buildRuleBasedCustomerSupportReply(params: {
  analysis: SupportIntentAnalysis;
  physicalProduct?: Product | null;
  digitalProduct?: DigitalProduct | null;
}): string {
  const { analysis, physicalProduct, digitalProduct } = params;
  const lang = analysis.language;

  if (analysis.asksOtherCustomerData) {
    if (lang === 'ml') {
      return 'സ്വകാര്യതയും സുരക്ഷയും ഉറപ്പാക്കുന്നതിനായി, മറ്റൊരു ഉപഭോക്താവിന്റെ സ്വകാര്യ വിവരങ്ങളോ അക്കൗണ്ട്/ഓർഡർ വിശദാംശങ്ങളോ പങ്കിടാനോ പരിശോധിക്കാനോ Shopcart AI-ന് കഴിയില്ല.';
    }
    if (lang === 'manglish') {
      return 'Privacy-yum security-yum kaaranam, mattoru customer-inte personal details, account, allenkil order vivarangal check cheyyano share cheyyano Shopcart AI-nu kazhiyilla.';
    }
    return 'For customer privacy and security, Shopcart AI cannot access or share another customer’s personal information, account details, or order records.';
  }

  if (analysis.containsSensitiveCredentials) {
    if (lang === 'ml') {
      return 'ദയവായി പാസ്‌വേഡ്, OTP, PIN, അല്ലെങ്കിൽ കാർഡ് വിവരങ്ങൾ ഈ ചാറ്റിൽ പങ്കിടരുത്. സുരക്ഷിതമായ അക്കൗണ്ട് സഹായത്തിന് Login / Reset Password പേജ് ഉപയോഗിക്കുകയോ Shopcart WhatsApp സപ്പോർട്ടുമായി (+91 8547515968) ബന്ധപ്പെടുകയോ ചെയ്യുക.';
    }
    if (lang === 'manglish') {
      return 'Dayavayi password, OTP, PIN, allenkil card details ee chat-il share cheyyaruthu. Safe aayi account help-inu Login / Reset Password page upayogikkuka allenkil Shopcart WhatsApp support (+91 8547515968) contact cheyyuka.';
    }
    return 'Please do not share passwords, OTPs, PINs, or payment card details in chat. For account sign-in or password issues, please use the Login / Forgot Password page or contact Shopcart Support on WhatsApp (+91 8547515968) without sharing sensitive codes.';
  }

  // Product-specific stock/usage enquiry grounded strictly in Supabase
  if (analysis.topic === 'product_stock_info' && (physicalProduct || digitalProduct)) {
    if (physicalProduct) {
      const stockText = physicalProduct.inStock
        ? physicalProduct.stockCount > 0
          ? `In Stock (${physicalProduct.stockCount} available)`
          : 'In Stock'
        : 'Out of Stock';
      const usageSnippet = physicalProduct.shortDescription
        ? physicalProduct.shortDescription
        : 'Additional usage details cannot currently be verified from the catalogue.';
      if (lang === 'ml') {
        return `**${physicalProduct.name}** — നിലവിലെ വില: **₹${physicalProduct.price.toLocaleString('en-IN')}**, സ്റ്റോക്ക്: **${stockText}**.\n\n**ലഭ്യമായ വിവരങ്ങൾ:** ${usageSnippet}\n\nഇതിൽ ഇല്ലാത്ത അധിക ഉപയോഗ വിവരങ്ങളോ സംശയങ്ങളോ സ്ഥിരീകരിക്കാൻ താഴെയുള്ള **Contact Shopcart Support** വഴി WhatsApp-ൽ (+91 8547515968) ബന്ധപ്പെടാം.`;
      }
      return `**${physicalProduct.name}** is currently listed at **₹${physicalProduct.price.toLocaleString('en-IN')}** and is **${stockText}**.\n\n**Verified Product Info:** ${usageSnippet}\n\nIf you need usage or specification details not listed above, they cannot currently be verified automatically—please use **Contact Shopcart Support** on WhatsApp (+91 8547515968).`;
    }
    if (digitalProduct) {
      return `**${digitalProduct.title}** (${digitalProduct.categoryName}) is listed at **₹${digitalProduct.price.toLocaleString('en-IN')}** (${digitalProduct.fileFormat}). ${
        digitalProduct.shortDescription || 'Open the product page to inspect included details.'
      }`;
    }
  }

  switch (analysis.topic) {
    case 'delivery_shipping':
      if (lang === 'ml') {
        return `Shopcart-ൽ ഓർഡറുകൾ നേരിട്ട് WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) വഴിയാണ് സ്ഥിരീകരിക്കുന്നത്.\n\n- **കാർട്ട് എസ്റ്റിമേറ്റ്:** ₹499 അല്ലെങ്കിൽ അതിന് മുകളിലുള്ള ഫിസിക്കൽ ഓർഡറുകൾക്ക് കാർട്ടിൽ ഷിപ്പിംഗ് ₹0 (FREE) ആയും, ₹499-ൽ താഴെ ₹49 ആയും കാണിക്കുന്നു.\n- **കൃത്യമായ ഡെലിവറി തീയതിയും പിൻ കോഡ് ലഭ്യതയും:** നിലവിൽ ഇവിടെ സ്വയം സ്ഥിരീകരിക്കാൻ കഴിയില്ല; നിങ്ങളുടെ പിൻ കോഡും പ്രോഡക്റ്റും അടിസ്ഥാനമാക്കി Shopcart സപ്പോർട്ട് ടീം WhatsApp-ൽ നേരിട്ട് അറിയിക്കും.\n\nകൃത്യമായ വിവരത്തിന് താഴെയുള്ള **Contact Shopcart Support** ബട്ടൺ ഉപയോഗിക്കുക.`;
      }
      if (lang === 'manglish') {
        return `Shopcart-il orders direct WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) vazhi aanu confirm cheyyunnathu.\n\n- **Cart estimate:** Physical cart subtotal ₹499+ aanengil cart-il FREE shipping aayum, ₹499-il thazhe ₹49 aayum kaanikkum.\n- **Exact delivery dates & PIN code availability:** Ippol ivide automatically verify cheyyan kazhiyilla. Ningalude PIN code-um item-um anusarichu Shopcart support team WhatsApp-il confirm cheyyum.\n\nExact confirmation-inu thazhe ulla **Contact Shopcart Support** button click cheyyuka.`;
      }
      return `Shopcart confirms all orders directly on WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}).\n\n- **Cart Shipping Estimate:** The physical cart shows FREE shipping on subtotals of ₹499+ and ₹49 below ₹499 (digital products have no physical shipping).\n- **Exact Delivery Dates & PIN-Code Availability:** Exact delivery timelines and final courier charges cannot currently be verified automatically here. Please tap **Contact Shopcart Support** below to confirm directly with our team on WhatsApp.`;

    case 'returns_refunds':
      if (lang === 'ml') {
        return `കൃത്യമായ റിട്ടേൺ കാലാവധി, റീപ്ലേസ്‌മെന്റ് നിബന്ധനകൾ, അല്ലെങ്കിൽ റീഫണ്ട് സമയം എന്നിവ നിലവിൽ ഇവിടെ സ്വയം സ്ഥിരീകരിക്കാൻ കഴിയില്ല.\n\nനിങ്ങളുടെ പ്രോഡക്റ്റിനായുള്ള കൃത്യമായ റിട്ടേൺ/റീഫണ്ട് സഹായത്തിനായി താഴെയുള്ള **Contact Shopcart Support** ബട്ടൺ വഴി WhatsApp-ൽ (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) Shopcart ടീമിനെ ബന്ധപ്പെടുക.`;
      }
      if (lang === 'manglish') {
        return `Exact return period, replacement rules, allenkil refund timeline ippol ivide automatically verify cheyyan kazhiyilla.\n\nNingalude item-inte return allenkil refund assistance-inu thazhe ulla **Contact Shopcart Support** button vazhi WhatsApp-il (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) Shopcart team-ine contact cheyyuka.`;
      }
      return `Specific return windows, replacement terms, and refund timelines cannot currently be verified automatically here, and I do not guess business policies.\n\nPlease tap **Contact Shopcart Support** below to message our team directly on WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) for verified return or refund assistance.`;

    case 'order_status_cancel':
      if (lang === 'ml') {
        return `Shopcart നിലവിൽ Direct WhatsApp Ordering വഴിയാണ് പ്രവർത്തിക്കുന്നത്. അതിനാൽ Shopcart AI-ന് നിങ്ങളുടെ ഓർഡർ റെക്കോർഡുകളോ ഡെലിവറി സ്റ്റാറ്റസോ പരിശോധിക്കാൻ കഴിയില്ല.\n\nഓർഡർ സ്റ്റാറ്റസ്, കാൻസലേഷൻ, അല്ലെങ്കിൽ ഡെലിവറി അപ്‌ഡേറ്റുകൾക്കായി താഴെയുള്ള **Contact Shopcart Support** ബട്ടൺ വഴി WhatsApp-ൽ (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) നേരിട്ട് ബന്ധപ്പെടുക.`;
      }
      if (lang === 'manglish') {
        return `Shopcart ippol Direct WhatsApp Ordering mode-il aanu work cheyyunnathu, athinaal Shopcart AI-nu personal order records allenkil live order status check cheyyan access illa.\n\nOrder status, cancellation, allenkil delivery update ariyan thazhe ulla **Contact Shopcart Support** button vazhi WhatsApp-il (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) message ayakkuka.`;
      }
      return `Shopcart currently handles orders directly via WhatsApp, so Shopcart AI does not have access to personal order records, live shipment status, or cancellations.\n\nPlease tap **Contact Shopcart Support** below to message the Shopcart team on WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) with your enquiry.`;

    case 'account_auth':
      if (lang === 'ml') {
        return `Shopcart അക്കൗണ്ട് തുടങ്ങാനും ലോഗിൻ ചെയ്യാനും:\n1. **Sign In** അല്ലെങ്കിൽ **Create Account** പേജ് തുറക്കുക.\n2. ഇമെയിൽ & പാസ്‌വേഡ് അല്ലെങ്കിൽ **Google Sign-In** ഉപയോഗിച്ച് ലോഗിൻ ചെയ്യാം.\n3. പാസ്‌വേഡ് മറന്നാൽ Login പേജിലെ **Forgot Password** ഉപയോഗിച്ച് റീസെറ്റ് ചെയ്യുക.\n\n(സുരക്ഷയ്ക്കായി പാസ്‌വേഡോ OTP-യോ ഒരിക്കലും ചാറ്റിൽ പങ്കിടരുത്.) പ്രശ്നം തുടർന്നാൽ **Contact Shopcart Support** വഴി WhatsApp-ൽ ബന്ധപ്പെടുക.`;
      }
      if (lang === 'manglish') {
        return `Shopcart account create cheyyanum login cheyyanum:\n1. **Sign In** allenkil **Create Account** page open cheyyuka.\n2. Email & Password allenkil **Google Sign-In** vazhi login cheyyam.\n3. Password marannengil Login page-ile **Forgot Password** option upayogikkuka.\n\n(Security-kku vendi password allenkil OTP chat-il share cheyyaruthu.) Issue thudarnnal **Contact Shopcart Support** vazhi WhatsApp-il message ayakkuka.`;
      }
      return `To register or sign in to Shopcart:\n1. Open **Sign In** or **Create Account** from the Account menu.\n2. Use your Email & Password or **Google Sign-In**.\n3. If you forgot your password, use the **Forgot Password** option on the Login page.\n\nNever share passwords or OTPs in chat. If sign-in still fails, tap **Contact Shopcart Support** below to reach us on WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}).`;

    case 'cart_checkout':
      if (lang === 'ml') {
        return `കാർട്ടും ചെക്ക്ഔട്ടും ഉപയോഗിക്കാൻ:\n1. ഇഷ്ടമുള്ള പ്രോഡക്റ്റിൽ **Add to Cart** അമർത്തുക (നിറം/സൈസ് ഉണ്ടെങ്കിൽ തിരഞ്ഞെടുക്കുക).\n2. **Cart** തുറന്ന് അളവ് പരിശോധിച്ച് **Checkout**-ലേക്ക് പോകുക.\n3. പേര്, ഫോൺ നമ്പർ, ഡെലിവറി വിലാസം എന്നിവ നൽകി **Order via WhatsApp** അമർത്തുക.\n\nചെക്ക്ഔട്ടിൽ എന്തെങ്കിലും തടസ്സം നേരിട്ടാൽ താഴെയുള്ള **Contact Shopcart Support** വഴി നേരിട്ട് സഹായം തേടാം.`;
      }
      if (lang === 'manglish') {
        return `Cart-um checkout-um upayogikkan:\n1. Product-il **Add to Cart** tap cheyyuka.\n2. **Cart** open cheythu quantity check cheythu **Checkout**-ilekku pokuka.\n3. Name, phone, delivery address enter cheythu **Order via WhatsApp** button click cheyyuka.\n\nCheckout-il enthengilum issue undengil thazhe ulla **Contact Shopcart Support** vazhi WhatsApp-il help chodikkam.`;
      }
      return `How to use Cart & Checkout on Shopcart:\n1. Tap **Add to Cart** on any physical or digital product.\n2. Open **Cart** to review quantities and totals, then tap **Checkout**.\n3. Enter your delivery details and tap **Order via WhatsApp** to send your formatted order summary directly to ${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}.\n\nIf you run into any issue during checkout, tap **Contact Shopcart Support** below.`;

    case 'whatsapp_ordering':
      if (lang === 'ml') {
        return `**Shopcart WhatsApp ഓർഡറിംഗ് ഘട്ടങ്ങൾ:**\n1. പ്രോഡക്റ്റ് പേജിൽ നിന്നോ Shopcart AI കാർഡിൽ നിന്നോ **WhatsApp Order** അമർത്തുക (അല്ലെങ്കിൽ Cart -> Checkout വഴി ഓർഡർ ചെയ്യുക).\n2. നിങ്ങളുടെ പ്രോഡക്റ്റ് വിവരങ്ങളോടെ WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) തുറന്നുവരും.\n3. സന്ദേശം അയയ്ക്കുക — Shopcart ടീം സ്റ്റോക്ക്, പേയ്‌മെന്റ്, ഡെലിവറി സമയം എന്നിവ സ്ഥിരീകരിക്കും.`;
      }
      if (lang === 'manglish') {
        return `**Shopcart WhatsApp Ordering steps:**\n1. Product page-il ninno Cart -> Checkout vazhiyo **Order via WhatsApp** tap cheyyuka.\n2. Ningalude product details prefill aayi WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) open aakum.\n3. Message send cheyyuka — Shopcart team availability, payment details, delivery timeline confirm cheyyum.`;
      }
      return `**How to order via WhatsApp on Shopcart:**\n1. Add items to your **Cart** and complete **Checkout**, or tap **WhatsApp** directly on a product or Shopcart AI card.\n2. WhatsApp opens with a prefilled order summary addressed to **${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}**.\n3. Send the message and the Shopcart team will confirm stock, payment options, and delivery timeline.`;

    case 'payment_billing':
      if (lang === 'ml') {
        return `Shopcart-ൽ നിലവിൽ ഓൺലൈൻ പേയ്‌മെന്റ് ഗേറ്റ്‌വേ ഇല്ല; എല്ലാ ഓർഡറുകളും WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) വഴിയാണ് സ്ഥിരീകരിക്കുന്നത്. ലഭ്യമായ പേയ്‌മെന്റ് മാർഗ്ഗങ്ങളും (UPI/COD മുതലായവ) ബില്ലിംഗ് വിവരങ്ങളും ഓർഡർ സമയത്ത് Shopcart ടീം നേരിട്ട് സ്ഥിരീകരിക്കും. സുരക്ഷയ്ക്കായി കാർഡ്/OTP/PIN വിവരങ്ങൾ ചാറ്റിൽ പങ്കിടരുത്.`;
      }
      if (lang === 'manglish') {
        return `Shopcart-il ippol automated online payment gateway illa; ellam WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) vazhi aanu confirm cheyyunnathu. Available payment methods (UPI/COD etc.) order confirm cheyyumpol Shopcart team direct aayi ariyikkum. Card details, OTP, PIN chat-il share cheyyaruthu.`;
      }
      return `Shopcart currently does not use an automated online payment gateway; payment options and billing confirmation are verified directly on WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) when you place your order. Please tap **Contact Shopcart Support** below for verified payment guidance, and never share card details, OTPs, or PINs in chat.`;

    case 'human_escalation':
      if (lang === 'ml') {
        return `Shopcart സപ്പോർട്ട് ടീമുമായി നേരിട്ട് സംസാരിക്കാൻ താഴെയുള്ള **Contact Shopcart Support** ബട്ടൺ അമർത്തി WhatsApp-ൽ (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) സന്ദേശം അയയ്ക്കാം.\n\n- **സപ്പോർട്ട് സമയം:** ${SHOPCART_SUPPORT_HOURS}\n- **ഇമെയിൽ:** ${SHOPCART_SUPPORT_EMAIL}`;
      }
      if (lang === 'manglish') {
        return `Shopcart human support team-umayi direct aayi contact cheyyan thazhe ulla **Contact Shopcart Support** button click cheythu WhatsApp-il (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) message ayakkam.\n\n- **Support Hours:** ${SHOPCART_SUPPORT_HOURS}\n- **Email:** ${SHOPCART_SUPPORT_EMAIL}`;
      }
      return `You can reach the Shopcart support team directly on WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) by tapping **Contact Shopcart Support** below.\n\n- **Support Hours:** ${SHOPCART_SUPPORT_HOURS}\n- **Email:** ${SHOPCART_SUPPORT_EMAIL}`;

    case 'general_store':
    default:
      if (lang === 'ml') {
        return `Shopcart എന്നത് ഫിസിക്കൽ പ്രോഡക്റ്റുകളും (Shop) ഡിജിറ്റൽ പ്രോഡക്റ്റുകളും (Digital Products) വാങ്ങാവുന്ന ഓൺലൈൻ പ്ലാറ്റ്‌ഫോമാണ്. എല്ലാ ഓർഡറുകളും സപ്പോർട്ടും WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) വഴി നേരിട്ട് ലഭ്യമാണ് (${SHOPCART_SUPPORT_HOURS}). കൂടുതൽ സഹായത്തിന് താഴെയുള്ള ബട്ടണുകൾ ഉപയോഗിക്കാം.`;
      }
      if (lang === 'manglish') {
        return `Shopcart physical products (Shop) mattu Digital Products vaangavunna online storefront aanu. Orders-um support-um direct WhatsApp (${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}) vazhi labhyamanu (${SHOPCART_SUPPORT_HOURS}). Kooduthal sahayathinu thazhe ulla buttons upayogikkam.`;
      }
      return `Shopcart offers both physical products (**Shop**) and **Digital Products**, with Direct WhatsApp Ordering and customer support at **${SHOPCART_SUPPORT_WHATSAPP_DISPLAY}** (${SHOPCART_SUPPORT_HOURS}, fulfillment hub in Kondotty, Malappuram, Kerala). Let me know how I can help with products, cart, checkout, account, or policies!`;
  }
}
