import type { Metadata } from "next";
import { getLocale } from "next-intl/server";

import { BackToTopButton } from "@/components/home/back-to-top-button";
import { CtaSection } from "@/components/home/cta-section";
import { FaqSection } from "@/components/home/faq-section";
import { FeaturesSection } from "@/components/home/features-section";
import { HeroSection } from "@/components/home/hero-section";
import { HomeJsonLd } from "@/components/home/home-json-ld";
import { IntegrationsSection } from "@/components/home/integrations-section";
import { PlansSection } from "@/components/home/plans-section";
import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import type { Locale } from "@/i18n/config";
import { localizedAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as Locale;
  return { alternates: localizedAlternates("/", locale) };
}

export default function Home() {
  return (
    <>
      <HomeJsonLd />
      <SiteHeader />
      <main id="conteudo-principal" tabIndex={-1} className="focus:outline-none">
        <HeroSection />
        <FeaturesSection />
        <IntegrationsSection />
        <PlansSection />
        <FaqSection />
        <CtaSection />
      </main>
      <SiteFooter />
      <BackToTopButton />
    </>
  );
}
