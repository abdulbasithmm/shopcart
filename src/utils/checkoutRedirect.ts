import { CartItem } from '../types';

const PENDING_CHECKOUT_STORAGE_KEY = 'shopcart_pending_checkout_intent_v1';
const PENDING_CHECKOUT_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface PendingCheckoutIntent {
  returnTo: 'checkout';
  buyNowItem?: CartItem | null;
  createdAt: number;
}

export function savePendingCheckoutIntent(buyNowItem?: CartItem | null): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PendingCheckoutIntent = {
      returnTo: 'checkout',
      buyNowItem: buyNowItem ?? null,
      createdAt: Date.now(),
    };
    window.sessionStorage.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

export function peekPendingCheckoutIntent(): PendingCheckoutIntent | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingCheckoutIntent;
    if (!parsed || parsed.returnTo !== 'checkout') {
      window.sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
      return null;
    }
    if (typeof parsed.createdAt === 'number' && Date.now() - parsed.createdAt > PENDING_CHECKOUT_TTL_MS) {
      window.sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function consumePendingCheckoutIntent(): PendingCheckoutIntent | null {
  const intent = peekPendingCheckoutIntent();
  clearPendingCheckoutIntent();
  return intent;
}

export function clearPendingCheckoutIntent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
