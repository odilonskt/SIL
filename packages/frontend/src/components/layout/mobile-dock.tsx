"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { Dock, DockIcon } from "@/components/magicui/dock";
import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

import { activeHref, ariaCurrent } from "./active-href";
import { navigation } from "./app-sidebar";

const DOCK_KEYS = ["dashboard", "products", "affiliateLinks", "automations"];

const itemClass =
  "flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Dock fixo no rodapé (só abaixo de md, onde a sidebar vira gaveta): 4 rotas principais + "Mais", que abre a sidebar. */
export function MobileDock() {
  const pathname = usePathname();
  const t = useTranslations("Nav");
  const { setOpenMobile } = useSidebar();
  const current = activeHref(
    pathname,
    navigation.map((item) => item.href)
  );

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden">
      <Dock aria-label={t("mobileNav")}>
        {navigation
          .filter((item) => DOCK_KEYS.includes(item.key))
          .map((item) => {
            const active = current === item.href;
            return (
              <DockIcon key={item.href}>
                <Link
                  href={item.href}
                  aria-label={t(`navItems.${item.key}`)}
                  aria-current={ariaCurrent(pathname, item.href, current)}
                  className={cn(itemClass, active && "bg-accent text-accent-foreground")}
                >
                  <item.icon className="h-5 w-5" />
                </Link>
              </DockIcon>
            );
          })}
        <DockIcon>
          <button
            type="button"
            aria-label={t("more")}
            onClick={() => setOpenMobile(true)}
            className={itemClass}
          >
            <Menu className="h-5 w-5" />
          </button>
        </DockIcon>
      </Dock>
    </div>
  );
}
