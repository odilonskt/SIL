import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Bloco decorativo de carregamento. Fica oculto para leitor de tela: o anúncio é um só,
 * feito por `SkeletonRegion` (ou por uma `LiveRegion` da própria tela).
 */
function Skeleton({ className, ...props }: Readonly<React.HTMLAttributes<HTMLDivElement>>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative isolate overflow-hidden animate-pulse motion-reduce:animate-none rounded-md bg-muted",
        // Brilho que varre o bloco da esquerda para a direita (RTL espelha); parado com movimento reduzido.
        "after:absolute after:inset-0 after:-translate-x-full after:animate-shimmer after:bg-gradient-to-r after:from-transparent after:via-foreground/[0.06] after:to-transparent rtl:after:translate-x-full rtl:after:bg-gradient-to-l motion-reduce:after:hidden",
        className
      )}
      {...props}
    />
  );
}

/**
 * Contêiner de um esqueleto: `role="status"` + `aria-busy` e um único texto `sr-only`.
 * Use um por tela; os blocos internos são decorativos. Onde a tela já tem `LiveRegion`
 * com o texto de carregando, não use a região: renderize só os compostos.
 */
function SkeletonRegion({
  label = "Carregando…",
  className,
  children,
  ...props
}: Readonly<
  Omit<React.HTMLAttributes<HTMLDivElement>, "role" | "aria-busy"> & { label?: string }
>) {
  return (
    <div role="status" aria-busy="true" className={className} {...props}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Linhas de texto (altura de `text-sm`, 20 px por linha); a última é mais curta. */
function SkeletonText({ lines = 3, className }: Readonly<{ lines?: number; className?: string }>) {
  return (
    <div aria-hidden="true" className={cn("space-y-1", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          className={cn("h-4", i === lines - 1 && lines > 1 ? "w-2/3" : "w-full")}
        />
      ))}
    </div>
  );
}

/** Título `text-3xl` + descrição `text-sm` e, opcional, o botão de ação (altura de `Button`). */
function SkeletonPageHeader({
  action = false,
  className,
}: Readonly<{ action?: boolean; className?: string }>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        <Skeleton className="h-9 w-56 max-w-full" />
        <Skeleton className="mt-1 h-5 w-80 max-w-full" />
      </div>
      {action && <Skeleton className="h-10 w-full shrink-0 sm:w-32" />}
    </div>
  );
}

/** Cartão de métrica: título `text-sm`, selo do ícone à direita e valor `text-2xl` (como os cartões reais). */
function SkeletonStat({ className }: Readonly<{ className?: string }>) {
  return (
    <Card aria-hidden="true" className={className}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="size-8 shrink-0 rounded-2xl" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-8 w-16" />
      </CardContent>
    </Card>
  );
}

const STAT_COLUMNS = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-1 md:grid-cols-2 lg:grid-cols-4",
} as const;

/** Grade de cartões de métrica com as mesmas colunas responsivas das telas. */
function SkeletonStatGrid({
  count = 3,
  className,
}: Readonly<{ count?: 2 | 3 | 4; className?: string }>) {
  return (
    <div aria-hidden="true" className={cn("grid gap-4", STAT_COLUMNS[count], className)}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonStat key={i} />
      ))}
    </div>
  );
}

/** Cartão com título e corpo; `bodyClassName` define a altura quando o conteúdo é um gráfico. */
function SkeletonCard({
  lines = 3,
  bodyClassName,
  className,
}: Readonly<{ lines?: number; bodyClassName?: string; className?: string }>) {
  return (
    <Card aria-hidden="true" className={className}>
      <CardHeader>
        <Skeleton className="h-5 w-40 max-w-full" />
        <Skeleton className="h-5 w-64 max-w-full" />
      </CardHeader>
      <CardContent>
        {bodyClassName ? <Skeleton className={bodyClassName} /> : <SkeletonText lines={lines} />}
      </CardContent>
    </Card>
  );
}

/**
 * Lista de itens. `card` espelha os cartões de produto, link e campanha (selo + duas linhas + ação);
 * `divided` espelha listas separadas por linha (notificações, atividade).
 */
function SkeletonList({
  count = 3,
  variant = "card",
  action = false,
  className,
}: Readonly<{
  count?: number;
  variant?: "card" | "divided";
  action?: boolean;
  className?: string;
}>) {
  if (variant === "divided") {
    return (
      <div aria-hidden="true" className={cn("divide-y divide-border", className)}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="space-y-1 py-3">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div aria-hidden="true" className={cn("space-y-3", className)}>
      {Array.from({ length: count }, (_, i) => (
        <Card key={i}>
          <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-[22px] w-20 rounded-full" />
                <Skeleton className="h-4 w-24" />
              </div>
              <Skeleton className="mt-1 h-5 w-full max-w-md" />
              <Skeleton className="mt-1 h-5 w-2/3 max-w-xs" />
            </div>
            {action && <Skeleton className="h-9 w-full shrink-0 sm:w-24" />}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/** Tabela: cabeçalho e linhas com a altura das células reais (`py-2`); colunas fluidas, sem rolagem. */
function SkeletonTable({
  rows = 3,
  columns = 4,
  className,
}: Readonly<{ rows?: number; columns?: number; className?: string }>) {
  const template = { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` };
  return (
    <div aria-hidden="true" className={className}>
      <div className="grid gap-3 border-b border-border py-2" style={template}>
        {Array.from({ length: columns }, (_, i) => (
          <Skeleton key={i} className="h-5 w-2/3" />
        ))}
      </div>
      <div className="divide-y divide-border">
        {Array.from({ length: rows }, (_row, r) => (
          <div key={r} className="grid gap-3 py-2" style={template}>
            {Array.from({ length: columns }, (_cell, c) => (
              <Skeleton key={c} className="h-5 w-full" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export {
  Skeleton,
  SkeletonCard,
  SkeletonList,
  SkeletonPageHeader,
  SkeletonRegion,
  SkeletonStat,
  SkeletonStatGrid,
  SkeletonTable,
  SkeletonText,
};
