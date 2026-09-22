import Link from "next/link";

import { JellyfishIcon } from "@/components/icons/jellyfish-icon";

const links = [
  { href: "/docs", label: "Documentação" },
  { href: "/help", label: "Suporte" },
  { href: "/terms", label: "Termos" },
  { href: "/privacy", label: "Privacidade" },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-10 sm:flex-row sm:justify-between sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <JellyfishIcon className="h-3 w-3" />
          </span>
          <span>FeedBack Pro</span>
        </Link>

        <nav
          aria-label="Institucional"
          className="flex flex-wrap items-center justify-center gap-6"
        >
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <p className="text-sm text-muted-foreground">© {new Date().getFullYear()} FeedBack Pro.</p>
      </div>
    </footer>
  );
}
