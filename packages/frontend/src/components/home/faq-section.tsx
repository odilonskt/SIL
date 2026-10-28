import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const FAQ_ITEMS = [
  { key: "pricing" },
  { key: "setup" },
  { key: "support" },
  { key: "data" },
  { key: "api" },
  { key: "integration" },
];

export async function FaqSection() {
  const t = await getTranslations("FAQ");

  return (
    <section className="border-t border-border/50 py-section">
      <div className="mx-auto max-w-3xl px-gutter">
        <BlurFade inView>
          <div className="mb-8 text-center">
            <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              {t("heading")}
            </h2>
            <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
              {t("subheading")}
            </p>
          </div>
        </BlurFade>

        <BlurFade inView delay={0.1}>
          <Accordion type="single" collapsible className="w-full space-y-6">
            {FAQ_ITEMS.map(({ key }, index) => (
              <AccordionItem
                key={key}
                value={key}
                className="rounded-lg border border-border px-card"
              >
                <AccordionTrigger className="py-4 text-start font-semibold hover:no-underline">
                  {t(`${key}.question`)}
                </AccordionTrigger>
                <AccordionContent className="max-w-prose pb-4 text-muted-foreground">
                  {t(`${key}.answer`)}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </BlurFade>
      </div>
    </section>
  );
}
