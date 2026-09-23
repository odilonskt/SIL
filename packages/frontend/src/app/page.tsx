import { BackToTopButton } from "@/components/home/back-to-top-button";
import { BenefitsSection } from "@/components/home/benefits-section";
import { CtaSection } from "@/components/home/cta-section";
import { FeaturesSection } from "@/components/home/features-section";
import { HeroSection } from "@/components/home/hero-section";
import { HowItWorksSection } from "@/components/home/how-it-works-section";
import { IntegrationsSection } from "@/components/home/integrations-section";
import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { StatsSection } from "@/components/home/stats-section";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <HeroSection />
        <BenefitsSection />
        <StatsSection />
        <CtaSection />
        <FeaturesSection />
        <HowItWorksSection />
        <IntegrationsSection />
      </main>
      <SiteFooter />
      <BackToTopButton />
    </>
  );
}
