"use client";

import { useEffect, useState } from "react";

import { LineChart, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { parsePeriod, usePlanLabel } from "./customer-metrics";

const LIMIT = 20;
const TIERS = [
  "FREE",
  "STARTER",
  "PRO",
  "BUSINESS",
  "ENTERPRISE",
  "GRUPOS_START",
  "GRUPOS_PLUS",
  "GRUPOS_PRO",
  "GRUPOS_MASTER",
  "NONE",
];

interface Customer {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  plan: string | null;
}
interface CustomerPage {
  items: Customer[];
  total: number;
  page: number;
  limit: number;
}

const FILTER_KEYS = ["search", "plan", "status", "signupFrom", "signupTo"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const selectClass =
  "h-11 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// A URL é editável à mão: só valores conhecidos chegam à API; datas invertidas são trocadas.
export function sanitizeFilters(sp: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  const search = sp.get("search")?.trim();
  if (search) {
    out.search = search.slice(0, 100);
  }
  const plan = sp.get("plan");
  if (plan && TIERS.includes(plan)) {
    out.plan = plan;
  }
  const status = sp.get("status");
  if (status === "active" || status === "inactive") {
    out.status = status;
  }
  let from = sp.get("signupFrom");
  let to = sp.get("signupTo");
  from = from && DATE_RE.test(from) ? from : null;
  to = to && DATE_RE.test(to) ? to : null;
  if (from && to && from > to) {
    [from, to] = [to, from];
  }
  if (from) {
    out.signupFrom = from;
  }
  if (to) {
    out.signupTo = to;
  }
  return out;
}

export function CustomerListSection() {
  const t = useTranslations("AdminCustomers");
  const format = useFormatter();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  // Os campos de data mostram o intervalo já normalizado (invertido na URL = trocado na tela e na requisição).
  const filters = sanitizeFilters(searchParams);
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const [data, setData] = useState<CustomerPage | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [reload, setReload] = useState(0);
  const planLabel = usePlanLabel();

  useEffect(() => {
    let cancelled = false;
    const params = { page, limit: LIMIT, ...sanitizeFilters(new URLSearchParams(query)) };
    setBusy(true);
    setError("");
    api
      .get<CustomerPage>("admin/customers", { params })
      .then((res) => !cancelled && setData(res.data))
      .catch((e) => !cancelled && setError(getApiErrorMessage(e, t("listError"))))
      .finally(() => !cancelled && setBusy(false));
    return () => {
      cancelled = true;
    };
  }, [query, page, t, reload]);

  function update(changes: Record<string, string>) {
    const qs = new URLSearchParams(query);
    Object.entries(changes).forEach(([k, v]) => (v ? qs.set(k, v) : qs.delete(k)));
    router.replace(`${pathname}?${qs.toString()}`);
  }
  // Mudar um filtro volta para a página 1.
  const setFilter = (key: string, value: string) => update({ [key]: value, page: "" });

  // O backend rejeita page > 1000 (CUSTOMERS_MAX_PAGE): a navegação para nesse limite.
  const totalPages = data ? Math.min(1000, Math.max(1, Math.ceil(data.total / data.limit))) : 1;
  const hasFilters = FILTER_KEYS.some((k) => searchParams.get(k));

  return (
    <section aria-labelledby="list-title" className="space-y-3">
      <h2 id="list-title" className="text-lg font-semibold text-foreground">
        {t("listTitle")}
      </h2>
      <form
        key={searchParams.get("search") ?? ""}
        role="search"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          const value = new FormData(e.currentTarget).get("search");
          setFilter("search", typeof value === "string" ? value.trim() : "");
        }}
      >
        <div className="space-y-1 text-sm text-muted-foreground lg:col-span-2">
          <label htmlFor="customer-search">{t("search")}</label>
          <div className="flex gap-2">
            <Input
              id="customer-search"
              name="search"
              type="search"
              className="h-11"
              defaultValue={searchParams.get("search") ?? ""}
              placeholder={t("searchPlaceholder")}
            />
            <Button type="submit" className="h-11">
              {t("searchButton")}
            </Button>
          </div>
        </div>
        <label className="space-y-1 text-sm text-muted-foreground">
          {t("plan")}
          <select
            className={selectClass}
            value={searchParams.get("plan") ?? ""}
            onChange={(e) => setFilter("plan", e.target.value)}
          >
            <option value="">{t("all")}</option>
            {TIERS.map((tier) => (
              <option key={tier} value={tier}>
                {planLabel(tier)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm text-muted-foreground">
          {t("status")}
          <select
            className={selectClass}
            value={searchParams.get("status") ?? ""}
            onChange={(e) => setFilter("status", e.target.value)}
          >
            <option value="">{t("all")}</option>
            <option value="active">{t("active")}</option>
            <option value="inactive">{t("inactive")}</option>
          </select>
        </label>
        <label className="space-y-1 text-sm text-muted-foreground">
          {t("signupFrom")}
          <Input
            type="date"
            className="h-11"
            value={filters.signupFrom ?? ""}
            onChange={(e) => setFilter("signupFrom", e.target.value)}
          />
        </label>
        <label className="space-y-1 text-sm text-muted-foreground">
          {t("signupTo")}
          <Input
            type="date"
            className="h-11"
            value={filters.signupTo ?? ""}
            onChange={(e) => setFilter("signupTo", e.target.value)}
          />
        </label>
      </form>

      <div aria-live="polite" aria-busy={busy} className={busy && data ? "opacity-60" : undefined}>
        {error && (
          <Alert variant="destructive" role="alert">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              {error}
              <Button variant="outline" className="h-11" onClick={() => setReload((n) => n + 1)}>
                {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {!error && !data && (
          <div className="space-y-2" role="status" aria-label={t("loading")}>
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        )}
        {!error && data?.items.length === 0 && (
          <EmptyState
            icon={Users}
            as="h3"
            title={t("emptyTitle")}
            description={hasFilters ? t("emptyFiltered") : t("empty")}
            action={
              hasFilters ? (
                <Button
                  variant="outline"
                  className="h-11"
                  onClick={() =>
                    router.replace(
                      `${pathname}?${new URLSearchParams({ period: parsePeriod(searchParams.get("period")) })}`
                    )
                  }
                >
                  {t("clearFilters")}
                </Button>
              ) : undefined
            }
          />
        )}
        {!error && data && data.items.length > 0 && (
          <ul className="space-y-2">
            {data.items.map((c) => (
              <li key={c.id}>
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div className="min-w-0">
                      {/* Texto puro: nome e e-mail vêm do cliente. */}
                      <p className="truncate font-medium text-foreground">{c.name}</p>
                      <p className="truncate text-sm text-muted-foreground">{c.email}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <Badge variant="outline">{planLabel(c.plan)}</Badge>
                      <Badge variant={c.isActive ? "secondary" : "outline"}>
                        {c.isActive ? t("active") : t("inactive")}
                      </Badge>
                      <span>{format.dateTime(new Date(c.createdAt), { dateStyle: "medium" })}</span>
                      <Link
                        href={`/admin/clientes/${c.id}`}
                        aria-label={t("analysis.analyzeLabel", { name: c.name })}
                        className={`${buttonVariants({ variant: "outline", size: "sm" })} gap-1.5 pointer-coarse:h-11`}
                      >
                        <LineChart className="size-4" aria-hidden="true" />
                        {t("analysis.analyze")}
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>

      {data && data.total > 0 && (
        <nav aria-label={t("pagination")} className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            className="h-11"
            disabled={page <= 1}
            onClick={() => update({ page: page - 1 > 1 ? String(page - 1) : "" })}
          >
            {t("previous")}
          </Button>
          <span className="text-sm text-muted-foreground">
            {t("pageOf", { page, total: totalPages })}
          </span>
          <Button
            variant="outline"
            className="h-11"
            disabled={page >= totalPages}
            onClick={() => update({ page: String(page + 1) })}
          >
            {t("next")}
          </Button>
        </nav>
      )}
    </section>
  );
}
