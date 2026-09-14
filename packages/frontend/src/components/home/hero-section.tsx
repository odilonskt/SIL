import Link from "next/link";
import { ArrowRight, Link2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function HeroSection() {
  return (
    <section className="py-20 sm:py-28">
      <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
        <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-sm text-muted-foreground">
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          Links de afiliado, automação e analytics num só painel
        </div>

        <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-6xl">
          Divulgue produtos de afiliado{" "}
          <span className="bg-gradient-to-r from-primary to-primary/50 bg-clip-text text-transparent">
            sem esforço manual
          </span>
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-balance text-lg text-muted-foreground">
          Gere links oficiais dos principais marketplaces, monte campanhas com
          filtros reais de oferta e publique automaticamente nos seus canais —
          com métricas de clique de verdade, não estimativas.
        </p>

        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/register"
            className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
          >
            Começar agora
            <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/login"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "w-full sm:w-auto",
            )}
          >
            Já tenho conta
          </Link>
        </div>
      </div>
    </section>
  );
}
