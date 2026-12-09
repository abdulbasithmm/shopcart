import React, { useRef } from 'react';
import { PageView } from '../types';

/**
 * Main storefront page order matching the MobileBottomNav tabs:
 * Home <-> Categories <-> Play <-> Cart <-> Account <-> AI
 */
export const MAIN_SWIPE_PAGES: readonly PageView[] = [
  'home',
  'categories',
  'play',
  'cart',
  'account',
  'ai',
] as const;

const MIN_SWIPE_DISTANCE_PX = 72;
const MAX_VERTICAL_DRIFT_PX = 60;
const MIN_HORIZONTAL_RATIO = 1.8;
const MAX_SWIPE_DURATION_MS = 650;
const VERTICAL_CANCEL_THRESHOLD_PX = 28;

const INTERACTIVE_SELECTOR = [
  'input',
  'textarea',
  'select',
  'option',
  'button',
  'a',
  'label',
  '[role="slider"]',
  '[contenteditable="true"]',
  '[data-no-swipe="true"]',
  '[data-native-video-controls="true"]',
].join(',');

/**
 * Resolves the current page into its index within MAIN_SWIPE_PAGES,
 * mapping unauthenticated login/register views to the 'account' slot.
 */
export function getMainSwipeIndex(currentPage: PageView, isAuthenticated: boolean): number {
  if (
    !isAuthenticated &&
    (currentPage === 'login' ||
      currentPage === 'register' ||
      currentPage === 'forgot-password' ||
      currentPage === 'reset-password')
  ) {
    return MAIN_SWIPE_PAGES.indexOf('account');
  }
  return MAIN_SWIPE_PAGES.indexOf(currentPage);
}

/**
 * Pure gesture evaluator for horizontal page navigation.
 * Returns the target PageView if the gesture qualifies as an intentional
 * horizontal swipe between adjacent main pages, or null otherwise.
 */
export function resolveSwipeDestination(params: {
  currentPage: PageView;
  dx: number;
  dy: number;
  durationMs: number;
  isAuthenticated: boolean;
}): PageView | null {
  const { currentPage, dx, dy, durationMs, isAuthenticated } = params;

  const currentIndex = getMainSwipeIndex(currentPage, isAuthenticated);
  if (currentIndex < 0) return null;

  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (durationMs <= 0 || durationMs > MAX_SWIPE_DURATION_MS) return null;
  if (absX < MIN_SWIPE_DISTANCE_PX) return null;
  if (absY > MAX_VERTICAL_DRIFT_PX) return null;
  if (absX <= absY * MIN_HORIZONTAL_RATIO) return null;

  // Swiping left (dx < 0) moves to the next tab on the right; swiping right (dx > 0) moves left
  const nextIndex = dx < 0 ? currentIndex + 1 : currentIndex - 1;
  if (nextIndex < 0 || nextIndex >= MAIN_SWIPE_PAGES.length) return null;

  const target = MAIN_SWIPE_PAGES[nextIndex];
  if (target === 'account' && !isAuthenticated) {
    return 'login';
  }
  return target;
}

/**
 * Checks whether a touch event originated inside an interactive control, form field,
 * video control bar, explicit no-swipe region, or horizontally scrollable container.
 */
function isSwipeBlockedTarget(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) {
    return false;
  }

  if (target.closest(INTERACTIVE_SELECTOR)) {
    return true;
  }

  // Respect any horizontally scrollable container (e.g., carousels, category chips, tables)
  let node: Element | null = target;
  while (node && node !== document.body) {
    if (node instanceof HTMLElement) {
      const hasHorizontalOverflow = node.scrollWidth > node.clientWidth + 6;
      if (hasHorizontalOverflow) {
        const overflowX = window.getComputedStyle(node).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll') {
          return true;
        }
      }
    }
    node = node.parentElement;
  }

  return false;
}

interface UseHorizontalSwipeNavOptions {
  currentPage: PageView;
  isAuthenticated: boolean;
  onNavigate: (page: PageView) => void;
  disabled?: boolean;
}

/**
 * Smooth touch horizontal swipe navigation between adjacent main storefront pages.
 * Strictly ignores vertical scrolling (including Reels), forms, buttons, sliders,
 * video controls, and horizontally scrollable carousels.
 */
export function useHorizontalSwipeNav({
  currentPage,
  isAuthenticated,
  onNavigate,
  disabled = false,
}: UseHorizontalSwipeNavOptions) {
  const gestureRef = useRef<{
    active: boolean;
    cancelled: boolean;
    startX: number;
    startY: number;
    startTime: number;
  }>({
    active: false,
    cancelled: false,
    startX: 0,
    startY: 0,
    startTime: 0,
  });

  const onTouchStart = (e: React.TouchEvent) => {
    if (disabled || e.touches.length !== 1) {
      gestureRef.current.active = false;
      return;
    }

    if (getMainSwipeIndex(currentPage, isAuthenticated) < 0) {
      gestureRef.current.active = false;
      return;
    }

    if (isSwipeBlockedTarget(e.target)) {
      gestureRef.current.active = false;
      return;
    }

    const touch = e.touches[0];
    gestureRef.current = {
      active: true,
      cancelled: false,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
    };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const g = gestureRef.current;
    if (!g.active || g.cancelled) return;
    if (e.touches.length !== 1) {
      g.cancelled = true;
      return;
    }

    const touch = e.touches[0];
    const absX = Math.abs(touch.clientX - g.startX);
    const absY = Math.abs(touch.clientY - g.startY);

    // Immediately yield to vertical scroll (crucial for Reels vertical swipe and page scrolling)
    if (absY >= VERTICAL_CANCEL_THRESHOLD_PX && absY >= absX) {
      g.cancelled = true;
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const g = gestureRef.current;
    gestureRef.current.active = false;
    if (!g.active || g.cancelled || e.changedTouches.length !== 1) return;

    const touch = e.changedTouches[0];
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;
    const durationMs = Date.now() - g.startTime;

    const destination = resolveSwipeDestination({
      currentPage,
      dx,
      dy,
      durationMs,
      isAuthenticated,
    });

    if (destination && destination !== currentPage) {
      onNavigate(destination);
    }
  };

  const onTouchCancel = () => {
    gestureRef.current.active = false;
    gestureRef.current.cancelled = true;
  };

  return {
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onTouchCancel,
  };
}
