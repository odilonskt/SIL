"use client";

import { CalendarClock, BarChart3, Lock, Send, Store, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { AnimatedIcon } from "@/components/ui/animated-icon";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { PublishDemo } from "./publish-demo";

const OTHER_FEATURES = ["multiMarketplace", "automation", "tracking", "privacy"] as const;
const FEATURE_ICONS: Record<(typeof OTHER_FEATURES)[number] | "single", LucideIcon> = {
  single: Send,
  multiMarketplace: Store,
  automation: CalendarClock,
  tracking: BarChart3,
  privacy: Lock,
};

export function FeaturesTabs() {
  const t = useTranslations("Features");

  return (
    <Tabs defaultValue="single" className="flex flex-col items-center gap-4">
      <TabsList className="h-auto flex-wrap justify-center">
        <TabsTrigger value="single" className="min-h-11 gap-2">
          <AnimatedIcon icon={FEATURE_ICONS.single} />
          {t("single.title")}
        </TabsTrigger>
        {OTHER_FEATURES.map((key) => (
          <TabsTrigger key={key} value={key} className="min-h-11 gap-2">
            <AnimatedIcon icon={FEATURE_ICONS[key]} />
            {t(`${key}.title`)}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="single" className="w-full max-w-2xl">
        <p className="mb-4 text-center text-muted-foreground">{t("single.description")}</p>
        <PublishDemo />
      </TabsContent>
      {OTHER_FEATURES.map((key) => (
        <TabsContent key={key} value={key} className="w-full max-w-2xl">
          <Card className="neu-panel p-card">
            <h3 className="font-semibold tracking-tight">{t(`${key}.title`)}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{t(`${key}.description`)}</p>
          </Card>
        </TabsContent>
      ))}
    </Tabs>
  );
}
