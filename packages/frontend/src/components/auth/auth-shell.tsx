import type { ReactNode } from "react";

import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { SkipLink } from "@/components/layout/skip-link";

/**
 * Casca mínima de Login/2FA/Cadastro: skip link, landmark `main` e alternador
 * de tema no canto final. O layout interno fica nos formulários.
 * Texto fixo em português: essas telas não usam next-intl.
 */
export function AuthShell({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="relative min-h-dvh">
      <SkipLink>Pular para o conteúdo principal</SkipLink>
      <div className="absolute end-4 top-4 z-10">
        <ThemeToggleButton />
      </div>
      <main id="conteudo-principal" tabIndex={-1} className="min-h-dvh focus:outline-none">
        {children}
      </main>
    </div>
  );
}
