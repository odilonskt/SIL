import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { BackToTopButton } from "@/components/home/back-to-top-button";
import { CtaSection } from "@/components/home/cta-section";
import { FaqSection } from "@/components/home/faq-section";
import { FeaturesSection } from "@/components/home/features-section";
import { HeroSection } from "@/components/home/hero-section";
import { HomeJsonLd } from "@/components/home/home-json-ld";
import { HowItWorks } from "@/components/home/how-it-works";
import { IntegrationsSection } from "@/components/home/integrations-section";
import { PlansSection } from "@/components/home/plans-section";
import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { StickyCta } from "@/components/home/sticky-cta";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  const nav = await getTranslations("Nav");
  return (
    <>
      <HomeJsonLd />
      <SiteHeader />
      <main id="conteudo-principal" tabIndex={-1} className="focus:outline-none">
        <HeroSection />
        <HowItWorks />
        <FeaturesSection />
        <IntegrationsSection />
        <PlansSection />
        <FaqSection />
        <CtaSection />
      </main>
      <SiteFooter />
      <StickyCta label={nav("ctaPrimary")} />
      <BackToTopButton />
    </>
  );
}
