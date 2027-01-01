import type { ReactNode } from "react";

import { CARD, CARD_CONTENT, CARD_HEADER, STAT_GRID } from "@/components/dashboard/card-styles";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Skeleton,
  SkeletonCard,
  SkeletonList,
  SkeletonPageHeader,
  SkeletonRegion,
  SkeletonStatGrid,
  SkeletonTable,
  SkeletonText,
} from "@/components/ui/skeleton";

/**
 * Esqueletos de página: cada um repete a estrutura da tela carregada (mesmos contêineres, grades,
 * cartões e alturas de linha) para não haver salto de layout quando o conteúdo chega. São usados
 * no `loading.tsx` da rota e na ramificação "autenticação pendente" da própria tela.
 * Nenhum mostra texto ou número: só blocos decorativos e o rótulo `sr-only` do `SkeletonRegion`.
 */
export interface PageSkeletonProps {
  /** Texto acessível único; o padrão é "Carregando…". */
  readonly label?: string;
}

/** Linha do breadcrumb das telas de configurações. */
function BreadcrumbLine() {
  return <Skeleton className="h-5 w-48 max-w-full" />;
}

/** Corpo de uma aba de relatório: métricas + tabela dentro de um cartão. */
export function ReportBodySkeleton() {
  return (
    <div aria-hidden="true" className="space-y-6">
      <SkeletonStatGrid count={2} />
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <Skeleton className="h-[18px] w-48 max-w-full" />
          <Skeleton className="h-9 w-32 shrink-0" />
        </CardHeader>
        <CardContent>
          <SkeletonTable rows={4} columns={4} />
        </CardContent>
      </Card>
    </div>
  );
}

/** Cartão de título + corpo, com a densidade da visão geral (mesmas classes dos cartões reais). */
function OverviewCard({ children, header }: Readonly<{ children: ReactNode; header?: ReactNode }>) {
  return (
    <Card aria-hidden="true" className={CARD}>
      <CardHeader className={CARD_HEADER}>{header ?? <Skeleton className="h-4 w-32" />}</CardHeader>
      <CardContent className={CARD_CONTENT}>{children}</CardContent>
    </Card>
  );
}

export function DashboardSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <div aria-hidden="true" className="mb-6">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-1 h-8 w-64 max-w-full" />
        <Skeleton className="mt-1 h-6 w-80 max-w-full" />
      </div>
      <div aria-hidden="true" className="mb-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Skeleton className="h-80 w-full" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Skeleton className="h-36" />
            <Skeleton className="h-36" />
            <Skeleton className="h-36" />
          </div>
          <Skeleton className="h-40 w-full" />
        </div>
        <div className="space-y-6">
          <Skeleton className="h-96 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </div>
      <div className="space-y-6">
        <div aria-hidden="true" className={STAT_GRID}>
          {Array.from({ length: 4 }, (_, i) => (
            <OverviewCard key={i} header={<Skeleton className="h-5 w-24" />}>
              <Skeleton className="h-8 w-16" />
            </OverviewCard>
          ))}
        </div>
        <div aria-hidden="true" className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            <OverviewCard header={<Skeleton className="h-[42px] w-56 max-w-full" />}>
              <Skeleton className="h-48 w-full" />
            </OverviewCard>
            <OverviewCard header={<Skeleton className="h-[42px] w-40 max-w-full" />}>
              <div className="space-y-2">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            </OverviewCard>
            <OverviewCard>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  {Array.from({ length: 4 }, (_, i) => (
                    <div key={i}>
                      <Skeleton className="h-4 w-20" />
                      <Skeleton className="mt-1 h-8 w-12" />
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-24 w-full" />
                </div>
              </div>
            </OverviewCard>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-1">
            <OverviewCard>
              <div className="space-y-4">
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-10 w-40 pointer-coarse:h-11" />
              </div>
            </OverviewCard>
            <OverviewCard>
              <div className="space-y-4">
                <Skeleton className="h-6 w-28" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-10 w-32 pointer-coarse:h-11" />
              </div>
            </OverviewCard>
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}

export function ProductsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader action />
      <SkeletonStatGrid count={3} className="mt-6" />
      <div aria-hidden="true" className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-10 w-full sm:max-w-sm" />
        <Skeleton className="h-10 w-full sm:w-56" />
      </div>
      <div aria-hidden="true" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-48 rounded-card" />
        ))}
      </div>
      <div aria-hidden="true" className="mt-8">
        <Skeleton className="h-7 w-48 max-w-full" />
        <Skeleton className="mb-4 mt-0 h-5 w-96 max-w-full" />
        <div className="flex gap-4 overflow-hidden">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-48 w-64 shrink-0" />
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

