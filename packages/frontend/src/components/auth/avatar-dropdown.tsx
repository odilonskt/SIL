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
import { getAvatarUrl, getDefaultAvatar } from "@/lib/api";

import { useAuth } from "./auth-provider";

// sonarjs/function-return-type flags the idiomatic React "return null when
// there's nothing to render" early-return against the JSX return below —
// this is a standard, intentional pattern (declared explicitly via the
// return type), not an inconsistency to fix.

const MENU_ITEMS = [
  { href: "/profile", label: "Meu Perfil", Icon: User },
  { href: "/notifications", label: "Notificações", Icon: Bell },
  { href: "/settings", label: "Configurações", Icon: Settings },
  { href: "/help", label: "Ajuda", Icon: HelpCircle },
];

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

  // sonarjs/null-dereference misfires on this string param + `.split().map()`
  // chain (verified in isolation to trigger on any non-nullable string).

  const getInitials = (name: string): string => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const avatarSrc = user.profile?.imageUrl
    ? getAvatarUrl(user.profile.imageUrl)
    : getDefaultAvatar(user.id);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label={`${getInitials(user.name)} ${t("userMenu")}`}
          className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Avatar className="h-10 w-10 cursor-pointer border-2 border-primary transition-colors hover:border-primary/80">
            <AvatarImage src={avatarSrc} alt={user.name} className="object-cover" />
            <AvatarFallback className="bg-primary text-primary-foreground font-semibold">
              {getInitials(user.name)}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        collisionPadding={8}
        className="w-72 max-w-[calc(100vw-1rem)] rounded-xl p-1.5 shadow-lg"
      >
        <DropdownMenuLabel className="font-normal">
          <div className="flex items-center gap-3 rounded-lg bg-muted/50 p-2.5">
            <Avatar className="h-11 w-11 shrink-0 border-2 border-primary">
              <AvatarImage src={avatarSrc} alt="" className="object-cover" />
              <AvatarFallback className="bg-primary font-semibold text-primary-foreground">
                {getInitials(user.name)}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground" title={user.email}>
                {user.email}
              </p>
              <span
                className={`mt-1 w-fit rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  user.role === "ADMIN"
                    ? "bg-destructive/10 text-destructive"
                    : "bg-secondary text-secondary-foreground"
                }`}
              >
                {user.role}
              </span>
            </div>
          </div>
        </DropdownMenuLabel>

        <DropdownMenuSeparator className="my-1.5" />

        {MENU_ITEMS.map(({ href, label, Icon }) => (
          <DropdownMenuItem
            key={href}
            onClick={() => router.push(href)}
            className="cursor-pointer gap-3 rounded-md px-2.5 py-2 text-sm [&>svg]:text-muted-foreground"
          >
            <Icon />
            <span>{label}</span>
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator className="my-1.5" />

        <DropdownMenuItem
          onClick={() => {
            void handleLogout();
          }}
          className="cursor-pointer gap-3 rounded-md px-2.5 py-2 text-sm text-destructive focus:bg-destructive/10 focus:text-destructive"
        >
          <LogOut />
          <span>Sair</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
