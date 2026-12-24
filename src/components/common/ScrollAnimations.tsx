import React, { useRef } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';

/**
 * Silky editorial easing curves & spring physics.
 * Compositor-only (transform + opacity) for fluid 60fps scrolling.
 */
const EDITORIAL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const VIEWPORT_CONFIG = { once: true, amount: 0.1 } as const;
const SCROLL_SPRING = { stiffness: 120, damping: 28, mass: 0.35 } as const;

/** Smooth glowing Shopcart Orange scroll progress hairline pinned to the top edge. */
export const EditorialScrollProgress: React.FC = () => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 160,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX, transformOrigin: '0% 50%' }}
      className="fixed top-0 left-0 right-0 h-[3px] rounded-r-full bg-gradient-to-r from-[#F28C28]/80 via-[#F28C28] to-[#ffad52] shadow-[0_0_12px_rgba(242,140,40,0.55)] z-50 pointer-events-none"
    />
  );
};

/** Panel 1 — Hero staggered poster reveal (never stuck invisible). */
export const HeroEntrance: React.FC<{
  children: React.ReactNode;
  delay?: number;
  className?: string;
}> = ({ children, delay = 0, className = '' }) => (
  <motion.div
    initial={{ opacity: 0, y: 24, scale: 0.985 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    transition={{ duration: 0.72, delay, ease: EDITORIAL_EASE }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Scroll-linked hero content parallax that softly glides & settles as user scrolls past. */
export const HeroScrollParallax: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start start', 'end start'],
  });
  const smoothProgress = useSpring(scrollYProgress, SCROLL_SPRING);
  const y = useTransform(smoothProgress, [0, 1], [0, 56]);
  const scale = useTransform(smoothProgress, [0, 1], [1, 0.95]);
  const opacity = useTransform(smoothProgress, [0, 0.92], [1, 0.28]);

  return (
    <div ref={ref} className={className}>
      <motion.div style={{ y, scale, opacity }}>{children}</motion.div>
    </div>
  );
};

/** Subtle ambient breathing glow for hero & curved editorial backdrops. */
export const AmbientEditorialGlow: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <motion.div
    aria-hidden="true"
    initial={{ opacity: 0.55, scale: 0.94 }}
    animate={{ opacity: [0.5, 0.9, 0.5], scale: [0.94, 1.07, 0.94] }}
    transition={{ duration: 8.5, repeat: Infinity, ease: 'easeInOut' }}
    className={className}
  />
);

/** Smooth curved organic SVG wave/arc divider separating sections cleanly. */
export const CurvedSectionDivider: React.FC<{
  fill?: string;
  flip?: boolean;
  className?: string;
}> = ({ fill = '#0A0A0C', flip = false, className = '' }) => (
  <div
    aria-hidden="true"
    className={`w-full overflow-hidden leading-none pointer-events-none select-none ${
      flip ? 'rotate-180' : ''
    } ${className}`}
  >
    <svg
      viewBox="0 0 1440 72"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      className="block w-full h-9 sm:h-14"
    >
      <path
        d="M0 72V28C220 68 460 0 720 26C980 52 1220 8 1440 34V72H0Z"
        fill={fill}
      />
    </svg>
  </div>
);

