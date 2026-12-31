"use client";

import { useRef, useState } from "react";

import { Send } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { PLATFORM_LABEL } from "@/components/automations/types";
import { formatPrice } from "@/components/products/product-format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { RuleBlock } from "@/components/ui/rule-block";
import { Skeleton } from "@/components/ui/skeleton";
import {
  composeSalesPost,
  generatePromotion,
  type ComposeInput,
  type ComposeResult,
  type GeneratedPromotion,
} from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";
import { safeImageUrl } from "@/lib/image-url";

import { ChannelListsManager } from "./channel-lists-manager";
import { ComposePreview } from "./compose-preview";
import { useComposerData } from "./use-composer-data";

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11";
const LINK_CLASS = "font-medium text-foreground underline underline-offset-4 hover:no-underline";

/** Bloco numerado do formulário; o número é só visual, o nome do passo é o rótulo do próprio campo. */
function Step({ number, children }: Readonly<{ number: number; children: React.ReactNode }>) {
  return (
    <Card>
      <CardContent className="flex gap-4 p-4 sm:p-6">
        <span
          aria-hidden="true"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border text-xs font-medium text-muted-foreground"
        >
          {number}
        </span>
        <div className="min-w-0 flex-1">{children}</div>
      </CardContent>
    </Card>
  );
}

type Mode = "list" | "targets";
type FieldName = "url" | "text" | "list" | "targets";
type SubmitProblem = { readonly message: string; readonly plans: boolean };

