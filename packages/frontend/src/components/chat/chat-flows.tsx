"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  FUNNEL_STAGES,
  type ChatAccess,
  type ChatFunnel,
  type ChatPromo,
  type PromoResult,
} from "@/lib/chat/contract";
import { cn } from "@/lib/utils";

const CARD = "space-y-3 rounded-lg border border-border bg-card p-3 text-sm";

/** #889: contagem por etapa (só número real), próximo passo e estado vazio que ensina o primeiro passo. */
export function FunnelCard({
  funnel,
  onNext,
}: Readonly<{ funnel: ChatFunnel; onNext: (text: string) => void }>) {
  const t = useTranslations("Chat");
  const counts = new Map(funnel.stages.map((s) => [s.stage, s.count]));
  const empty = funnel.stages.every((s) => !s.count);
  const next = funnel.next;
  const nextPrompt = next ? nextPromptFor(next.tool) : undefined;
  return (
    <section aria-label={t("funnelTitle")} className={CARD}>
      <p className="font-medium text-foreground">{t("funnelTitle")}</p>
      {empty ? (
        <p className="text-xs text-muted-foreground">{t("funnelEmpty")}</p>
      ) : (
        <ol className="space-y-1 text-xs">
          {FUNNEL_STAGES.map((stage) => {
            const count = counts.get(stage);
            return (
              <li key={stage} className="flex justify-between gap-2">
                <span className="text-muted-foreground">{t(`funnelStage.${stage}`)}</span>
                <span className="font-medium text-foreground">
                  {typeof count === "number" ? count : t("funnelNoData")}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <p className="text-xs text-muted-foreground">{t("funnelNote")}</p>
      {next && nextPrompt && (
        <Button size="sm" className="h-11 sm:h-9" onClick={() => onNext(t(nextPrompt))}>
          {empty ? t("funnelFirst") : t(`tool.${next.tool}`)}
        </Button>
      )}
    </section>
  );
}

type PromoState = "editing" | "sending" | "done" | "cancelled";
type Publish = (
  id: string,
  d: string[],
  m: "now" | "schedule",
  text: string
) => Promise<PromoResult[]>;

/** #893: roteiro "Divulgar". Nada sai sem clicar; cada destino mostra o seu resultado. */
export function PromoCard({ promo, publish }: Readonly<{ promo: ChatPromo; publish?: Publish }>) {
  const t = useTranslations("Chat");
  const [text, setText] = useState(promo.text);
  const [picked, setPicked] = useState<string[]>([]);
  const [state, setState] = useState<PromoState>("editing");
  const [results, setResults] = useState<PromoResult[]>([]);
  const [failed, setFailed] = useState(false);

  const go = async (mode: "now" | "schedule", ids: string[]) => {
    if (!publish || ids.length === 0 || text.trim() === "") {
      return;
    }
    setState("sending");
    setFailed(false);
    try {
      const out = await publish(promo.id, ids, mode, text.trim());
      setResults((prev) => [...prev.filter((r) => !ids.includes(r.destinationId)), ...out]);
      setState("done");
    } catch {
      setFailed(true);
      setState("editing");
    }
  };
  const failedIds = results.filter((r) => r.status === "failed").map((r) => r.destinationId);
  const name = (id: string) => promo.destinations.find((d) => d.id === id)?.name ?? id;
  const cannotSend = picked.length === 0 || text.trim() === "" || state === "sending" || !publish;

  if (state === "cancelled") {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        {t("promoCancelled")}
      </p>
    );
  }
  return (
    <section aria-label={t("promoTitle")} className={CARD}>
      <p className="font-medium text-foreground">{t("promoTitle")}</p>
      {state === "done" ? (
        <>
          <ul className="space-y-1 text-xs" aria-label={t("promoResultTitle")}>
            {results.map((r) => (
              <li key={r.destinationId} className="flex flex-wrap gap-x-2">
                <span className="text-foreground">{name(r.destinationId)}:</span>
                <span
                  className={r.status === "failed" ? "text-destructive" : "text-muted-foreground"}
                >
                  {t(`promoStatus.${r.status}`)}
                </span>
              </li>
            ))}
          </ul>
          {failedIds.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-11 sm:h-9"
              onClick={() => void go("now", failedIds)}
            >
              {t("promoRetryFailed")}
            </Button>
          )}
        </>
      ) : (
        <>
          <label className="block min-w-0 space-y-1 text-xs text-muted-foreground">
            {t("promoScript")}
            <textarea
              value={text}
              rows={3}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          <fieldset className="space-y-2">
            <legend className="text-xs text-muted-foreground">{t("promoDestinations")}</legend>
            {promo.destinations.map((d) => (
              <label key={d.id} className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4"
                  checked={picked.includes(d.id)}
                  onChange={(e) =>
                    setPicked((p) =>
                      e.target.checked ? [...p, d.id] : p.filter((x) => x !== d.id)
                    )
                  }
                />
                <span className="min-w-0">
                  <span className="block break-words text-foreground">{d.name}</span>
                  <span className="block break-words text-muted-foreground">
                    {t("promoPreview")}: {d.preview}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          {failed && (
            <p role="alert" className="text-xs text-destructive">
              {t("promoFailed")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="h-11 sm:h-9"
              disabled={cannotSend}
              onClick={() => void go("now", picked)}
            >
              {t("promoSendNow")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-11 sm:h-9"
              disabled={cannotSend}
              onClick={() => void go("schedule", picked)}
            >
              {t("promoSchedule")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-11 sm:h-9"
              onClick={() => setState("cancelled")}
            >
              {t("cancel")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

/** Só as ferramentas que são próximo passo do funil têm roteiro; as de leitura (ofertas, listas) ficam de fora. */
const NEXT_PROMPT = {
  pesquisar_produto: "script.search.prompt",
  tendencias_mercado: "script.trends.prompt",
  gerar_anuncio: "script.ad.prompt",
  abrir_no_canvas: "script.ad.prompt",
  agendar_post: "script.promote.prompt",
} as const;

function nextPromptFor(tool: string): (typeof NEXT_PROMPT)[keyof typeof NEXT_PROMPT] | undefined {
  return tool in NEXT_PROMPT ? NEXT_PROMPT[tool as keyof typeof NEXT_PROMPT] : undefined;
}

export const SCRIPTS = ["search", "trends", "ad", "promote"] as const;
type Script = (typeof SCRIPTS)[number];
const STEPS_PER_SCRIPT = 3;

/** #907: tela inicial com os roteiros; cada um guia "passo X de N" com sair e voltar. */
export function ScriptsHome({
  access,
  disabled,
  onStart,
}: Readonly<{ access: ChatAccess | null; disabled: boolean; onStart: (text: string) => void }>) {
  const t = useTranslations("Chat");
  const [active, setActive] = useState<{ script: Script; step: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Leitor de tela e teclado seguem o conteúdo: o foco vai ao título a cada troca de passo.
  useEffect(() => {
    if (active) {
      heading.current?.focus();
    }
  }, [active]);
  if (active) {
    const { script, step } = active;
    const last = step === STEPS_PER_SCRIPT - 1;
    const n = step + 1;
    return (
      <section aria-label={t(`script.${script}.name`)} className={CARD}>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {t("stepOf", { current: n, total: STEPS_PER_SCRIPT })}
        </p>
        <h3 ref={heading} tabIndex={-1} className="font-medium text-foreground outline-none">
          {t(`scriptStep${n}Title`)}
        </h3>
        <p className="text-xs text-muted-foreground">{t(`scriptStep${n}Body`)}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" className="h-11 sm:h-9" onClick={() => setActive(null)}>
            {t("scriptExit")}
          </Button>
          {step > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-11 sm:h-9"
              onClick={() => setActive({ script, step: step - 1 })}
            >
              {t("scriptBack")}
            </Button>
          )}
          <Button
            size="sm"
            className="h-11 sm:h-9"
            disabled={last && disabled}
            onClick={() =>
              last ? onStart(t(`script.${script}.prompt`)) : setActive({ script, step: step + 1 })
            }
          >
            {t(last ? "scriptStart" : "scriptNext")}
          </Button>
        </div>
      </section>
    );
  }
  const blocked = new Set(access?.blockedScripts ?? []);
  return (
    <ul className="space-y-2">
      {SCRIPTS.map((k) =>
        blocked.has(k) ? (
          <li key={k} className="space-y-2 rounded-lg border border-border bg-muted p-3 text-sm">
            <p className="font-medium text-foreground">{t(`script.${k}.name`)}</p>
            <p className="text-xs text-muted-foreground">{t("scriptNoAccess")}</p>
            {access && (
              <Link
                href={access.upgrade.href}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11 sm:h-9")}
              >
                {t("viewPlans")}
              </Link>
            )}
          </li>
        ) : (
          <li key={k}>
            <Button
              variant="outline"
              className="h-auto w-full flex-col items-start whitespace-normal py-3 text-start"
              disabled={disabled}
              onClick={() => setActive({ script: k, step: 0 })}
            >
              <span className="font-medium">{t(`script.${k}.name`)}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {t(`script.${k}.about`)}
              </span>
            </Button>
          </li>
        )
      )}
    </ul>
  );
}
