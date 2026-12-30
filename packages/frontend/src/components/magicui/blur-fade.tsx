"use client";

import { useEffect, useRef, useState } from "react";

import { motion, useInView, type MotionProps, type UseInViewOptions } from "motion/react";

import { useMotionPreferences } from "@/lib/motion";

interface BlurFadeProps extends Omit<MotionProps, "variants"> {
  children: React.ReactNode;
  className?: string;
  duration?: number;
  delay?: number;
  offset?: number;
  inView?: boolean;
  inViewMargin?: UseInViewOptions["margin"];
  blur?: string;
}

/**
 * Entrada suave de um bloco abaixo da dobra (uma vez por seção, nunca no herói).
 * O conteúdo é sempre renderizado visível no servidor, na hidratação e em movimento
 * reduzido; só depois de montar, e só se o bloco estiver abaixo da janela, ele é
 * escondido (sem transição) para então entrar quando rolar até ele.
 * Sem `inView` o bloco não anima: nunca nasce com opacity 0.
 */
export function BlurFade({
  children,
  className,
  duration = 0.4,
  delay = 0,
  offset = 6,
  inView = false,
  inViewMargin = "-50px",
  blur = "6px",
  ...props
}: Readonly<BlurFadeProps>) {
  const { prefersReducedMotion } = useMotionPreferences();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, margin: inViewMargin });
  const [belowFold, setBelowFold] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight) {
      setBelowFold(true);
    }
  }, []);

  if (prefersReducedMotion || !inView) {
    return (
      <div ref={ref} className={className}>
        {children}
      </div>
    );
  }

  const hidden = belowFold && !seen;
  return (
    <motion.div
      ref={ref}
      initial={false}
      animate={
        hidden
          ? { opacity: 0, y: offset, filter: `blur(${blur})` }
          : { opacity: 1, y: 0, filter: "blur(0px)" }
      }
      transition={hidden ? { duration: 0 } : { delay: 0.04 + delay, duration, ease: "easeOut" }}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
}
