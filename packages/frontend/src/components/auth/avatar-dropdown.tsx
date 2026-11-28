"use client";

import { Bell, HelpCircle, LogOut, Settings, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getAvatarUrl } from "@/lib/api";

import { useAuth } from "./auth-provider";

const itemClass = "flex cursor-pointer items-center gap-3 px-3 py-2 text-sm";

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

/** Menu da conta no cabeçalho: usa o dropdown do projeto (fundo, borda, sombra e foco) e rotas já existentes. */
export function AvatarDropdown(): React.JSX.Element | null {
  const { user, logout } = useAuth();
  const router = useRouter();
  const t = useTranslations("Nav");

  if (!user) {
    return null;
  }

  const handleLogout = async (): Promise<void> => {
    try {
      await logout();
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("userMenu")}
        className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <Avatar className="h-9 w-9 border border-border transition-colors hover:border-primary">
          {user.profile?.imageUrl ? (
            <AvatarImage
              src={getAvatarUrl(user.profile.imageUrl)}
              alt={user.name}
              className="object-cover"
            />
          ) : null}
          <AvatarFallback className="bg-primary text-sm font-semibold text-primary-foreground">
            {getInitials(user.name)}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-64 p-1">
        <DropdownMenuLabel className="px-3 py-2">
          <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">{user.email}</p>
        </DropdownMenuLabel>

        <DropdownMenuSeparator />

        <DropdownMenuItem onSelect={() => router.push("/profile")} className={itemClass}>
          <User className="h-4 w-4" aria-hidden="true" />
          <span>Meu Perfil</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => router.push("/notifications")} className={itemClass}>
          <Bell className="h-4 w-4" aria-hidden="true" />
          <span>Notificações</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => router.push("/settings")} className={itemClass}>
          <Settings className="h-4 w-4" aria-hidden="true" />
          <span>Configurações</span>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem onSelect={() => router.push("/help")} className={itemClass}>
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
          <span>Ajuda</span>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onSelect={() => {
            void handleLogout();
          }}
          className={`${itemClass} text-destructive focus:text-destructive`}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sair</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
