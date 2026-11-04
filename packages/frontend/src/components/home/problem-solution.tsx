import { useTranslations } from "next-intl";

// Sem números, prazos nem depoimentos: o contraste é só de fluxo (spec landing-faq-problem-solution).
// Síncrono de propósito: é filho de FeaturesSection, e filho async não resolve nos testes de página.
export function ProblemSolution() {
  const t = useTranslations("ProblemSolution");
  const columns = [
    { title: t("manualTitle"), items: [t("manual1"), t("manual2"), t("manual3")] },
    { title: t("autoTitle"), items: [t("auto1"), t("auto2"), t("auto3")] },
  ];

  return (
    <div className="mx-auto mb-8 max-w-3xl">
      <h3 className="mb-4 text-center text-lg font-semibold">{t("heading")}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {columns.map((col) => (
          <div key={col.title} className="rounded-lg border border-border p-4">
            <p className="mb-2 font-semibold">{col.title}</p>
            <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
              {col.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
