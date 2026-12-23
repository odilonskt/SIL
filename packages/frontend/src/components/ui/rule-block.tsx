import * as React from "react";

import { Ban } from "lucide-react";

import { Alert } from "@/components/ui/alert";

/**
 * Ação bloqueada: o que foi bloqueado, qual regra e quando tentar de novo. Todo o texto vem de quem chama
 * (backend/i18n); nada é calculado aqui. Anuncia como `alert`; para um bloqueio já presente ao abrir a
 * tela, passe `role="status"`.
 */
export function RuleBlock({
  title,
  rule,
  retry,
  action,
  ...props
}: Readonly<
  Omit<React.ComponentProps<typeof Alert>, "title" | "variant" | "children"> & {
    title: React.ReactNode;
    rule: React.ReactNode;
    retry?: React.ReactNode;
    action?: React.ReactNode;
  }
>) {
  return (
    <Alert variant="warning" {...props}>
      <Ban aria-hidden="true" className="size-4" />
      <div className="space-y-1">
        <p className="font-medium leading-snug">{title}</p>
        <p>{rule}</p>
        {retry && <p className="text-muted-foreground">{retry}</p>}
        {action && <div className="pt-2 *:w-full sm:*:w-auto">{action}</div>}
      </div>
    </Alert>
  );
}
