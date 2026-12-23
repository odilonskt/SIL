"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { MARKETPLACE_LABEL, type Marketplace } from "@/components/affiliate-links/types";
import type { SocialConnection } from "@/components/automations/types";
import { useLoad } from "@/components/dashboard/use-load";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadError } from "@/components/ui/load-error";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { zapiApi } from "@/components/zapi/zapi-api";
import { ZapiConsentCard } from "@/components/zapi/zapi-consent-card";
import type { ZapiConsent } from "@/components/zapi/zapi-types";
import { listMarketplaceProviders, listSocialConnections } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { monitorApi, type MonitorLimits } from "./monitor-api";
import {
  applyPatch,
  DESTINATIONS,
  EMPTY_DRAFT,
  minMinutes,
  toBody,
  validateStep,
  type Draft,
  type DraftError,
} from "./monitor-draft";

const STEPS = ["sources", "destination", "schedule", "filters"] as const;

interface MonitorFormProps {
  readonly limits: MonitorLimits;
  readonly onCreated: () => void;
  readonly onCancel: () => void;
}

export function MonitorForm({ limits, onCreated, onCancel }: MonitorFormProps) {
  const t = useTranslations("Monitor.form");
  const tStates = useTranslations("States");
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [invalid, setInvalid] = useState<DraftError | null>(null);
  const [serverError, setServerError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const connections = useLoad(listSocialConnections);
  const [consentPending, setConsentPending] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, [step]);

  const set = (patch: Partial<Draft>) => {
    setDraft((current) => applyPatch(current, patch));
    setInvalid(null);
  };

  const destination =
    connections.state.status === "ready"
      ? connections.state.data.find((c) => c.id === draft.destinationId)
      : undefined;
  const floor = minMinutes(limits, destination);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const error = validateStep(step, draft, limits, destination);
    setInvalid(error);
    if (error) {
      document.getElementById(`monitor-${error.field}`)?.focus();
      return;
    }
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      return;
    }
    setIsSaving(true);
    setServerError("");
    try {
      await monitorApi.create(toBody(draft));
      onCreated();
    } catch (err) {
      setServerError(getApiErrorMessage(err, t("createError")));
    } finally {
      setIsSaving(false);
    }
  };

  /** `aria-*` e a mensagem do campo com erro, num lugar só. */
  const field = (name: DraftError["field"]) => ({
    id: `monitor-${name}`,
    "aria-invalid": invalid?.field === name,
    "aria-describedby": invalid?.field === name ? `monitor-${name}-error` : undefined,
  });
  const fieldError = (name: DraftError["field"]) =>
    invalid?.field === name && (
      <p id={`monitor-${name}-error`} role="alert" className="text-sm text-destructive">
        {t(`errors.${invalid.message}`, invalid.values)}
      </p>
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle ref={titleRef} tabIndex={-1} className="text-xl">
          {t(`steps.${STEPS[step]}`)}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {t("step", { current: step + 1, total: STEPS.length })}
        </p>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
          {step === 0 && (
            <>
              <div className="space-y-2">
                <Label htmlFor="monitor-pages">{t("pages")}</Label>
                <textarea
                  {...field("pages")}
                  rows={3}
                  value={draft.pages}
                  onChange={(e) => set({ pages: e.target.value })}
                  placeholder="https://"
                  className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive md:text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  {t("pagesHint", { max: limits.maxScanUrls })}
                </p>
                {fieldError("pages")}
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox
                  {...field("groups")}
                  checked={draft.useGroups}
                  onCheckedChange={(value) => set({ useGroups: value === true, groupIds: [] })}
                />
                <span>{t("useGroups")}</span>
              </label>
              {draft.useGroups && (
                <GroupPicker
                  selected={draft.groupIds}
                  onChange={(groupIds) => set({ groupIds })}
                  onPending={setConsentPending}
                />
              )}
              {fieldError("groups")}
            </>
          )}

          {step === 1 && (
            <>
              <div className="space-y-2">
                <Label htmlFor="monitor-name">{t("name")}</Label>
                <Input
                  {...field("name")}
                  maxLength={100}
                  autoComplete="off"
                  value={draft.name}
                  onChange={(e) => set({ name: e.target.value })}
                />
                {fieldError("name")}
              </div>
              <div className="space-y-2">
                <Label htmlFor="monitor-destination">{t("destination")}</Label>
                {connections.state.status === "loading" && <Skeleton className="h-9 w-full" />}
                {connections.state.status === "error" && (
                  <LoadError
                    message={t("loadError")}
                    onRetry={connections.retry}
                    retryLabel={tStates("retry")}
                  />
                )}
                {connections.state.status === "ready" && (
                  <DestinationSelect
                    connections={connections.state.data}
                    value={draft.destinationId}
                    onChange={(destinationId) => set({ destinationId })}
                    triggerProps={field("destination")}
                  />
                )}
                {fieldError("destination")}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="space-y-2">
                <Label htmlFor="monitor-interval">{t("interval")}</Label>
                <Input
                  {...field("interval")}
                  type="number"
                  inputMode="numeric"
                  min={floor}
                  max={1440}
                  value={draft.intervalMinutes}
                  onChange={(e) => set({ intervalMinutes: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">{t("intervalHint", { min: floor })}</p>
                {fieldError("interval")}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="monitor-start">{t("start")}</Label>
                  <Input
                    {...field("start")}
                    type="number"
                    min={0}
                    max={23}
                    value={draft.startHour}
                    onChange={(e) => set({ startHour: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="monitor-end">{t("end")}</Label>
                  <Input
                    {...field("end")}
                    type="number"
                    min={0}
                    max={23}
                    value={draft.endHour}
                    onChange={(e) => set({ endHour: e.target.value })}
                  />
                </div>
              </div>
              {fieldError("start")}
              {fieldError("end")}
              {destination?.platform === "WHATSAPP_ZAPI" && (
                <p className="text-xs text-muted-foreground">
                  {t("quietHours", {
                    start: limits.quietHours.startHour,
                    end: limits.quietHours.endHour,
                  })}
                </p>
              )}
            </>
          )}

          {step === 3 && (
            <>
              <StorePicker selected={draft.stores} onChange={(stores) => set({ stores })} />
              <div className="space-y-2">
                <Label htmlFor="monitor-discount">{t("minDiscount")}</Label>
                <Input
                  {...field("discount")}
                  type="number"
                  min={0}
                  max={95}
                  value={draft.minDiscountPct}
                  onChange={(e) => set({ minDiscountPct: e.target.value })}
                />
                {fieldError("discount")}
              </div>
              <div className="space-y-2">
                <Label htmlFor="monitor-keywords">{t("keywords")}</Label>
                <Input
                  {...field("keywords")}
                  value={draft.keywords}
                  onChange={(e) => set({ keywords: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">{t("keywordsHint")}</p>
                {fieldError("keywords")}
              </div>
              <Alert variant="warning">
                <AlertDescription>
                  <p className="font-medium">{t("risk.title")}</p>
                  <ul className="mt-2 list-disc space-y-1 ps-4">
                    <li>{t("risk.terms")}</li>
                    {(draft.useGroups || destination?.platform === "WHATSAPP_ZAPI") && (
                      <li>{t("risk.ban")}</li>
                    )}
                    {draft.useGroups && <li>{t("risk.lgpd")}</li>}
                  </ul>
                </AlertDescription>
              </Alert>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox
                  {...field("risk")}
                  checked={draft.acceptedRisk}
                  onCheckedChange={(value) => set({ acceptedRisk: value === true })}
                />
                <span>{t("risk.accept")}</span>
              </label>
              {fieldError("risk")}
            </>
          )}

          {serverError && (
            <Alert variant="destructive">
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={isSaving || consentPending}>
              {t(step === STEPS.length - 1 ? "create" : "next")}
            </Button>
            {step > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setStep(step - 1);
                  setInvalid(null);
                }}
              >
                {t("back")}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={onCancel}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function DestinationSelect({
  connections,
  value,
  onChange,
  triggerProps,
}: Readonly<{
  connections: SocialConnection[];
  value: string;
  onChange: (id: string) => void;
  triggerProps: React.ComponentProps<typeof SelectTrigger>;
}>) {
  const t = useTranslations("Monitor.form");
  const tPlatform = useTranslations("Platforms");
  const usable = connections.filter((c) => c.isActive && DESTINATIONS.has(c.platform));

  if (usable.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("noDestination")}{" "}
        <Link href="/bots" className="text-foreground underline underline-offset-4">
          {t("connect")}
        </Link>
      </p>
    );
  }
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger {...triggerProps}>
        <SelectValue placeholder={t("choose")} />
      </SelectTrigger>
      <SelectContent>
        {usable.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {tPlatform(c.platform)} · {c.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface PickerProps<T> {
  readonly selected: T[];
  readonly onChange: (selected: T[]) => void;
}

const toggle = <T,>(list: T[], item: T, on: boolean) =>
  on ? [...list, item] : list.filter((other) => other !== item);

/** Grupos só depois do termo de risco do WhatsApp (o mesmo aceite que o backend confere). */
function GroupPicker({
  onPending,
  ...props
}: PickerProps<string> & { readonly onPending: (pending: boolean) => void }) {
  const t = useTranslations("Monitor.form");
  const tStates = useTranslations("States");
  const consent = useLoad(zapiApi.getConsent);
  const [accepted, setAccepted] = useState<ZapiConsent | null>(null);
  const loaded = consent.state.status === "ready" ? consent.state.data : null;
  const pending = !(accepted ?? loaded)?.accepted;

  useEffect(() => {
    onPending(pending);
    return () => onPending(false);
  }, [pending, onPending]);

  if (consent.state.status === "loading") {
    return <Skeleton className="h-24 w-full" />;
  }
  if (consent.state.status === "error") {
    return (
      <LoadError message={t("loadError")} onRetry={consent.retry} retryLabel={tStates("retry")} />
    );
  }
  const current = accepted ?? consent.state.data;
  return current.accepted ? (
    <GroupList {...props} />
  ) : (
    <ZapiConsentCard consent={current} onAccepted={setAccepted} numbered={false} />
  );
}

function GroupList({ selected, onChange }: PickerProps<string>) {
  const t = useTranslations("Monitor.form");
  const tStates = useTranslations("States");
  const { state, retry } = useLoad(zapiApi.listGroups);

  if (state.status === "loading") {
    return <Skeleton className="h-24 w-full" />;
  }
  if (state.status === "error" || state.data.length === 0) {
    return (
      <div className="space-y-2">
        {state.status === "error" ? (
          <LoadError
            message={getApiErrorMessage(state.error, t("loadError"))}
            onRetry={retry}
            retryLabel={tStates("retry")}
          />
        ) : (
          <p className="text-sm text-muted-foreground">{t("noGroups")}</p>
        )}
        <Link href="/bots/whatsapp" className="text-sm underline underline-offset-4">
          {t("connectWhatsapp")}
        </Link>
      </div>
    );
  }
  return (
    <fieldset className="max-h-64 space-y-2 overflow-y-auto rounded-md border border-border p-3">
      <legend className="text-sm font-medium">{t("groups")}</legend>
      {state.data.map((group) => (
        <label key={group.id} className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox
            checked={selected.includes(group.id)}
            onCheckedChange={(on) => onChange(toggle(selected, group.id, on === true))}
          />
          <span className="break-words">{group.name}</span>
        </label>
      ))}
    </fieldset>
  );
}

function StorePicker({ selected, onChange }: PickerProps<Marketplace>) {
  const t = useTranslations("Monitor.form");
  const tStates = useTranslations("States");
  const { state, retry } = useLoad(listMarketplaceProviders);

  if (state.status === "loading") {
    return <Skeleton className="h-24 w-full" />;
  }
  if (state.status === "error") {
    return <LoadError message={t("loadError")} onRetry={retry} retryLabel={tStates("retry")} />;
  }
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{t("stores")}</legend>
      <p className="text-xs text-muted-foreground">{t("storesHint")}</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {state.data
          .filter((provider) => provider.availability === "available")
          .map((provider) => {
            const store = provider.marketplace as Marketplace;
            return (
              <label key={store} className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox
                  checked={selected.includes(store)}
                  onCheckedChange={(on) => onChange(toggle(selected, store, on === true))}
                />
                {MARKETPLACE_LABEL[store] ?? store}
              </label>
            );
          })}
      </div>
    </fieldset>
  );
}
