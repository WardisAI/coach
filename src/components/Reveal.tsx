import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import type { RevealProps } from "./ui-types";

type Offset = { x: number; y: number; scale: number };

const OFFSETS: Record<NonNullable<RevealProps["variant"]>, Offset> = {
  "fade-up": { x: 0, y: 100, scale: 1 },
  "fade-left": { x: -80, y: 0, scale: 1 },
  "fade-right": { x: 80, y: 0, scale: 1 },
  "fade-scale": { x: 0, y: 0, scale: 0.8 },
};

/**
 * Scroll-triggered reveal. Starts blurred + offset, resolves to crisp + home
 * once in view (fires once). Honours prefers-reduced-motion by fading only.
 */
export function Reveal({
  children,
  variant = "fade-up",
  delay = 0,
  className,
}: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  const reduce = useReducedMotion();

  const o = OFFSETS[variant];

  const hidden = reduce
    ? { opacity: 0 }
    : { opacity: 0, x: o.x, y: o.y, scale: o.scale, filter: "blur(8px)" };

  const shown = reduce
    ? { opacity: 1 }
    : { opacity: 1, x: 0, y: 0, scale: 1, filter: "blur(0px)" };

  return (
    <motion.div
      ref={ref}
      className={className}
      initial={hidden}
      animate={inView ? shown : hidden}
      transition={{
        duration: reduce ? 0 : 0.9,
        ease: [0.16, 1, 0.3, 1],
        delay: reduce ? 0 : delay,
      }}
    >
      {children}
    </motion.div>
  );
}