/** Mesmo teto do backend (`PRODUCT_URL_MAX_LENGTH`): não aceita na tela o que a API recusa. */
const URL_MAX_LENGTH = 2048;
/** Mesmo teto do backend (`COMPOSE_TEXT_MAX_LENGTH`). */
const TEXT_MAX_LENGTH = 4000;
const TEXTAREA_CLASS =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function isHttpUrl(value: string): boolean {
  try {
    return value.length <= URL_MAX_LENGTH && ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Composer rápido (#175): URL, destino e prévia por canal. Cada envio cria um rascunho no backend (#381). */
export function ComposePage() {
  const t = useTranslations("Composer");
  const tState = useTranslations("ScreenStates");
  const data = useComposerData();
  const { status, connections, templates, lists, setLists, reload } = data;

  const [url, setUrl] = useState("");
  const [pickedTemplateId, setTemplateId] = useState<string | null>(null);
  const [card, setCard] = useState<"" | "feed" | "stories">("");
  const [cardTheme, setCardTheme] = useState<"light" | "dark">("light");
  const [cardHandle, setCardHandle] = useState("");
  const [mode, setMode] = useState<Mode>("list");
  const [listId, setListId] = useState("");
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [problem, setProblem] = useState<SubmitProblem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ data: ComposeResult; input: ComposeInput } | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  // Texto pronto (um clique): quando existe, vale no lugar do modelo.
  const [promotion, setPromotion] = useState<GeneratedPromotion | null>(null);
  const [draft, setDraft] = useState("");
  const [generating, setGenerating] = useState(false);

  // Com um só modelo não há o que escolher: já vem selecionado.
  const templateId = pickedTemplateId ?? (templates.length === 1 ? templates[0].id : "");

  const urlRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLSelectElement>(null);
  const targetsRef = useRef<HTMLInputElement>(null);

  if (status === "loading") {
    return (
      <div className="space-y-4">
        <LiveRegion>{t("loading")}</LiveRegion>
        <Skeleton className="h-10 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  if (status === "error") {
    return (
      <LoadError
        message={t("errors.loadFailed")}
        retryLabel={t("errors.retry")}
        onRetry={() => void reload()}
      />
    );
  }

  const activeConnections = connections.filter((connection) => connection.isActive);

  if (connections.length === 0) {
    return (
      <EmptyState
        icon={Send}
        title={t("empty.channelsTitle")}
        description={t("empty.channelsBody")}
        as="h2"
        action={
          <Link href="/automations?tab=campaigns#connections" className={LINK_CLASS}>
            {t("empty.channelsCta")}
          </Link>
        }
      />
    );
  }

  const toggleTarget = (id: string) =>
    setTargetIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );

  const activeIds = activeConnections.map((connection) => connection.id);
  const allSelected = activeIds.length > 0 && activeIds.every((id) => targetIds.includes(id));

  const urlProblemFor = (value: string): string | undefined => {
    if (!value) {
      return t("errors.urlRequired");
    }
    if (value.length > URL_MAX_LENGTH) {
      return t("errors.urlTooLong");
    }
    return isHttpUrl(value) ? undefined : t("errors.urlInvalid");
  };

  const validate = (): Partial<Record<FieldName, string>> => {
    const errors: Partial<Record<FieldName, string>> = {};
    const urlProblem = urlProblemFor(url.trim());
    if (urlProblem) {
      errors.url = urlProblem;
    }
    if (promotion && !draft.trim()) {
      errors.text = t("errors.textRequired");
    }
    if (mode === "list" && !listId) {
      errors.list = t("errors.listRequired");
    }
    if (mode === "targets" && targetIds.length === 0) {
      errors.targets = t("errors.targetsRequired");
    }
    return errors;
  };

  const focusFirstInvalid = (errors: Partial<Record<FieldName, string>>) => {
    const order: [FieldName, { current: HTMLElement | null }][] = [
      ["url", urlRef],
      ["text", textRef],
      ["list", listRef],
      ["targets", targetsRef],
    ];
    order.find(([name]) => errors[name])?.[1].current?.focus();
  };

  const describeFailure = (error: unknown): SubmitProblem => {
    const code = getApiErrorStatus(error);
    if (code === 404) {
      return { message: t("errors.notFound"), plans: false };
    }
    // 501: loja sem prévia (ex.: Amazon); a API diz o motivo, "tente novamente" não resolveria.
    if (code === 400 || code === 403 || code === 501) {
      return { message: getApiErrorMessage(error, t("errors.generic")), plans: code === 403 };
    }
    if (code === 422) {
      return { message: t("errors.unprocessable"), plans: false };
    }
    if (code === 429) {
      return { message: t("errors.rateLimited"), plans: false };
    }
    if (code === undefined) {
      return { message: t("errors.network"), plans: false };
    }
    return { message: t("errors.generic"), plans: false };
  };

  const handleGenerate = async () => {
    const urlProblem = urlProblemFor(url.trim());
    setFieldErrors(urlProblem ? { url: urlProblem } : {});
    if (urlProblem) {
      urlRef.current?.focus();
      return;
    }
    setGenerating(true);
    setProblem(null);
    try {
      const generated = await generatePromotion(url.trim());
      setPromotion(generated);
      setDraft(generated.text);
    } catch (error) {
      setProblem(describeFailure(error));
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstInvalid(errors);
      return;
    }
    // Texto pronto, modelo escolhido ou nada (modelo automático).
    let content: Pick<ComposeInput, "templateId" | "text"> = {};
    if (promotion) {
      content = { text: draft.trim() };
    } else if (templateId) {
      content = { templateId };
    }
    const input: ComposeInput = {
      productUrl: url.trim(),
      ...content,
      ...(mode === "list" ? { channelListId: listId } : { targetIds }),
      ...(card ? { card, cardTheme, cardHandle: cardHandle.trim() || undefined } : {}),
    };
    setSubmitting(true);
    setProblem(null);
    try {
      setResult({ data: await composeSalesPost(input), input });
    } catch (error) {
      setProblem(describeFailure(error));
    } finally {
      setSubmitting(false);
    }
  };

  const reset = () => {
    setResult(null);
    setUrl("");
    setPromotion(null);
    setProblem(null);
    setFieldErrors({});
    setTimeout(() => urlRef.current?.focus(), 0);
  };

  const fieldProps = (name: FieldName) => ({
    "aria-invalid": fieldErrors[name] ? (true as const) : undefined,
    "aria-describedby": fieldErrors[name] ? `compose-${name}-error` : undefined,
  });
  const fieldError = (name: FieldName) =>
    fieldErrors[name] ? (
      <p id={`compose-${name}-error`} role="alert" className="text-sm text-destructive">
        {fieldErrors[name]}
      </p>
    ) : null;

  let announcement = "";
  if (submitting) {
    announcement = t("generating");
  } else if (generating) {
    announcement = t("oneClickBusy");
  }

  const noTargets = mode === "list" ? lists.length === 0 : activeConnections.length === 0;
  const disabledReason = noTargets ? t("help.noTargets") : "";

  return (
    <div className={`mx-auto space-y-6 ${result ? "max-w-5xl" : "max-w-3xl"}`}>
      <PageHeader description={t("intro")} />

      {result ? (
        <ComposePreview result={result.data} input={result.input} onReset={reset} />
      ) : (
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-6" noValidate>
          <Step number={1}>
            <div className="space-y-2">
              <Label htmlFor="compose-url">{t("urlLabel")}</Label>
              <Input
                id="compose-url"
                ref={urlRef}
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  // O texto gerado é do link anterior.
                  setPromotion(null);
                }}
                onBlur={() => {
                  const value = url.trim();
                  let urlProblem: string | undefined;
                  if (value.length > URL_MAX_LENGTH) {
                    urlProblem = t("errors.urlTooLong");
                  } else if (value && !isHttpUrl(value)) {
                    urlProblem = t("errors.urlInvalid");
                  }
                  setFieldErrors((current) => ({ ...current, url: urlProblem }));
                }}
                {...fieldProps("url")}
              />
              <p className="text-xs text-muted-foreground">{t("urlHint")}</p>
              {fieldError("url")}
              <Button
                type="button"
                variant={promotion ? "outline" : "default"}
                className="w-full sm:w-auto"
                disabled={generating || submitting}
                onClick={() => void handleGenerate()}
              >
                {generating ? t("oneClickBusy") : t("oneClick")}
              </Button>
            </div>
          </Step>

          <Step number={2}>
            {generating && (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full rounded-lg" />
                <Skeleton className="h-32 w-full rounded-lg" />
              </div>
            )}
            {!generating && promotion && (
              <div className="space-y-3">
                {promotion.product && (
                  <div className="flex items-center gap-3">
                    {safeImageUrl(promotion.product.imageUrl) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={safeImageUrl(promotion.product.imageUrl)}
                        alt={t("result.imageAlt")}
                        className="h-16 w-16 shrink-0 rounded-lg border border-border object-cover"
                      />
                    )}
                    <div className="min-w-0 text-sm">
                      <p className="break-words font-medium text-foreground">
                        {promotion.product.title}
                      </p>
                      <p className="text-muted-foreground">
                        {typeof promotion.product.price === "number"
                          ? formatPrice(promotion.product.price)
                          : t("result.noPrice")}
                      </p>
                    </div>
                  </div>
                )}
                {promotion.warnings.map((warning) => (
                  <Alert key={warning}>
                    <AlertDescription>{warning}</AlertDescription>
                  </Alert>
                ))}
                <div className="space-y-2">
                  <Label htmlFor="compose-text">{t("textLabel")}</Label>
                  <textarea
                    id="compose-text"
                    ref={textRef}
                    rows={7}
                    maxLength={TEXT_MAX_LENGTH}
                    className={TEXTAREA_CLASS}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    {...fieldProps("text")}
                  />
                  <p className="text-xs text-muted-foreground">{t("textHint")}</p>
                  {fieldError("text")}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPromotion(null)}
                >
                  {t("useTemplate")}
                </Button>
              </div>
            )}
            {!generating && !promotion && (
              <div className="space-y-2">
                <Label htmlFor="compose-template">{t("templateLabel")}</Label>
                <select
                  id="compose-template"
                  className={SELECT_CLASS}
                  value={templateId}
                  onChange={(event) => setTemplateId(event.target.value)}
                  aria-describedby="compose-template-help"
                >
                  <option value="">{t("templateAuto")}</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
                <p id="compose-template-help" className="text-xs text-muted-foreground">
                  {t("templateAutoHint")}{" "}
                  <Link href="/automations" className={LINK_CLASS}>
                    {t("empty.templatesCta")}
                  </Link>
                </p>
              </div>
            )}
            <div className="mt-4 space-y-2">
              <Label htmlFor="compose-card">{t("card.label")}</Label>
              <select
                id="compose-card"
                className={SELECT_CLASS}
                value={card}
                onChange={(event) => setCard(event.target.value as typeof card)}
              >
                <option value="">{t("card.none")}</option>
                <option value="feed">{t("card.feed")}</option>
                <option value="stories">{t("card.stories")}</option>
              </select>
              {card && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="compose-card-theme">{t("card.theme")}</Label>
                    <select
                      id="compose-card-theme"
                      className={SELECT_CLASS}
                      value={cardTheme}
                      onChange={(event) => setCardTheme(event.target.value as typeof cardTheme)}
                    >
                      <option value="light">{t("card.light")}</option>
                      <option value="dark">{t("card.dark")}</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="compose-card-handle">{t("card.handle")}</Label>
                    <Input
                      id="compose-card-handle"
                      maxLength={30}
                      value={cardHandle}
                      onChange={(event) => setCardHandle(event.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>
          </Step>

          <Step number={3}>
            <fieldset className="space-y-4">
              <legend className="text-sm font-medium text-foreground">
                {t("destinationLegend")}
              </legend>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {(["list", "targets"] as const).map((value) => (
                  <label key={value} className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="radio"
                      name="compose-mode"
                      value={value}
                      checked={mode === value}
                      onChange={() => setMode(value)}
                      className="h-4 w-4 accent-primary"
                    />
                    {value === "list" ? t("destList") : t("destTargets")}
                  </label>
                ))}
              </div>

              {mode === "list" ? (
                <div className="space-y-2">
                  <Label htmlFor="compose-list">{t("listLabel")}</Label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      id="compose-list"
                      ref={listRef}
                      className={SELECT_CLASS}
                      value={listId}
                      onChange={(event) => setListId(event.target.value)}
                      {...fieldProps("list")}
                    >
                      <option value="">{t("listPlaceholder")}</option>
                      {lists.map((list) => (
                        <option key={list.id} value={list.id}>
                          {list.name} ({t("lists.itemsCount", { count: list.items.length })})
                        </option>
                      ))}
                    </select>
                    <Button type="button" variant="outline" onClick={() => setManagerOpen(true)}>
                      {t("manageLists")}
                    </Button>
                  </div>
                  {lists.length === 0 && (
                    <p className="text-sm text-muted-foreground">{t("lists.empty")}</p>
                  )}
                  {fieldError("list")}
                </div>
              ) : (
                <div className="space-y-2">
                  <p id="compose-targets-legend" className="text-sm text-muted-foreground">
                    {t("targetsLegend")}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={activeIds.length === 0}
                    onClick={() => setTargetIds(allSelected ? [] : activeIds)}
                  >
                    {allSelected ? t("clearAll") : t("selectAll")}
                  </Button>
                  <ul aria-labelledby="compose-targets-legend" className="space-y-2">
                    {connections.map((connection, index) => (
                      <li key={connection.id}>
                        <label className="flex min-h-6 items-center gap-2 text-sm text-foreground pointer-coarse:min-h-11">
                          <input
                            type="checkbox"
                            checked={targetIds.includes(connection.id)}
                            disabled={!connection.isActive}
                            onChange={() => toggleTarget(connection.id)}
                            ref={index === 0 ? targetsRef : undefined}
                            className="h-4 w-4 accent-primary"
                            {...(index === 0 ? fieldProps("targets") : {})}
                          />
                          <span className="min-w-0 break-words">
                            {connection.label}{" "}
                            <span className="text-muted-foreground">
                              {PLATFORM_LABEL[connection.platform] ?? connection.platform}
                              {!connection.isActive && ` ${t("inactiveChannel")}`}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  {fieldError("targets")}
                </div>
              )}
            </fieldset>
          </Step>

          {problem?.plans && (
            <RuleBlock
              title={tState("publishBlockedTitle")}
              rule={problem.message}
              action={
                <Link href="/precos" className={LINK_CLASS}>
                  {t("errors.plans")}
                </Link>
              }
            />
          )}
          {problem && !problem.plans && (
            <Alert variant="destructive">
              <AlertDescription>{problem.message}</AlertDescription>
            </Alert>
          )}

          <LiveRegion>{announcement}</LiveRegion>
          <Button
            type="submit"
            variant={promotion ? "default" : "outline"}
            className="w-full sm:w-auto"
            disabled={submitting || generating || noTargets}
            aria-describedby={disabledReason ? "compose-submit-help" : undefined}
          >
            {submitting ? t("generating") : t("generate")}
          </Button>
          {disabledReason && (
            <p id="compose-submit-help" className="text-sm text-muted-foreground">
              {disabledReason}
            </p>
          )}
        </form>
      )}

      <ChannelListsManager
        open={managerOpen}
        onOpenChange={setManagerOpen}
        lists={lists}
        connections={connections}
        onListsChange={setLists}
      />
    </div>
  );
}
