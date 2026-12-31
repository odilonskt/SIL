import {
  Gamepad2,
  Megaphone,
  MessageCircle,
  Send,
  Smartphone,
  type LucideIcon,
} from "lucide-react";

import type { SocialPlatform } from "@/components/automations/types";

/** Um tipo de bot que o usuário pode conectar ou usar. Fonte única para a hub e as páginas de canal. */
export interface BotChannel {
  readonly key: string;
  readonly title: string;
  /** Frase curta em linguagem simples: o que esse bot faz. */
  readonly description: string;
  readonly href: string;
  readonly icon: LucideIcon;
  /** Plataforma em /automation/connections; ausente = o canal não usa essa lista (WhatsApp em grupos usa /zapi). */
  readonly platform?: SocialPlatform;
  readonly usesZapi?: boolean;
}

export const BOT_CHANNELS: readonly BotChannel[] = [
  {
    key: "telegram",
    title: "Telegram",
    description: "Publique em canais e grupos do Telegram com o bot do SIL.",
    href: "/bots/telegram",
    icon: Send,
    platform: "TELEGRAM",
  },
  {
    key: "discord",
    title: "Discord",
    description: "Publique em canais de servidores Discord com o bot do SIL.",
    href: "/bots/discord",
    icon: Gamepad2,
    platform: "DISCORD",
  },
  {
    key: "whatsapp-grupos",
    title: "WhatsApp em grupos",
    description: "Conecte um número por QR Code e publique em grupos onde você é admin.",
    href: "/bots/whatsapp",
    icon: MessageCircle,
    usesZapi: true,
  },
  {
    key: "whatsapp-assistido",
    title: "WhatsApp (envio assistido)",
    description: "Você recebe o texto pronto e envia pelo seu próprio WhatsApp.",
    href: "/automations",
    icon: Smartphone,
    platform: "WHATSAPP_ASSISTED",
  },
  {
    key: "prontos",
    title: "Bots prontos",
    description: "Modelos prontos para o seu plano, sem configurar do zero.",
    href: "/bots/prontos",
    icon: Megaphone,
  },
];

export function findBotChannel(key: string): BotChannel | undefined {
  return BOT_CHANNELS.find((channel) => channel.key === key);
}
