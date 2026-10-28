import { BackToTopButton } from "@/components/home/back-to-top-button";
import { BenefitsSection } from "@/components/home/benefits-section";
import { CtaSection } from "@/components/home/cta-section";
import { FaqSection } from "@/components/home/faq-section";
import { FeaturesSection } from "@/components/home/features-section";
import { GettingStartedSection } from "@/components/home/getting-started-section";
import { HeroSection } from "@/components/home/hero-section";
import { HowItWorksSection } from "@/components/home/how-it-works-section";
import { IntegrationsSection } from "@/components/home/integrations-section";
import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { StatsSection } from "@/components/home/stats-section";
import { TestimonialsSection } from "@/components/home/testimonials-section";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="conteudo-principal" tabIndex={-1} className="focus:outline-none">
        <HeroSection />
        <BenefitsSection />
        <StatsSection />
        <CtaSection />
        <FeaturesSection />
        <GettingStartedSection />
        <TestimonialsSection />
        <HowItWorksSection />
        <IntegrationsSection />
        <FaqSection />
      </main>
      <SiteFooter />
      <BackToTopButton />
    </>
  );
}
