import { Github, Twitter, Linkedin, Mail } from "lucide-react";
import Link from "next/link";

import { JellyfishIcon } from "@/components/icons/jellyfish-icon";

const footerLinks = {
  product: [
    { href: "/docs", label: "Documentação" },
    { href: "/blog", label: "Blog" },
    { href: "/status", label: "Status" },
    { href: "/roadmap", label: "Roadmap" },
  ],
  company: [
    { href: "/help", label: "Suporte" },
    { href: "/contact", label: "Contato" },
    { href: "/privacy", label: "Privacidade" },
    { href: "/terms", label: "Termos" },
  ],
  social: [
    { href: "https://twitter.com", icon: Twitter, label: "Twitter" },
    { href: "https://github.com", icon: Github, label: "GitHub" },
    { href: "https://linkedin.com", icon: Linkedin, label: "LinkedIn" },
    { href: "mailto:contact@example.com", icon: Mail, label: "Email" },
  ],
};

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background/50 backdrop-blur-sm">
      <div className="mx-auto max-w-6xl px-gutter">
        {/* Main footer content */}
        <div className="grid gap-8 py-section sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand */}
          <div className="flex flex-col gap-4">
            <Link
              href="/"
              className="flex items-center gap-2 font-semibold tracking-tight pointer-coarse:min-h-11"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <JellyfishIcon className="h-3 w-3" />
              </span>
              <span>FeedBack Pro</span>
            </Link>
            <p className="text-sm text-muted-foreground">
              Automação de afiliados com inteligência e transparência.
            </p>
          </div>

          {/* Product links */}
          <div className="flex flex-col gap-4">
            <h3 className="text-sm font-semibold">Produto</h3>
            <nav aria-label="Produto" className="flex flex-col gap-2">
              {footerLinks.product.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="inline-flex min-h-6 items-center text-sm text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Company links */}
          <div className="flex flex-col gap-4">
            <h3 className="text-sm font-semibold">Empresa</h3>
            <nav aria-label="Empresa" className="flex flex-col gap-2">
              {footerLinks.company.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="inline-flex min-h-6 items-center text-sm text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Social links */}
          <div className="flex flex-col gap-4">
            <h3 className="text-sm font-semibold">Siga-nos</h3>
            <div className="flex gap-4">
              {footerLinks.social.map(({ href, icon: Icon, label }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 w-10 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                  aria-label={label}
                >
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Footer bottom */}
        <div className="border-t border-border/50 py-6 flex flex-col items-center gap-2 sm:flex-row sm:justify-between text-sm text-muted-foreground">
          <p>© {new Date().getFullYear()} FeedBack Pro. Todos os direitos reservados.</p>
          <p>Feito com ❤️ para automadores de afiliados.</p>
        </div>
      </div>
    </footer>
  );
}
