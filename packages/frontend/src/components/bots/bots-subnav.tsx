"use client";

import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import { BOT_CHANNELS } from "./bot-channels";

const ITEMS = [{ key: "todos", title: "Todos os bots", href: "/bots", icon: LayoutGrid }].concat(
  BOT_CHANNELS.map((channel) => ({
    key: channel.key,
    title: channel.title,
    href: channel.href,
    icon: channel.icon,
  }))
);

/** Barra de troca rápida entre canais de bot, no topo de cada página de canal: sem voltar ao menu. */
export function BotsSubNav(): React.JSX.Element {
  const pathname = usePathname() ?? "";
  // "/bots/whatsapp/123" também conta como WhatsApp em grupos; "/bots" só vale na raiz.
  const isCurrent = (href: string) =>
    href === "/bots" ? pathname === "/bots" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav aria-label="Canais de bot" className="mx-auto mb-6 max-w-5xl">
      <ul className="-mx-gutter flex gap-2 overflow-x-auto px-gutter pb-1">
        {ITEMS.map(({ key, title, href, icon: Icon }) => {
          const current = isCurrent(href);
          return (
            <li key={key} className="shrink-0">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  current
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
                {title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
