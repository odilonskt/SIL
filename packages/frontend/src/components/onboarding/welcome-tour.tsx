"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import {
  BarChart3,
  LayoutDashboard,
  Link2,
  LifeBuoy,
  Sparkles,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type TourStep = "welcome" | "menu" | "link" | "publish" | "results";

const STEPS: readonly { key: TourStep; icon: LucideIcon }[] = [
  { key: "welcome", icon: Sparkles },
  { key: "menu", icon: LayoutDashboard },
  { key: "link", icon: Link2 },
  { key: "publish", icon: Workflow },
  { key: "results", icon: BarChart3 },
];

/** Conta criada há até este número de dias ainda vê o tour sozinha; contas antigas só pelo botão "Rever". */
export const NEW_ACCOUNT_DAYS = 14;
/** Evento que reabre o tour (ex.: botão nos primeiros passos). */
export const OPEN_TOUR_EVENT = "sil:open-tour";

type Outcome = "done" | "skipped";

export function tourStorageKey(userId: string): string {
  return `sil:tour:${userId}`;
}

function readOutcome(userId: string): Outcome | null {
  try {
    const value = window.localStorage.getItem(tourStorageKey(userId));
    return value === "done" || value === "skipped" ? value : null;
  } catch {
    return null;
  }
}

function saveOutcome(userId: string, outcome: Outcome) {
  try {
    window.localStorage.setItem(tourStorageKey(userId), outcome);
  } catch {
    // Sem storage (modo privado, cota): o tour pode voltar a aparecer; nada se perde.
  }
}

export function isNewAccount(createdAt: string | undefined, now: number = Date.now()): boolean {
  if (!createdAt) {
    return false;
  }
  const created = Date.parse(createdAt);
  return Number.isFinite(created) && now - created <= NEW_ACCOUNT_DAYS * 24 * 60 * 60 * 1000;
}

/** Pede ao tour (montado no painel) para abrir de novo. */
export function openWelcomeTour() {
  window.dispatchEvent(new Event(OPEN_TOUR_EVENT));
}

/**
 * Apresentação do SIL no primeiro acesso depois de criar a conta: 5 passos curtos sobre como a aplicação
 * funciona. "Pular tutorial" aparece em todos os passos; fechar (Esc, X, fora) também conta como pular.
 * A escolha fica no navegador, por pessoa. Nada aqui promete venda ou comissão.
 */
function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function WelcomeTour() {
  const t = useTranslations("WelcomeTour");
  const { user } = useAuth();
  const userId = user?.id;
  const createdAt = user?.createdAt;
  const [index, setIndex] = useState(0);
  // null = segue a regra automática; true/false = a pessoa abriu de novo ou já fechou nesta sessão.
  const [override, setOverride] = useState<boolean | null>(null);

  // Lido do navegador sem setState em efeito; no servidor nunca abre (sem descompasso de hidratação).
  const autoOpen = useSyncExternalStore(
    subscribeStorage,
    () => Boolean(userId) && isNewAccount(createdAt) && readOutcome(userId as string) === null,
    () => false
  );
  const open = override ?? autoOpen;

  useEffect(() => {
    const reopen = () => {
      setIndex(0);
      setOverride(true);
    };
    window.addEventListener(OPEN_TOUR_EVENT, reopen);
    return () => window.removeEventListener(OPEN_TOUR_EVENT, reopen);
  }, []);

  const finish = useCallback(
    (outcome: Outcome) => {
      if (userId) {
        saveOutcome(userId, outcome);
      }
      setOverride(false);
      setIndex(0);
    },
    [userId]
  );

  if (!userId) {
    return null;
  }

  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;
  const Icon = step.icon;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          finish("skipped");
        }
      }}
    >
      <DialogContent closeLabel={t("close")} className="sm:max-w-md">
        <DialogHeader className="items-center gap-3 text-center sm:items-start sm:text-start">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-foreground">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-xs font-medium text-muted-foreground">
            {t("progress", { current: index + 1, total: STEPS.length })}
          </p>
          <DialogTitle className="text-xl leading-tight">
            {t(`steps.${step.key}.title`)}
          </DialogTitle>
          <DialogDescription className="text-base leading-relaxed">
            {t(`steps.${step.key}.body`)}
          </DialogDescription>
        </DialogHeader>

        <ol className="flex justify-center gap-2 sm:justify-start" aria-hidden="true">
          {STEPS.map((s, i) => (
            <li
              key={s.key}
              className={cn(
                "h-1.5 rounded-full transition-all duration-200 motion-reduce:transition-none",
                i === index ? "w-6 bg-primary" : "w-1.5 bg-muted-foreground/30"
              )}
            />
          ))}
        </ol>

        <DialogFooter className="gap-2 sm:items-center sm:justify-between sm:space-x-0">
          <Button type="button" variant="ghost" onClick={() => finish("skipped")}>
            {t("skip")}
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            {index > 0 ? (
              <Button type="button" variant="outline" onClick={() => setIndex((i) => i - 1)}>
                {t("back")}
              </Button>
            ) : null}
            <Button
              type="button"
              onClick={() => (isLast ? finish("done") : setIndex((i) => i + 1))}
            >
              {isLast ? t("start") : t("next")}
            </Button>
          </div>
        </DialogFooter>

        {isLast ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LifeBuoy className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("helpHint")}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