export function AffiliateLinksSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader action />
      <SkeletonStatGrid count={2} className="mt-6" />
      <SkeletonList className="mt-6" count={3} action />
      <ServiceCardsSkeleton className="mt-8" />
      <Skeleton className="mt-8 h-40 w-full" />
    </SkeletonRegion>
  );
}

/** Grade de cartões de serviço (um por marketplace): nome + selo, linha de status e botão de largura cheia. */
function ServiceCardsSkeleton({ className }: Readonly<{ className?: string }>) {
  return (
    <Card aria-hidden="true" className={className}>
      <CardHeader>
        <Skeleton className="h-5 w-56 max-w-full" />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex flex-col gap-3 rounded-lg border border-border p-4">
              <div className="flex items-start justify-between gap-2">
                <Skeleton className="h-5 w-32 max-w-full" />
                <Skeleton className="h-5 w-20 shrink-0 rounded-full" />
              </div>
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="mt-auto h-11 w-full" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function AutomationsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <div
        aria-hidden="true"
        className="grid w-full max-w-2xl grid-cols-2 gap-1 sm:grid-cols-4 lg:w-auto"
      >
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full lg:w-28" />
        ))}
      </div>
      <SkeletonStatGrid count={3} className="mt-6" />
      <SkeletonCard className="mt-6" lines={4} />
    </SkeletonRegion>
  );
}

export function MonitorSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <Skeleton className="h-10 w-full max-w-prose" />
      <Skeleton className="mt-6 h-14 w-full" />
      <SkeletonCard className="mt-6" lines={5} />
    </SkeletonRegion>
  );
}

export function ReportsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader />
      <div aria-hidden="true" className="mt-6">
        <Skeleton className="h-10 w-full max-w-sm" />
        <div className="mt-2">
          <ReportBodySkeleton />
        </div>
      </div>
    </SkeletonRegion>
  );
}

export function NotificationsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-2xl">
      <SkeletonPageHeader />
      <Card aria-hidden="true" className="mt-6">
        <CardHeader>
          <Skeleton className="h-[18px] w-32" />
        </CardHeader>
        <CardContent>
          <SkeletonList variant="divided" count={4} />
        </CardContent>
      </Card>
    </SkeletonRegion>
  );
}

export function ProfileSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-2xl">
      <SkeletonPageHeader />
      <Card aria-hidden="true" className="mt-6">
        <CardHeader>
          <Skeleton className="h-[18px] w-40" />
        </CardHeader>
        <CardContent>
          <SkeletonList variant="divided" count={3} />
        </CardContent>
      </Card>
      <Card aria-hidden="true" className="mt-6">
        <CardHeader>
          <Skeleton className="h-[18px] w-44" />
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center gap-4">
            <Skeleton className="h-20 w-20 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1">
              <Skeleton className="h-6 w-40 max-w-full" />
              <Skeleton className="h-5 w-56 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-32" />
        </CardContent>
      </Card>
    </SkeletonRegion>
  );
}

export function SettingsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-2xl">
      <SkeletonPageHeader />
      <div aria-hidden="true" className="mt-6 space-y-3">
        {Array.from({ length: 2 }, (_, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-3 rounded-lg border border-border p-4"
          >
            <div className="min-w-0 flex-1">
              <Skeleton className="h-5 w-40 max-w-full" />
              <Skeleton className="mt-1 h-5 w-72 max-w-full" />
            </div>
            <Skeleton className="h-4 w-4 shrink-0" />
          </div>
        ))}
      </div>
      <SkeletonCard className="mt-6" lines={2} />
      <SkeletonCard className="mt-6" lines={2} />
      <SkeletonCard className="mt-6" bodyClassName="h-48 w-full" />
    </SkeletonRegion>
  );
}

