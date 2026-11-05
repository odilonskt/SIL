"use client";

import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";

import { MOTION_DURATION, MOTION_EASE, useMotionPreferences } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface AnimatedIconProps {
  icon: LucideIcon;
  /** Sem rótulo o ícone é decorativo (aria-hidden). */
  label?: string;
  className?: string;
}

export function AnimatedIcon({
  icon: Icon,
  label,
  className,
}: Readonly<AnimatedIconProps>): React.JSX.Element {
  const { prefersReducedMotion } = useMotionPreferences();
  const a11y = label
    ? ({ role: "img", "aria-label": label } as const)
    : ({ "aria-hidden": true } as const);
  const icon = <Icon className={cn("size-4", className)} {...a11y} />;

  if (prefersReducedMotion) {
    return (
      <span data-animated="false" className="inline-flex">
        {icon}
      </span>
    );
  }
  return (
    <motion.span
      data-animated="true"
      className="inline-flex"
      whileHover={{ scale: 1.15, rotate: 6 }}
      whileFocus={{ scale: 1.15, rotate: 6 }}
      transition={{ duration: MOTION_DURATION.base, ease: MOTION_EASE.standard }}
    >
      {icon}
    </motion.span>
  );
}
