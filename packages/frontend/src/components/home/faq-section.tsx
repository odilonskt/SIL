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
    <section className="border-t border-border/50 py-16 sm:py-24">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <BlurFade inView>
          <div className="mb-12 text-center">
            <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              {t("heading")}
            </h2>
            <p className="mt-3 text-lg text-muted-foreground">{t("subheading")}</p>
          </div>
        </BlurFade>

        <BlurFade inView delay={0.1}>
          <Accordion type="single" collapsible className="w-full space-y-3">
            {FAQ_ITEMS.map(({ key }, index) => (
              <AccordionItem
                key={key}
                value={key}
                className="rounded-lg border border-border px-4"
              >
                <AccordionTrigger className="py-4 font-semibold hover:no-underline">
                  {t(`${key}.question`)}
                </AccordionTrigger>
                <AccordionContent className="pb-4 text-muted-foreground">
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
