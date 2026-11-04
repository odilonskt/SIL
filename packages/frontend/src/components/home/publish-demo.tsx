"use client";

import { useState } from "react";

import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LiveRegion } from "@/components/ui/live-region";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

import { DEMO_OFFERS } from "./demo-offers";

const DESTINATIONS = ["telegram", "discord"] as const;
const TIMES = ["now", "evening", "tomorrow"] as const;
// Link fictício: o campo é só ilustrativo, nada é enviado nem validado (sem rede, sem SSRF).
const EXAMPLE_LINK = "https://exemplo.invalid/produto-de-exemplo";
const OFFER = DEMO_OFFERS[0];

/** Demo estática de 3 passos: não faz nenhuma requisição. */
export function PublishDemo() {
  const t = useTranslations("Features.demo");
  const hero = useTranslations("Hero");
  const [generated, setGenerated] = useState(false);
  const [destination, setDestination] = useState<(typeof DESTINATIONS)[number]>("telegram");
  const [time, setTime] = useState<(typeof TIMES)[number]>("now");
  const [announcement, setAnnouncement] = useState("");

  const name = hero(`offers.${OFFER.id}`);
  const describe = (d: string, h: string) =>
    t("scheduled", { destination: t(`destinations.${d}`), time: t(`times.${h}`) });

  return (
    <Card className="flex flex-col gap-4 p-card">
      <div>
        <h3 className="font-semibold tracking-tight">{t("title")}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{t("note")}</p>
      </div>

      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setGenerated(true);
          setAnnouncement(t("generated", { name }));
        }}
      >
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor="demo-link">{t("step1")}</Label>
          <Input id="demo-link" defaultValue={EXAMPLE_LINK} className="min-h-11" />
        </div>
        <Button type="submit" className="min-h-11">
          {t("generate")}
        </Button>
      </form>

      {generated && (
        <>
          <div
            role="group"
            aria-label={hero("offerAria", { name })}
            className="flex items-center gap-3 rounded-lg border p-3"
          >
            <Image src={OFFER.image} alt="" width={56} height={56} className="rounded-md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{name}</p>
              <p className="text-sm text-muted-foreground">{hero("offerStore")}</p>
            </div>
            <span className="rounded-md bg-muted px-2 py-1 text-sm">{hero("exampleBadge")}</span>
          </div>

          <p className="text-sm font-medium">{t("step3")}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Tabs
              value={destination}
              onValueChange={(v) => {
                const d = v as typeof destination;
                setDestination(d);
                setAnnouncement(describe(d, time));
              }}
            >
              <TabsList aria-label={t("destinationLabel")} className="h-auto flex-wrap">
                {DESTINATIONS.map((d) => (
                  <TabsTrigger key={d} value={d} className="min-h-11">
                    {t(`destinations.${d}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Tabs
              value={time}
              onValueChange={(v) => {
                const h = v as typeof time;
                setTime(h);
                setAnnouncement(describe(destination, h));
              }}
            >
              <TabsList aria-label={t("timeLabel")} className="h-auto flex-wrap">
                {TIMES.map((h) => (
                  <TabsTrigger key={h} value={h} className="min-h-11">
                    {t(`times.${h}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          <p className="text-sm text-muted-foreground">{describe(destination, time)}</p>
          <Link
            href="/register"
            className={cn(buttonVariants(), "min-h-11 w-full sm:w-auto sm:self-start")}
          >
            {t("cta")}
          </Link>
        </>
      )}
      <LiveRegion>{announcement}</LiveRegion>
    </Card>
  );
}
