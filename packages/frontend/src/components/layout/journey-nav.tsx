"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

import { activeHref } from "./active-href";
import { navGroups, navigation } from "./nav-groups";

const STEPS = navGroups.flatMap(({ key, items }) =>
  key && key !== "more" ? [{ key, href: items[0].href }] : []
);

const LINK =
  "rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Passos da jornada e trilha, deduzidos só da rota (mesmos grupos do menu lateral). */
export function JourneyNav() {
  const t = useTranslations("Nav");
  const tOverview = useTranslations("Overview");
  const pathname = usePathname() ?? "";
  const current = activeHref(
    pathname,
    navigation.map((i) => i.href)
  );
  const group = navGroups.find((g) => g.items.some((i) => i.href === current));
  const item = group?.items.find((i) => i.href === current);
  const activeRef = useRef<HTMLAnchorElement>(null);

  // No celular a linha rola de lado: o passo atual entra na tela sem mexer na rolagem vertical.
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [group?.key]);

  return (
    <div className={cn("mb-6 space-y-2", !(group?.key && item) && "lg:mb-0")}>
      {/* Em tela grande o menu lateral já mostra os quatro passos numerados: aqui fica só a trilha. */}
      <nav aria-label={tOverview("journey")} className="lg:hidden">
        <ol className="-mx-gutter flex snap-x scroll-px-gutter gap-1 overflow-x-auto px-gutter py-1 text-sm [scrollbar-width:none] sm:mx-0 sm:inline-flex sm:max-w-full sm:rounded-lg sm:border sm:border-border sm:bg-card sm:p-1">
          {STEPS.map((step, index) => (
            <li key={step.key}>
              <Link
                ref={group?.key === step.key ? activeRef : undefined}
                href={step.href}
                aria-current={group?.key === step.key ? "step" : undefined}
                className={cn(
                  LINK,
                  "flex min-h-11 shrink-0 snap-start items-center whitespace-nowrap rounded-full border border-border px-4 text-muted-foreground sm:rounded-md sm:border-0 sm:px-3",
                  group?.key === step.key &&
                    "border-foreground bg-foreground font-semibold text-background sm:bg-muted sm:text-foreground"
                )}
              >
                {index + 1}. {t(`navGroups.${step.key}`)}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      {group?.key && item && (
        <nav aria-label={tOverview("breadcrumb")}>
          <ol className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <li>
              <Link
                href="/dashboard"
                className={cn(
                  LINK,
                  "inline-flex min-h-11 items-center underline underline-offset-4"
                )}
              >
                {tOverview("home")}
              </Link>
            </li>
            <li className="before:me-2 before:content-['/']">{t(`navGroups.${group.key}`)}</li>
            <li className="before:me-2 before:content-['/']">
              <Link
                href={item.href}
                aria-current={pathname === item.href ? "page" : undefined}
                className={cn(LINK, "inline-flex min-h-11 items-center text-foreground")}
              >
                {t(`navItems.${item.key}`)}
              </Link>
            </li>
          </ol>
        </nav>
      )}
    </div>
  );
}
