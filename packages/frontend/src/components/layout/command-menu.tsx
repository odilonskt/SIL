"use client";

import { useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { navigation } from "@/components/layout/app-sidebar";
import { OPEN_COMMAND_MENU } from "@/components/layout/open-command-menu";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function CommandMenu() {
  const t = useTranslations("CommandMenu");
  const tNav = useTranslations("Nav");
  const { user } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<Element | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) {
        return;
      }
      if (event.key.toLowerCase() !== "k") {
        return;
      }
      event.preventDefault();
      setOpen((current) => !current);
    };
    const onOpen = () => setOpen(true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_COMMAND_MENU, onOpen);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_COMMAND_MENU, onOpen);
    };
  }, []);

  // Mesmo filtro do menu lateral: só evita beco sem saída, quem decide é o servidor.
  const items = navigation.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role))
  );

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={t("open")}
          aria-keyshortcuts="Control+K Meta+K"
          // Só em tela grande: abaixo disso seria uma segunda lupa ao lado da busca de produtos.
          className="hidden h-10 min-w-10 shrink-0 items-center justify-center gap-2 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:h-11 pointer-coarse:min-w-11 lg:inline-flex"
        >
          <span className="hidden xl:inline">{t("open")}</span>
          <kbd aria-hidden="true" className="rounded border border-border px-1.5 text-xs">
            Ctrl K
          </kbd>
        </button>
      </DialogTrigger>

      <DialogContent
        closeLabel={tNav("closeSearch")}
        aria-describedby={undefined}
        className="gap-0 p-0"
        onOpenAutoFocus={() => {
          returnFocusRef.current = document.activeElement;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // Devolve o foco a quem o tinha; aberto pelo atalho sem foco, vai para o botão.
          const previous = returnFocusRef.current;
          if (
            previous instanceof HTMLElement &&
            previous !== document.body &&
            previous.isConnected
          ) {
            previous.focus();
          } else {
            triggerRef.current?.focus();
            // No celular o botão da busca está oculto e a gaveta já fechou: volta ao botão do menu.
            if (document.activeElement !== triggerRef.current) {
              document.querySelector<HTMLElement>('[data-sidebar="trigger"]')?.focus();
            }
          }
        }}
      >
        <DialogTitle className="px-4 pe-14 pt-5 text-base">{t("title")}</DialogTitle>
        <Command label={t("title")} className="bg-transparent">
          <CommandInput placeholder={t("placeholder")} className="h-12" />
          <CommandList label={t("title")} className="max-h-[50dvh] p-2">
            <CommandEmpty>{t("empty")}</CommandEmpty>
            {items.map((item) => {
              const label = tNav(`navItems.${item.key}`);
              return (
                <CommandItem
                  key={item.key}
                  value={label}
                  // Quem digita sem acento também acha.
                  keywords={[label.normalize("NFD").replace(/\p{M}/gu, "")]}
                  onSelect={() => go(item.href)}
                  className="min-h-11 cursor-pointer gap-3 px-3"
                >
                  <item.icon aria-hidden="true" />
                  {label}
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
