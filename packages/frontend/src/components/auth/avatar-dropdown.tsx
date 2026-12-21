"use client";

import {
  Bell,
  CreditCard,
  Globe,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldCheck,
  SunMoon,
  User,
  Cookie,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";

import { LOCALE_LABELS, useLocaleSwitch } from "@/components/home/language-switcher";
import { THEME_OPTIONS } from "@/components/home/theme-toggle-button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { locales, type Locale } from "@/i18n/config";
import { getAvatarUrl, getDefaultAvatar } from "@/lib/api";
import { getClarityProjectId } from "@/lib/clarity";
import { openConsentPreferences } from "@/lib/consent";
import { runThemeTransition } from "@/lib/theme-transition";
import { getInitials } from "@/lib/utils";

import { useAuth } from "./auth-provider";

const KNOWN_ROLES = ["USER", "ADMIN", "SUPPORT", "ANALYST"] as const;
type KnownRole = (typeof KNOWN_ROLES)[number];

function isKnownRole(role: string): role is KnownRole {
  return (KNOWN_ROLES as readonly string[]).includes(role);
}

/** Foto do usuário (ou o avatar padrão) com as iniciais como reserva; usada no menu e no rodapé da barra lateral. */
export function UserAvatar({
  className,
}: Readonly<{ className?: string }>): React.JSX.Element | null {
  const { user } = useAuth();
  if (!user) {
    return null;
  }
  return (
    <Avatar className={className}>
      <AvatarImage
        src={
          user.profile?.imageUrl ? getAvatarUrl(user.profile.imageUrl) : getDefaultAvatar(user.id)
        }
        alt=""
        className="object-cover"
      />
      <AvatarFallback className="bg-primary font-semibold text-primary-foreground">
        {getInitials(user.name)}
      </AvatarFallback>
    </Avatar>
  );
}

function MenuLink({
  href,
  icon: Icon,
  label,
}: Readonly<{ href: string; icon: LucideIcon; label: string }>): React.JSX.Element {
  return (
    <DropdownMenuItem asChild className="cursor-pointer pointer-coarse:min-h-11">
      <Link href={href}>
        <Icon aria-hidden="true" />
        <span>{label}</span>
      </Link>
    </DropdownMenuItem>
  );
}

/** Idioma e tema dentro do menu da conta: saem do cabeçalho, que fica só com busca, avisos e conta. */
function PreferenceSubmenus(): React.JSX.Element {
  const t = useTranslations("AccountMenu");
  const nav = useTranslations("Nav");
  const { locale, isPending, selectLocale } = useLocaleSwitch();
  const { theme, setTheme } = useTheme();
  const currentTheme = THEME_OPTIONS.find((o) => o.value === theme) ?? THEME_OPTIONS[0];

  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="gap-2 pointer-coarse:min-h-11" disabled={isPending}>
          <Globe aria-hidden="true" className="size-4" />
          <span className="flex-1">{t("language")}</span>
          <span className="text-xs text-muted-foreground">{LOCALE_LABELS[locale]}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup
            value={locale}
            onValueChange={(next) => selectLocale(next as Locale)}
          >
            {locales.map((code) => (
              <DropdownMenuRadioItem key={code} value={code} className="pointer-coarse:min-h-11">
                {LOCALE_LABELS[code]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>

      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="gap-2 pointer-coarse:min-h-11">
          <SunMoon aria-hidden="true" className="size-4" />
          <span className="flex-1">{t("theme")}</span>
          <span className="text-xs text-muted-foreground">{nav(currentTheme.labelKey)}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup
            value={currentTheme.value}
            onValueChange={(next) => runThemeTransition(null, () => setTheme(next))}
          >
            {THEME_OPTIONS.map((option) => (
              <DropdownMenuRadioItem
                key={option.value}
                value={option.value}
                className="gap-2 pointer-coarse:min-h-11"
              >
                <option.icon aria-hidden="true" className="size-4" />
                {nav(option.labelKey)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}

/**
 * Menu da conta no cabeçalho: nome, e-mail e papel no topo; perfil logo abaixo; atalho para o painel admin só para
 * ADMIN (o acesso de verdade é checado no backend). Itens são links: abrem com teclado e em nova aba.
 */
export function AvatarDropdown(): React.JSX.Element | null {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const t = useTranslations("AccountMenu");
  const nav = useTranslations("Nav");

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

  const inAdmin = pathname?.startsWith("/admin") ?? false;

  const avatarSrc = user.profile?.imageUrl
    ? getAvatarUrl(user.profile.imageUrl)
    : getDefaultAvatar(user.id);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${getInitials(user.name)} ${nav("userMenu")}`}
          className="rounded-full transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <UserAvatar className="h-10 w-10 border-2 border-primary" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <Link
            href="/profile"
            className="-m-1 flex items-center gap-3 rounded-md p-1 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <UserAvatar className="h-10 w-10" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{user.name}</span>
              <span className="truncate text-xs text-muted-foreground">{user.email}</span>
              <span className="mt-1 text-xs text-muted-foreground">
                {isKnownRole(user.role) ? t(`roles.${user.role}`) : user.role}
              </span>
            </span>
          </Link>
        </DropdownMenuLabel>

        <DropdownMenuSeparator className="my-1.5" />

        <MenuLink href="/profile" icon={User} label={t("profile")} />
        <MenuLink href="/notifications" icon={Bell} label={t("notifications")} />
        <MenuLink href="/settings" icon={Settings} label={t("settings")} />
        <MenuLink href="/settings/billing" icon={CreditCard} label={t("billing")} />

        <DropdownMenuSeparator />

        <PreferenceSubmenus />

        {user.role === "ADMIN" && (
          <>
            <DropdownMenuSeparator />
            {inAdmin ? (
              <MenuLink href="/dashboard" icon={LayoutDashboard} label={t("backToApp")} />
            ) : (
              <MenuLink href="/admin" icon={ShieldCheck} label={t("admin")} />
            )}
          </>
        )}

        <DropdownMenuSeparator />

        <MenuLink href="/support" icon={HelpCircle} label={t("help")} />
        {/* Só há escolha a mudar quando a análise de uso está configurada (LGPD: revogar tão fácil quanto aceitar). */}
        {getClarityProjectId() && (
          <DropdownMenuItem
            onSelect={openConsentPreferences}
            className="cursor-pointer pointer-coarse:min-h-11"
          >
            <Cookie aria-hidden="true" />
            <span>{t("privacy")}</span>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onSelect={() => {
            void handleLogout();
          }}
          className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive pointer-coarse:min-h-11"
        >
          <LogOut aria-hidden="true" />
          <span>{t("logout")}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
