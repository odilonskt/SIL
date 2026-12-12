"use client";

import { MessageCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { isChatDemo } from "@/lib/chat/client";

import { ChatWindow } from "./chat-window";

/**
 * Botão flutuante que abre o chat com 1 clique. Só aparece em modo demo (NEXT_PUBLIC_CHAT_MODE=demo)
 * até existir o endpoint real. (#855) trocar a condição por um flag do servidor.
 */
export function ChatLauncher() {
  const t = useTranslations("Chat");
  const locale = useLocale();
  if (!isChatDemo()) {
    return null;
  }
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={t("open")}
          className="fixed bottom-24 end-4 z-40 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:bottom-6"
        >
          <MessageCircle className="size-5" aria-hidden="true" />
          <span className="hidden sm:inline">{t("title")}</span>
        </button>
      </SheetTrigger>
      <SheetContent
        side={locale === "ar" ? "left" : "right"}
        closeLabel={t("close")}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
        // O foco vai para o campo de texto (autoFocus do ChatWindow), não para o botão de fechar.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector("textarea")?.focus();
        }}
      >
        <SheetHeader className="border-b border-border p-4 pe-12">
          <SheetTitle>{t("title")}</SheetTitle>
          <SheetDescription>{t("subtitle")}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1">
          <ChatWindow />
        </div>
      </SheetContent>
    </Sheet>
  );
}
