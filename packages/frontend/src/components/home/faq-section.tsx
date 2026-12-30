import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export const FAQ_ITEMS = [
  { key: "beginners" },
  { key: "affiliate" },
  { key: "pricing" },
  { key: "results" },
  { key: "setup" },
  { key: "channels" },
  { key: "integration" },
  { key: "automatic" },
  { key: "data" },
  { key: "supportApi" },
];

export async function FaqSection() {
  const t = await getTranslations("FAQ");

  return (
    <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-20 py-section">
      <div className="mx-auto max-w-3xl px-gutter">
        <BlurFade inView>
          <div className="mb-8 text-center">
            <h2 id="faq-heading" className="text-balance text-3xl font-semibold tracking-tight">
              {t("heading")}
            </h2>
            <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
              {t("subheading")}
            </p>
          </div>
        </BlurFade>

        <BlurFade inView delay={0.1}>
          <Accordion type="single" collapsible className="w-full space-y-4">
            {FAQ_ITEMS.map(({ key }) => (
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
