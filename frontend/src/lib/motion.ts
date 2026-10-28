"use client";

import { useReducedMotion, type Transition, type Variants } from "motion/react";

/** One easing curve and one spring, shared so every entrance moves alike. */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const SPRING: Transition = { type: "spring", stiffness: 380, damping: 32, mass: 0.8 };

/**
 * Reduced motion still needs real `hidden`/`show` states, both fully visible.
 *
 * The server can't know the preference, so it renders the animated `hidden`
 * style (opacity 0). Empty variants on the client then left that inline style
 * in place and whole sections stayed invisible. Resolving to "visible, no
 * movement" clears it.
 */
const STILL: Variants = {
  hidden: { opacity: 1, y: 0, filter: "blur(0px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0 } },
};

export function useMotionVariants(): {
  fadeInUp: Variants;
  staggerContainer: Variants;
} {
  const reduce = useReducedMotion();

  return {
    fadeInUp: reduce
      ? STILL
      : {
          hidden: { opacity: 0, y: 16, filter: "blur(6px)" },
          show: {
            opacity: 1,
            y: 0,
            filter: "blur(0px)",
            transition: { duration: 0.6, ease: EASE_OUT },
          },
        },
    staggerContainer: reduce
      ? { hidden: {}, show: {} }
      : {
          hidden: {},
          show: {
            transition: {
              staggerChildren: 0.08,
              delayChildren: 0.05,
            },
          },
        },
  };
}