/** Cartão de formulário: título, rótulos + campos de altura de `Input` e o botão de salvar. */
function FormCardSkeleton({ fields = 2 }: Readonly<{ fields?: number }>) {
  return (
    <Card aria-hidden="true">
      <CardHeader>
        <Skeleton className="h-[18px] w-40 max-w-full" />
      </CardHeader>
      <CardContent className="space-y-4">
        <SkeletonText lines={2} />
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-9 w-full pointer-coarse:h-11" />
          </div>
        ))}
        <Skeleton className="h-9 w-full sm:w-28 pointer-coarse:h-11" />
      </CardContent>
    </Card>
  );
}

export function CredentialsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-2xl">
      <div aria-hidden="true">
        <BreadcrumbLine />
      </div>
      <SkeletonPageHeader className="mt-4" />
      <div className="mt-6 space-y-6">
        <FormCardSkeleton fields={1} />
        <FormCardSkeleton fields={3} />
      </div>
    </SkeletonRegion>
  );
}

/** Telas em passos (WhatsApp em grupos, bots prontos): cartões empilhados de `max-w-3xl`. */
export function StepCardsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-3xl space-y-6">
      <Skeleton aria-hidden="true" className="h-5 w-72 max-w-full" />
      <SkeletonCard lines={3} />
      <FormCardSkeleton fields={1} />
      <SkeletonCard lines={2} />
    </SkeletonRegion>
  );
}

export function BillingSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-5xl">
      <div aria-hidden="true">
        <BreadcrumbLine />
      </div>
      <SkeletonPageHeader className="mt-4" />
      <div className="mt-6 space-y-6">
        <SkeletonCard lines={3} />
        <SkeletonCard lines={4} />
      </div>
    </SkeletonRegion>
  );
}

/** Grade de canais da hub de /bots: ícone, título, frase curta e situação (mesmo esquema do `BotsHub`). */
function ChannelHubSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-start gap-4 rounded-lg border border-border p-4">
            <Skeleton className="size-10 shrink-0" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-5 w-40 max-w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-3.5 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BotsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-5xl space-y-10">
      <ChannelHubSkeleton />
      <SkeletonPageHeader />
      <Card aria-hidden="true" className="mt-6">
        <CardHeader>
          <Skeleton className="h-[18px] w-48" />
        </CardHeader>
        <CardContent>
          <SkeletonTable rows={3} columns={5} />
        </CardContent>
      </Card>
      <Card aria-hidden="true" className="mt-6">
        <CardHeader>
          <Skeleton className="h-[18px] w-48" />
        </CardHeader>
        <CardContent>
          <SkeletonText lines={3} />
        </CardContent>
      </Card>
    </SkeletonRegion>
  );
}

/** Página de um canal (/bots/telegram, /bots/discord): voltar, cabeçalho com ícone e botão, lista de bots. */
export function ChannelBotsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-3xl space-y-6">
      <Skeleton aria-hidden="true" className="h-11 w-40" />
      <div
        aria-hidden="true"
        className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"
      >
        <div className="flex items-start gap-4">
          <Skeleton className="size-12 shrink-0" />
          <div className="space-y-2">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
        </div>
        <Skeleton className="h-11 w-44 shrink-0" />
      </div>
      <div aria-hidden="true" className="space-y-3">
        <Skeleton className="h-6 w-56" />
        {Array.from({ length: 2 }, (_, i) => (
          <Card key={i}>
            <CardHeader className="pb-2">
              <Skeleton className="h-5 w-48" />
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-11 w-20" />
                <Skeleton className="h-11 w-20" />
                <Skeleton className="h-11 w-20" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Página de um grupo de WhatsApp (/bots/whatsapp/[id]): voltar, título com selo e dois cartões de ação. */
export function GroupBotSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-2xl space-y-6">
      <Skeleton aria-hidden="true" className="h-11 w-48" />
      <div aria-hidden="true" className="space-y-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-5 w-16" />
      </div>
      {Array.from({ length: 2 }, (_, i) => (
        <Card key={i} aria-hidden="true">
          <CardHeader>
            <Skeleton className="h-5 w-40" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-11 w-44" />
          </CardContent>
        </Card>
      ))}
    </SkeletonRegion>
  );
}

/** Home do admin: grade de atalhos (ícone, nome e descrição). */
export function AdminHomeSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader />
      <div aria-hidden="true" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonCard key={i} lines={1} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** Monitoramento do admin: bloco de IA (custo, barra, números) e bloco de saúde. */
export function MonitoringSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader action />
      <div aria-hidden="true" className="mt-6 grid gap-4 lg:grid-cols-2">
        <SkeletonCard lines={4} />
        <SkeletonCard lines={3} />
      </div>
    </SkeletonRegion>
  );
}

