"use client";

import { useReducedMotion, type Variants } from "motion/react";

export function useMotionVariants(): {
  fadeInUp: Variants;
  staggerContainer: Variants;
} {
  const reduce = useReducedMotion();

  return {
    fadeInUp: reduce
      ? { hidden: {}, show: {} }
      : {
          hidden: { opacity: 0, y: 14 },
          show: {
            opacity: 1,
            y: 0,
            transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
          },
        },
    staggerContainer: reduce
      ? { hidden: {}, show: {} }
      : {
          hidden: {},
          show: {
            transition: {
              staggerChildren: 0.07,
              delayChildren: 0.04,
            },
          },
        },
  };
}

