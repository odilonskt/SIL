import { useReducedMotion } from "motion/react";

/**
 * Shared timing/easing tokens for Framer Motion (`motion/react`) components,
 * so unrelated components don't each hand-pick their own duration. Not meant
 * for the theme toggler's View Transition, whose 400ms is tuned specifically
 * against the browser's transition-group timing.
 */
export const MOTION_DURATION = {
  fast: 0.15,
  base: 0.2,
  slow: 0.4,
} as const;

export const MOTION_EASE = {
  standard: "easeOut",
} as const;

/**
 * Central place to read `prefers-reduced-motion` for Framer Motion
 * components. Components should branch their `transition`/`animate` props
 * on `prefersReducedMotion` instead of each re-querying `matchMedia`.
 */
export function useMotionPreferences() {
  const prefersReducedMotion = useReducedMotion();
  return { prefersReducedMotion: Boolean(prefersReducedMotion) };
}