/** Lista administrativa com busca/filtro e tabela (usuários). */
export function UsersSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader action />
      <div aria-hidden="true" className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-10 w-full sm:max-w-sm" />
        <Skeleton className="h-10 w-full sm:w-40" />
      </div>
      <Card aria-hidden="true" className="mt-6">
        <CardContent className="pt-6">
          <SkeletonTable rows={6} columns={5} />
        </CardContent>
      </Card>
    </SkeletonRegion>
  );
}

/** Moderação de produtos: métricas, filtros e lista de cartões. */
export function AdminProductsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader />
      <SkeletonStatGrid count={3} className="mt-6" />
      <div aria-hidden="true" className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-10 w-full sm:max-w-sm" />
        <Skeleton className="h-10 w-full sm:w-48" />
      </div>
      <SkeletonList className="mt-6" count={4} action />
    </SkeletonRegion>
  );
}

/** Cupons (usuário e admin): métricas e tabela/lista. */
export function CouponsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader action />
      <SkeletonStatGrid count={3} className="mt-6" />
      <Card aria-hidden="true" className="mt-6">
        <CardHeader>
          <Skeleton className="h-[18px] w-48" />
        </CardHeader>
        <CardContent>
          <SkeletonTable rows={5} columns={4} />
        </CardContent>
      </Card>
    </SkeletonRegion>
  );
}

/** Fila de chamados: filtros e lista (admin e staff). */
export function TicketsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader />
      <div aria-hidden="true" className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-10 w-full sm:w-48" />
        <Skeleton className="h-10 w-full sm:w-48" />
      </div>
      <SkeletonList className="mt-6" count={5} />
    </SkeletonRegion>
  );
}

/** Staff / suporte: busca de usuário e fila de chamados. */
export function StaffSupportSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="space-y-6">
      <SkeletonCard lines={2} />
      <SkeletonList count={4} />
    </SkeletonRegion>
  );
}

/** Staff / analytics: logs de automação e relatório. */
export function StaffAnalyticsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="space-y-6">
      <Card aria-hidden="true">
        <CardHeader>
          <Skeleton className="h-[18px] w-48" />
        </CardHeader>
        <CardContent>
          <SkeletonTable rows={5} columns={4} />
        </CardContent>
      </Card>
      <ReportBodySkeleton />
    </SkeletonRegion>
  );
}

/** Compor: três cartões empilhados. */
export function ComposeSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <div className="max-w-3xl space-y-6">
        <SkeletonPageHeader />
        <SkeletonCard lines={3} />
        <SkeletonCard lines={5} />
        <SkeletonCard lines={3} />
      </div>
    </SkeletonRegion>
  );
}

/** Feedback: filtro e lista de avaliações. */
export function FeedbackSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <SkeletonPageHeader />
      <div aria-hidden="true" className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-10 w-full sm:max-w-sm" />
        <Skeleton className="h-10 w-full sm:w-40" />
      </div>
      <SkeletonList className="mt-6" count={4} />
    </SkeletonRegion>
  );
}

/** Telas "em breve" (PendingFeature): cabeçalho e um cartão de texto. */
export function PendingSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-3xl">
      <SkeletonPageHeader />
      <SkeletonCard className="mt-6" lines={3} />
    </SkeletonRegion>
  );
}

