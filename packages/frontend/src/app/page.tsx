import { BackToTopButton } from "@/components/home/back-to-top-button";
import { CtaSection } from "@/components/home/cta-section";
import { FaqSection } from "@/components/home/faq-section";
import { FeaturesSection } from "@/components/home/features-section";
import { HeroSection } from "@/components/home/hero-section";
import { HowItWorksSection } from "@/components/home/how-it-works-section";
import { IntegrationsSection } from "@/components/home/integrations-section";
import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="conteudo-principal" tabIndex={-1} className="focus:outline-none">
        <HeroSection />
        <FeaturesSection />
        <HowItWorksSection />
        <IntegrationsSection />
        <FaqSection />
        <CtaSection />
      </main>
      <SiteFooter />
      <BackToTopButton />
    </>
  );
}
