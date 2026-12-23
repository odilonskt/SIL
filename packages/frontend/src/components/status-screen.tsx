import type { LucideIcon } from "lucide-react";
import Link from "next/link";

/** Largura mínima do botão principal das telas de status. */
export const STATUS_ACTION_CLASS = "min-w-50";

/** Miolo das telas de status HTTP. Sem hooks: serve a telas de servidor, de cliente e ao `global-error`. */
export function StatusScreen({
  icon: Icon,
  label,
  title,
  text,
  action,
  links,
  alert = false,
  linkAs: LinkAs = Link,
}: Readonly<{
  icon: LucideIcon;
  label: string;
  title: string;
  text: string;
  action: React.ReactNode;
  links: ReadonlyArray<{ href: string; label: string }>;
  alert?: boolean;
  /** `"a"` onde não há router (global-error). */
  linkAs?: React.ElementType;
}>) {
  return (
    <div className="mx-auto flex w-full max-w-110 flex-col items-center gap-4 text-center">
      <Icon aria-hidden="true" className="size-14 text-muted-foreground" />
      <p className="font-mono text-sm uppercase tracking-widest text-muted-foreground">{label}</p>
      <div role={alert ? "alert" : undefined} className="flex flex-col items-center gap-3">
        <h1 className="text-balance text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="max-w-[36ch] text-pretty text-muted-foreground">{text}</p>
      </div>
      <div className="mt-2">{action}</div>
      <ul className="flex flex-wrap justify-center gap-x-6">
        {links.map((link) => (
          <li key={link.href}>
            <LinkAs
              href={link.href}
              className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              {link.label}
            </LinkAs>
          </li>
        ))}
      </ul>
    </div>
  );
}
