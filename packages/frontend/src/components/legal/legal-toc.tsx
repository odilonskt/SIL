"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import type { LegalSectionWithId } from "./legal-sections";

interface LegalTocProps {
  sections: Pick<LegalSectionWithId, "id" | "title">[];
  label?: string;
}

/**
 * Índice do documento: lateral fixo no desktop e `<details>` recolhido no mobile. Clicar leva à
 * seção e passa o foco para o título dela; o item da seção visível fica com aria-current.
 */
export function LegalToc({ sections, label = "Neste documento" }: Readonly<LegalTocProps>) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      return;
    }
    const headings = sections
      .map((s) => document.getElementById(s.id))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) {
      return;
    }

    // Faixa de leitura: abaixo do cabeçalho fixo e acima do meio da tela.
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length > 0) {
          const first = visible.reduce(
            (top, entry) =>
              entry.boundingClientRect.top < top.boundingClientRect.top ? entry : top,
            visible[0]
          );
          setActiveId(first.target.id);
        }
      },
      { rootMargin: "-96px 0px -60% 0px" }
    );
    headings.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [sections]);

  function handleClick(id: string) {
    setActiveId(id);
    if (detailsRef.current) {
      detailsRef.current.open = false;
    }
    // O navegador rola até a âncora; aqui só movemos o foco (leitor de tela e teclado).
    requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));
  }

  const list = (
    <ol className="space-y-1 text-sm">
      {sections.map((section) => {
        const isActive = section.id === activeId;
        return (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              onClick={() => handleClick(section.id)}
              aria-current={isActive ? "location" : undefined}
              className={cn(
                "block rounded-md px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive && "bg-muted font-medium text-foreground"
              )}
            >
              {section.title}
            </a>
          </li>
        );
      })}
    </ol>
  );

  return (
    <>
      <details
        ref={detailsRef}
        className="rounded-lg border border-border bg-card px-4 py-3 lg:hidden"
      >
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </summary>
        <nav aria-label={label} className="mt-3">
          {list}
        </nav>
      </details>
      <nav aria-label={label} className="sticky top-24 hidden self-start lg:block">
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        {list}
      </nav>
    </>
  );
}
