"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { PLATFORM_LABEL, type SocialPlatform } from "@/components/automations/types";
import { BrandLabel, getChannelLogo } from "@/components/ui/brand-mark";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const PLATFORMS = Object.keys(PLATFORM_LABEL) as SocialPlatform[];

/** Canais aceitos. As chaves de cada um são pedidas ao conectá-lo (Automações), com o passo a passo do canal. */
export function ChannelsCredentialsCard() {
  const t = useTranslations("Credentials");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t("channelsTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t("channelsHint")}</p>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {PLATFORMS.map((platform) => (
            <li key={platform}>
              <BrandLabel name={PLATFORM_LABEL[platform]} src={getChannelLogo(platform)} />
            </li>
          ))}
        </ul>
        <Link href="/automations" className={buttonVariants({ variant: "outline" })}>
          {t("connectChannel")}
        </Link>
      </CardContent>
    </Card>
  );
}
