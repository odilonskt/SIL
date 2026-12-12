import { MARKETPLACE_LABEL } from "@/components/affiliate-links/types";
import { PLATFORM_LABEL } from "@/components/automations/types";
import { BrandLabel, BrandMark } from "@/components/ui/brand-mark";

import { channelLogoSrc, marketplaceLogoSrc } from "./brand-logos";

type LogoSize = 16 | 24 | 32 | 48;

interface PlatformLogoProps {
  readonly size?: LogoSize;
  /** Escreve o nome ao lado do logo. Sem ele, o logo é anunciado com o nome ao leitor de tela. */
  readonly withName?: boolean;
  /** Versão monocromática e apagada (item desabilitado ou pausado). */
  readonly muted?: boolean;
  /** Sem `withName`, mas com o nome já escrito em outro texto ao lado: o logo fica fora do leitor de tela. */
  readonly decorative?: boolean;
  /** Nome a mostrar, quando a tela usa um rótulo próprio (ex.: "Instagram" em vez de "Instagram (Meta)"). */
  readonly label?: string;
}

function PlatformLogo({
  name,
  src,
  size = 24,
  withName = false,
  muted = false,
  decorative = false,
}: Readonly<Omit<PlatformLogoProps, "label"> & { name: string; src: string | null }>) {
  return withName ? (
    <BrandLabel name={name} src={src} size={size} muted={muted} />
  ) : (
    <BrandMark name={name} src={src} size={size} muted={muted} decorative={decorative} />
  );
}

/** Nome dos canais que não estão em `PLATFORM_LABEL` (ver `ChannelLogoKey`). */
const CHANNEL_LABEL: Readonly<Record<string, string>> = {
  ...PLATFORM_LABEL,
  SAAS_FEED: "Feed do SaaS",
};

function labelOf(labels: Readonly<Record<string, string>>, value: string): string {
  return Object.hasOwn(labels, value) ? labels[value] : value;
}

/** Logo da loja, ponto único de uso nas telas. Aceita o valor cru da API (ex.: `"SHOPEE"`). */
export function MarketplaceLogo({
  marketplace,
  label,
  ...props
}: Readonly<PlatformLogoProps & { marketplace: string }>) {
  return (
    <PlatformLogo
      name={label ?? labelOf(MARKETPLACE_LABEL, marketplace)}
      src={marketplaceLogoSrc(marketplace)}
      {...props}
    />
  );
}

/** Logo do canal (Telegram, Discord, WhatsApp...), ponto único de uso nas telas. */
export function ChannelLogo({
  platform,
  label,
  ...props
}: Readonly<PlatformLogoProps & { platform: string }>) {
  return (
    <PlatformLogo
      name={label ?? labelOf(CHANNEL_LABEL, platform)}
      src={channelLogoSrc(platform)}
      {...props}
    />
  );
}
