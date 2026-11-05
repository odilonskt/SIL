"use client";

import { forwardRef, useEffect, useRef, useState } from "react";

import { AlertTriangle, CalendarClock, Layers, Send, ServerCog } from "lucide-react";

import { AnimatedBeam } from "@/components/magicui/animated-beam";
import { Card } from "@/components/ui/card";
import api from "@/lib/api";
import { cn } from "@/lib/utils";

interface AutomationPipelineSummary {
  scheduled: number;
  queued: number;
  published: number;
  failed: number;
}

const Node = forwardRef<
  HTMLDivElement,
  {
    className?: string;
    children: React.ReactNode;
    label: string;
    count?: number;
    isStatic?: boolean;
  }
>(({ className, children, label, count, isStatic = false }, ref) => (
  <div className="flex flex-col items-center gap-2">
    <div
      ref={ref}
      aria-hidden="true"
      className={cn(
        "z-10 flex h-14 w-14 items-center justify-center rounded-full border border-border bg-card shadow-sm",
        className
      )}
    >
      {children}
    </div>
    <div className="text-center">
      {!isStatic &&
        (count !== undefined ? (
          <p className="text-lg font-semibold tabular-nums text-foreground">{count}</p>
        ) : (
          <span className="mx-auto block h-5 w-6 animate-pulse rounded bg-muted" />
        ))}
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  </div>
));
Node.displayName = "PipelineNode";

/**
 * Mostra o estado real do pipeline de automação do usuário (Scheduler ->
 * Queue -> Worker -> Publish, ver AutomationPipelineService no backend).
 * Cada número vem de um status já persistido — o nó "Worker" nunca recebe
 * uma contagem fabricada, já que "processando agora" não é um estado que o
 * app registra.
 */
export function AutomationPipelineDiagram() {
  const [summary, setSummary] = useState<AutomationPipelineSummary | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const schedulerRef = useRef<HTMLDivElement>(null);
  const queueRef = useRef<HTMLDivElement>(null);
  const workerRef = useRef<HTMLDivElement>(null);
  const publishRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .get<AutomationPipelineSummary>("/automation/pipeline-summary")
      .then((response) => setSummary(response.data))
      .catch(() => {
        // Sem dado real disponível — os nós ficam sem número em vez de um fallback fabricado.
      });
  }, []);

  return (
    <Card
      className="overflow-hidden rounded-3xl border-0 p-6 shadow-sm"
      aria-label="Pipeline de automação"
    >
      <h3 className="mb-1 text-sm font-medium text-muted-foreground">Pipeline de automação</h3>

      <div
        ref={containerRef}
        className="relative flex h-36 w-full items-center justify-between overflow-hidden px-2 pt-4"
      >
        <Node ref={schedulerRef} label="Agendadas" count={summary?.scheduled}>
          <CalendarClock className="h-6 w-6 text-chart-2" aria-hidden="true" />
        </Node>
        <Node ref={queueRef} label="Na fila" count={summary?.queued}>
          <Layers className="h-6 w-6 text-chart-4" aria-hidden="true" />
        </Node>
        <Node ref={workerRef} label="Worker" isStatic>
          <ServerCog className="h-6 w-6 text-foreground" aria-hidden="true" />
        </Node>
        <Node ref={publishRef} label="Publicados" count={summary?.published}>
          <Send className="h-6 w-6 text-chart-3" aria-hidden="true" />
        </Node>

        <AnimatedBeam
          containerRef={containerRef}
          fromRef={schedulerRef}
          toRef={queueRef}
          duration={4}
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={queueRef}
          toRef={workerRef}
          duration={4}
        />
        <AnimatedBeam
          containerRef={containerRef}
          fromRef={workerRef}
          toRef={publishRef}
          duration={4}
        />
      </div>

      {summary !== null && summary.failed > 0 && (
        <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          {summary.failed} {summary.failed > 1 ? "publicações falharam" : "publicação falhou"}
        </p>
      )}
    </Card>
  );
}