/** Grade de cartões do hub de afiliações (mesmas colunas da tela carregada). */
export function AffiliationsGridSkeleton({ count = 6 }: Readonly<{ count?: number }>) {
  return (
    <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} lines={2} />
      ))}
    </div>
  );
}

/** Afiliações: cabeçalho, aviso e a grade de cartões por loja. */
export function AffiliationsSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="space-y-6">
      <SkeletonPageHeader />
      <Skeleton aria-hidden="true" className="h-12 w-full" />
      <AffiliationsGridSkeleton />
    </SkeletonRegion>
  );
}

/**
 * Login e cadastro: selo da logo, título, campos e botão dentro do cartão de `max-w-md` (mesmo contêiner
 * dos formulários), para a troca pelo formulário real não pular. Fica fora do `DashboardShell`.
 */
export function AuthFormSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion
      label={label}
      className="flex min-h-dvh items-center justify-center px-gutter py-8"
    >
      <Card className="w-full max-w-md overflow-hidden border">
        <CardHeader className="items-center space-y-3 pb-8 pt-10">
          <Skeleton className="size-12 rounded-xl" />
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </CardHeader>
        <CardContent className="space-y-4 pb-10">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <div className="flex items-center gap-3 pt-2">
            <Skeleton className="h-px flex-1" />
            <Skeleton className="h-3 w-8" />
            <Skeleton className="h-px flex-1" />
          </div>
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    </SkeletonRegion>
  );
}

/** Página pública de preços: título centralizado e a grade de cartões de plano. */
export function PricingSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-7xl px-gutter py-section">
      <div aria-hidden="true" className="mx-auto flex max-w-2xl flex-col items-center gap-3">
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </div>
      <Skeleton aria-hidden="true" className="mx-auto mt-8 h-12 w-48" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <SkeletonCard key={i} lines={5} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

/**
 * Página pública de conteúdo (termos, privacidade, ajuda, estado, artigo): título, introdução e blocos de
 * texto na largura de leitura (`max-w-3xl`). Com `cards`, troca os blocos por uma grade (lista do blog).
 */
export function ContentPageSkeleton({
  label,
  cards = false,
}: PageSkeletonProps & Readonly<{ cards?: boolean }>) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-3xl px-gutter py-section">
      <div aria-hidden="true">
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="mt-4 h-5 w-full max-w-xl" />
      </div>
      {cards ? (
        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <SkeletonCard key={i} lines={3} />
          ))}
        </div>
      ) : (
        <div className="mt-10 space-y-8">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} aria-hidden="true">
              <Skeleton className="h-6 w-48" />
              <SkeletonText lines={4} className="mt-3" />
            </div>
          ))}
        </div>
      )}
    </SkeletonRegion>
  );
}

/** Suporte no painel: título, quatro atalhos em grade de 2 e o formulário de chamado. */
export function SupportSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="mx-auto max-w-4xl">
      <Skeleton aria-hidden="true" className="h-9 w-72 max-w-full" />
      <Skeleton aria-hidden="true" className="mt-3 h-5 w-full max-w-prose" />
      <div aria-hidden="true" className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="mt-12 border-t border-border pt-12">
        <FormCardSkeleton fields={2} />
      </div>
    </SkeletonRegion>
  );
}

/** Conexões do MCP: descrição, busca com filtros e a grade de cartões de integração. */
export function McpSkeleton({ label }: PageSkeletonProps) {
  return (
    <SkeletonRegion label={label} className="space-y-6">
      <Skeleton aria-hidden="true" className="h-5 w-96 max-w-full" />
      <div aria-hidden="true" className="flex flex-wrap gap-4">
        <Skeleton className="h-10 w-full sm:w-64" />
        <Skeleton className="h-10 w-72 max-w-full" />
      </div>
      <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 7 }, (_, i) => (
          <Card key={i}>
            <CardContent className="space-y-4 p-4">
              <div className="flex items-center gap-3">
                <Skeleton className="size-10 shrink-0" />
                <Skeleton className="h-5 w-32 max-w-full" />
              </div>
              <div className="flex items-center justify-between">
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-9 w-24" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </SkeletonRegion>
  );
}
