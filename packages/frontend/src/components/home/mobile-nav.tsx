"use client";

import type { ReactNode } from "react";

import { Menu } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
}

interface MobileNavProps {
  /** Nome acessível do botão (já traduzido). */
  menuLabel: string;
  /** Título do painel; também nomeia a região de navegação dentro dele. */
  title: string;
  links: readonly NavItem[];
  login: NavItem;
  register: NavItem;
  /** Lado de onde o painel abre: o lado final do texto ("left" em RTL). */
  side?: "left" | "right";
  /** Slot (ex.: seletor de idioma), renderizado no servidor e passado como filho. */
  children: ReactNode;
}

const linkClass =
  "-mx-3 flex min-h-11 items-center rounded-md px-3 text-base font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/**
 * Ilha de cliente do cabeçalho público abaixo de `lg`. O componente de servidor (SiteHeader)
 * traduz tudo e passa strings prontas; aqui só há estado de abrir/fechar (Radix Dialog:
 * prende o foco, fecha com Esc e devolve o foco ao botão).
 */
export function MobileNav({
  menuLabel,
  title,
  links,
  login,
  register,
  side = "right",
  children,
}: Readonly<MobileNavProps>) {
  return (
    <Sheet>
      <SheetTrigger
        aria-label={menuLabel}
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "lg:hidden")}
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </SheetTrigger>
      {/* aria-describedby={undefined}: o painel não tem descrição, evita o aviso do Radix. */}
      <SheetContent side={side} aria-describedby={undefined} className="flex flex-col gap-6 pt-12">
        <SheetTitle>{title}</SheetTitle>
        <nav aria-label={title} className="flex flex-col gap-2">
          {links.map((link) => (
            <SheetClose asChild key={link.href}>
              {link.href.startsWith("#") ? (
                <a href={link.href} className={linkClass}>
                  {link.label}
                </a>
              ) : (
                <Link href={link.href} className={linkClass}>
                  {link.label}
                </Link>
              )}
            </SheetClose>
          ))}
        </nav>
        {children}
        <div className="flex flex-col gap-4">
          <Link href={login.href} className={buttonVariants({ variant: "outline" })}>
            {login.label}
          </Link>
          <Link href={register.href} className={buttonVariants()}>
            {register.label}
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
