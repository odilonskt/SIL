"use client";

import { useEffect, useState } from "react";

import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Quanto rolar antes de mostrar: o hero já tem o botão principal, então a barra só entra depois dele. */
const SHOW_AFTER_PX = 640;

/**
 * Barra de ação fixa no celular e no tablet (some em lg+, onde o cabeçalho já tem o botão): quem leu o site
 * até aqui encontra "Começar grátis" sem rolar de volta. `pe-20` deixa livre o botão "voltar ao topo".
 */
export function StickyCta({ label }: Readonly<{ label: string }>): React.JSX.Element | null {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > SHOW_AFTER_PX);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) {
    return null;
  }
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ps-gutter pe-20 backdrop-blur lg:hidden">
      <Link href="/register" className={cn(buttonVariants({ size: "lg" }), "w-full")}>
        {label}
        <ArrowRight className="ms-2 h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
      </Link>
    </div>
  );
}
