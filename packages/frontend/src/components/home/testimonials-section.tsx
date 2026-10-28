import { Star } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import { Marquee } from "@/components/magicui/marquee";

const TESTIMONIALS = [
  { key: "user1" },
  { key: "user2" },
  { key: "user3" },
  { key: "user4" },
  { key: "user5" },
  { key: "user6" },
];

function TestimonialCard({
  text,
  author,
  role,
}: Readonly<{ text: string; author: string; role: string }>) {
  return (
    <div className="flex w-80 flex-col gap-4 rounded-2xl border border-border bg-card p-card shadow-sm">
      <div className="flex gap-1">
        {Array.from({ length: 5 }, (_, i) => (
          <Star key={i} className="h-4 w-4 fill-primary text-primary" />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{text}</p>
      <div className="pt-2">
        <p className="font-semibold text-sm">{author}</p>
        <p className="text-xs text-muted-foreground">{role}</p>
      </div>
    </div>
  );
}

export async function TestimonialsSection() {
  const t = await getTranslations("Testimonials");

  const testimonials = TESTIMONIALS.map(({ key }) => ({
    text: t(`${key}.text`),
    author: t(`${key}.author`),
    role: t(`${key}.role`),
  }));

  return (
    <section className="border-t border-border/50 py-section">
      <div className="mx-auto max-w-6xl px-gutter">
        <BlurFade inView>
          <div className="mx-auto mb-8 max-w-2xl text-center">
            <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              {t("heading")}
            </h2>
            <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
              {t("subheading")}
            </p>
          </div>
        </BlurFade>

        <BlurFade inView delay={0.1} className="marquee-fade">
          <Marquee pauseOnHover className="[--duration:50s]">
            {testimonials.map((testimonial, i) => (
              <TestimonialCard
                key={i}
                text={testimonial.text}
                author={testimonial.author}
                role={testimonial.role}
              />
            ))}
          </Marquee>
        </BlurFade>
      </div>
    </section>
  );
}
