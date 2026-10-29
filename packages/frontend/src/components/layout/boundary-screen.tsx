import { buttonVariants } from "@/components/ui/button";

interface BoundaryScreenProps {
  readonly title: string;
  readonly description: string;
  /** "alert" só para erro: not-found não deve interromper o leitor de tela. */
  readonly role?: "alert";
  readonly children?: React.ReactElement;
  readonly homeLabel: string;
  readonly dashboardLabel: string;
}

/**
 * Tela cheia das fronteiras de erro e "não encontrado". Usa `<a>` (navegação completa) em vez de
 * `next/link` porque o `global-error` roda sem o roteador.
 */
export function BoundaryScreen({
  title,
  description,
  role,
  children,
  homeLabel,
  dashboardLabel,
}: BoundaryScreenProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="w-full max-w-md space-y-6 text-start">
        <div role={role} className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-muted-foreground">{description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {children}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- sem roteador no global-error */}
          <a href="/" className={buttonVariants({ variant: "outline" })}>
            {homeLabel}
          </a>
          <a href="/dashboard" className={buttonVariants({ variant: "outline" })}>
            {dashboardLabel}
          </a>
        </div>
      </div>
    </main>
  );
}
