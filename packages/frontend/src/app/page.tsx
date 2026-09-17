import { BackToTopButton } from "@/components/home/back-to-top-button";
import { HeroSection } from "@/components/home/hero-section";
import { HowItWorksSection } from "@/components/home/how-it-works-section";
import { IntegrationsSection } from "@/components/home/integrations-section";
import { SiteHeader } from "@/components/home/site-header";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <HeroSection />
        <HowItWorksSection />
        <IntegrationsSection />
      </main>
      <BackToTopButton />
    </>
  );
}
