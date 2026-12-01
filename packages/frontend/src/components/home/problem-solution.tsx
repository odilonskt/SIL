import { Check, Minus } from "lucide-react";
import { useTranslations } from "next-intl";

import { interactiveCard } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// Sem números, prazos nem depoimentos: o contraste é só de fluxo (spec landing-faq-problem-solution).
// Síncrono de propósito: é filho de FeaturesSection, e filho async não resolve nos testes de página.
export function ProblemSolution() {
  const t = useTranslations("ProblemSolution");
  const columns = [
    { title: t("manualTitle"), items: [t("manual1"), t("manual2"), t("manual3")], Icon: Minus },
    { title: t("autoTitle"), items: [t("auto1"), t("auto2"), t("auto3")], Icon: Check },
  ];

  return (
    <div className="mx-auto mb-8 max-w-3xl">
      <h3 className="mb-6 text-center text-lg font-semibold">{t("heading")}</h3>
      <div className="grid gap-6 sm:grid-cols-2">
        {columns.map(({ title, items, Icon }) => (
          <div
            key={title}
            className={cn("reveal rounded-card border border-border bg-card p-card", interactiveCard)}
          >
            <p className="mb-4 text-lg font-semibold">{title}</p>
            <ul className="space-y-3 text-sm text-muted-foreground">
              {items.map((item) => (
                <li key={item} className="flex items-start gap-3">
                  <Icon className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
