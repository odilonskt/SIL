"use client";

import { createContext, useContext, useRef, type ReactNode } from "react";

import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from "motion/react";

import { useMotionPreferences } from "@/lib/motion";
import { cn } from "@/lib/utils";

const MAGNIFICATION = 1.5;
const DISTANCE = 120;

const DockContext = createContext<{ mouseX: MotionValue<number>; magnify: boolean } | null>(null);

interface DockProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly "aria-label": string;
}

/** Dock estilo macOS (Magic UI). Com movimento reduzido os ícones ficam fixos. */
export function Dock({ children, className, "aria-label": ariaLabel }: Readonly<DockProps>) {
  const mouseX = useMotionValue(Infinity);
  const { prefersReducedMotion } = useMotionPreferences();

  return (
    <DockContext.Provider value={{ mouseX, magnify: !prefersReducedMotion }}>
      <motion.nav
        aria-label={ariaLabel}
        onMouseMove={(e) => mouseX.set(e.pageX)}
        onMouseLeave={() => mouseX.set(Infinity)}
        className={cn(
          "mx-auto flex w-max items-end gap-2 rounded-2xl border border-border bg-background p-2",
          className
        )}
      >
        {children}
      </motion.nav>
    </DockContext.Provider>
  );
}

/** Wrapper de um item do dock; amplia conforme a distância do ponteiro. */
export function DockIcon({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const ctx = useContext(DockContext);
  const ref = useRef<HTMLDivElement>(null);
  const fallback = useMotionValue(Infinity);
  const distance = useTransform(ctx?.mouseX ?? fallback, (x) => {
    const b = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return x - b.x - b.width / 2;
  });
  const scale = useSpring(useTransform(distance, [-DISTANCE, 0, DISTANCE], [1, MAGNIFICATION, 1]), {
    mass: 0.1,
    stiffness: 150,
    damping: 12,
  });

  return (
    <motion.div
      ref={ref}
      style={ctx?.magnify ? { scale } : undefined}
      className={cn("flex min-h-11 min-w-11 items-center justify-center", className)}
    >
      {children}
    </motion.div>
  );
}
