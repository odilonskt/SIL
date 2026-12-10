import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

export const ZAPI_STEP_IDS = {
  consent: "passo-termo",
  pairing: "passo-qr",
  groups: "passo-grupo",
  connected: "grupos-conectados",
} as const;

interface ZapiStepNavProps {
  consentAccepted: boolean;
  paired: boolean;
  hasConnections: boolean;
}

/** Os 3 passos para pôr o bot num grupo, com o que já foi feito e atalho que rola até cada cartão. */
export function ZapiStepNav({
  consentAccepted,
  paired,
  hasConnections,
}: Readonly<ZapiStepNavProps>) {
  const steps = [
    { id: ZAPI_STEP_IDS.consent, label: "Aceitar o termo", done: consentAccepted },
    { id: ZAPI_STEP_IDS.pairing, label: "Ler o QR Code", done: paired || hasConnections },
    { id: ZAPI_STEP_IDS.groups, label: "Escolher o grupo", done: hasConnections },
    { id: ZAPI_STEP_IDS.connected, label: "Grupos conectados", done: false },
  ];
  // O primeiro passo ainda não feito é o "próximo": fica destacado para o usuário saber onde está.
  const nextId = steps.find((step) => !step.done)?.id;

  return (
    <nav
      aria-label="Passos para conectar um grupo"
      className="sticky top-0 z-10 -mx-gutter bg-background/95 px-gutter py-2 backdrop-blur"
    >
      <ol className="flex gap-2 overflow-x-auto">
        {steps.map((step, index) => (
          <li key={step.id} className="shrink-0">
            <a
              href={`#${step.id}`}
              aria-current={step.id === nextId ? "step" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                step.id === nextId
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-muted/50"
              )}
            >
              <span
                aria-hidden="true"
                className="flex size-5 items-center justify-center rounded-full border border-current text-xs"
              >
                {step.done ? <Check className="size-3" /> : index + 1}
              </span>
              {step.label}
              {step.done && <span className="sr-only"> (feito)</span>}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