/** Panel 2 — Stepped "deck spread" card entrance with buttery spring hover. */
export const DeckSpreadCard: React.FC<{
  children: React.ReactNode;
  position: 'left' | 'center' | 'right';
  className?: string;
}> = ({ children, position, className = '' }) => {
  const initial =
    position === 'center'
      ? { opacity: 0, y: 36, scale: 0.94 }
      : position === 'left'
        ? { opacity: 0, x: 34, y: 20, rotate: -2.4, scale: 0.95 }
        : { opacity: 0, x: -34, y: 20, rotate: 2.4, scale: 0.95 };

  return (
    <motion.div
      initial={initial}
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 }}
      viewport={VIEWPORT_CONFIG}
      transition={{
        duration: position === 'center' ? 0.72 : 0.82,
        delay: position === 'center' ? 0.04 : 0.14,
        ease: EDITORIAL_EASE,
      }}
      whileHover={{
        y: -8,
        scale: 1.015,
        transition: { type: 'spring', stiffness: 280, damping: 24 },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

/** Section Heading — gentle upward settle with soft scale ease. */
export const SectionHeaderReveal: React.FC<{
  children: React.ReactNode;
  className?: string;
  delay?: number;
}> = ({ children, className = '', delay = 0 }) => (
  <motion.div
    initial={{ opacity: 0, y: 26, scale: 0.98 }}
    whileInView={{ opacity: 1, y: 0, scale: 1 }}
    viewport={VIEWPORT_CONFIG}
    transition={{ duration: 0.65, delay, ease: EDITORIAL_EASE }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Smooth curved band reveal for interactive previewers, demos, and toolbars. */
export const ScrollRevealBand: React.FC<{
  children: React.ReactNode;
  className?: string;
  delay?: number;
}> = ({ children, className = '', delay = 0 }) => (
  <motion.div
    initial={{ opacity: 0, y: 30, scale: 0.985 }}
    whileInView={{ opacity: 1, y: 0, scale: 1 }}
    viewport={VIEWPORT_CONFIG}
    transition={{ duration: 0.72, delay, ease: EDITORIAL_EASE }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Catalog / Library Grid — soft cascading stagger entrance. */
export const CatalogCascadeGrid: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <motion.div
    initial="hidden"
    whileInView="visible"
    viewport={VIEWPORT_CONFIG}
    variants={{
      hidden: {},
      visible: {
        transition: { staggerChildren: 0.065, delayChildren: 0.05 },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export const CatalogCascadeItem: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <motion.div
    variants={{
      hidden: { opacity: 0, y: 20, scale: 0.98 },
      visible: {
        opacity: 1,
        y: 0,
        scale: 1,
        transition: { duration: 0.55, ease: EDITORIAL_EASE },
      },
    }}
    whileHover={{
      y: -6,
      transition: { type: 'spring', stiffness: 280, damping: 24 },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Panel 3 — Spring-damped scroll-linked vertical parallax pillar card. */
export const ParallaxPillarCard: React.FC<{
  children: React.ReactNode;
  offset?: number;
  delay?: number;
  className?: string;
}> = ({ children, offset = 22, delay = 0, className = '' }) => {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const smoothProgress = useSpring(scrollYProgress, SCROLL_SPRING);
  const y = useTransform(smoothProgress, [0, 1], [offset, -offset]);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, scale: 0.94, y: 24 }}
      whileInView={{ opacity: 1, scale: 1, y: 0 }}
      viewport={VIEWPORT_CONFIG}
      transition={{ duration: 0.68, delay, ease: EDITORIAL_EASE }}
      style={{ y }}
      whileHover={{
        scale: 1.02,
        transition: { type: 'spring', stiffness: 260, damping: 22 },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

/** Panel 4 — Serene curved scale-settle fade inviting focus on the Contact panel. */
export const FocusSettlePanel: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <motion.div
    initial={{ opacity: 0, scale: 0.96, y: 22 }}
    whileInView={{ opacity: 1, scale: 1, y: 0 }}
    viewport={VIEWPORT_CONFIG}
    transition={{ duration: 0.78, ease: EDITORIAL_EASE }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Gentle horizontal glide used for alternating demo cards or secondary strips. */
export const GentleSlideReveal: React.FC<{
  children: React.ReactNode;
  from?: 'left' | 'right';
  className?: string;
}> = ({ children, from = 'left', className = '' }) => (
  <motion.div
    initial={{ opacity: 0, x: from === 'left' ? -24 : 24 }}
    whileInView={{ opacity: 1, x: 0 }}
    viewport={VIEWPORT_CONFIG}
    transition={{ duration: 0.65, ease: EDITORIAL_EASE }}
    className={className}
  >
    {children}
  </motion.div>
);
