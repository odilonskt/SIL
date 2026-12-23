import { Ban, Clock, Construction, FileX, Hourglass, Lock, Timer, Unplug } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { BackButton } from "@/components/back-button";
import { STATUS_ACTION_CLASS, StatusScreen } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const HOME = { href: "/", key: "homeShort" } as const;
const HELP = { href: "/support", key: "help" } as const;
const QUEUE = "/automations?tab=queue";

// `primary` sem `href` volta no histórico.
const SCREENS = {
  "400": {
    icon: FileX,
    primary: { key: "status.back" },
    links: [
      { href: "/", key: "home" },
      { href: "/support", key: "helpSupport" },
    ],
  },
  "401": {
    icon: Lock,
    primary: { key: "status.signIn", href: "/login" },
    links: [{ href: "/register", key: "signUp" }, HELP],
  },
  "403": {
    icon: Ban,
    primary: { key: "status.home", href: "/" },
    links: [{ href: "/precos", key: "plans" }, HELP],
  },
  // Nada leva a estas telas ainda, então não há pedido para repetir: o botão vai ao início.
  "408": { icon: Timer, primary: { key: "status.home", href: "/" }, links: [HELP] },
  "429": { icon: Hourglass, primary: { key: "status.home", href: "/" }, links: [HELP] },
  "502": {
    icon: Unplug,
    primary: { key: "status.home", href: "/" },
    links: [{ href: QUEUE, key: "queue" }, HELP],
  },
  "503": { icon: Construction, primary: { key: "status.home", href: "/" }, links: [HELP] },
  "504": { icon: Clock, primary: { key: "status.queue", href: QUEUE }, links: [HOME, HELP] },
} as const;

type Props = Readonly<{ params: Promise<{ status: string }> }>;

const isCode = (code: string): code is keyof typeof SCREENS => Object.hasOwn(SCREENS, code);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { status } = await params;
  if (!isCode(status)) {
    return { robots: { index: false } };
  }
  const t = await getTranslations("States");
  return { title: t(`status.e${status}.title`), robots: { index: false } };
}

export default async function StatusPage({ params }: Props) {
  const { status } = await params;
  if (!isCode(status)) {
    notFound();
  }

  const t = await getTranslations("States");
  const { icon, primary, links } = SCREENS[status];

  return (
    <main
      id="conteudo-principal"
      tabIndex={-1}
      className="flex min-h-dvh items-center bg-background px-gutter py-section focus:outline-none"
    >
      <StatusScreen
        icon={icon}
        label={t("status.label", { code: status })}
        title={t(`status.e${status}.title`)}
        text={t(`status.e${status}.text`)}
        action={
          "href" in primary ? (
            <Link href={primary.href} className={cn(buttonVariants(), STATUS_ACTION_CLASS)}>
              {t(primary.key)}
            </Link>
          ) : (
            <BackButton label={t(primary.key)} className={STATUS_ACTION_CLASS} />
          )
        }
        links={links.map(({ href, key }) => ({ href, label: t(`status.${key}`) }))}
      />
    </main>
  );
}
