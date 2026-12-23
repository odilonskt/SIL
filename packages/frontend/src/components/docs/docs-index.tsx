"use client";

import { useRef, useState } from "react";

import { SearchX, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface DocsIndexGroup {
  key: "start" | "promote" | "developers";
  pages: { url: string; title: string; description?: string }[];
}

/** Minúsculas e sem acento, para "automacoes" achar "Automações". */
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export function DocsIndex({ groups }: Readonly<{ groups: DocsIndexGroup[] }>) {
  const t = useTranslations("DocsIndex");
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const term = normalize(query.trim());
  const visible = groups
    .map((group) => ({
      ...group,
      pages: group.pages.filter((page) =>
        normalize(`${page.title} ${page.description ?? ""}`).includes(term)
      ),
    }))
    .filter((group) => group.pages.length > 0);
  const count = visible.reduce((total, group) => total + group.pages.length, 0);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Label htmlFor="docs-search">{t("searchLabel")}</Label>
        <div className="relative">
          <Input
            ref={inputRef}
            id="docs-search"
            type="search"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-11 pe-11 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query && (
            <button
              type="button"
              aria-label={t("clear")}
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="absolute inset-y-0 end-0 flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          )}
        </div>
        <p role="status" className="sr-only">
          {term ? t("results", { count }) : ""}
        </p>
      </div>

      {visible.map((group) => (
        <section key={group.key} aria-labelledby={`docs-${group.key}`} className="space-y-3">
          <h2 id={`docs-${group.key}`} className="text-lg">
            {t(`groups.${group.key}`)}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {group.pages.map((page) => (
              <li key={page.url}>
                <Link
                  href={page.url}
                  className="block h-full rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Card className="h-full transition-colors hover:bg-accent motion-reduce:transition-none">
                    <CardHeader>
                      <CardTitle as="h3" className="leading-snug">
                        {page.title}
                      </CardTitle>
                      <CardDescription>{page.description}</CardDescription>
                    </CardHeader>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {count === 0 && (
        <EmptyState icon={SearchX} as="h2" title={t("emptyTitle")} description={t("emptyBody")} />
      )}
    </div>
  );
}
