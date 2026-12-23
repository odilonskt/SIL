"use client";

import { useCallback, useEffect, useState } from "react";

import { Megaphone, MoreHorizontal, Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { ChannelLogo } from "@/components/brand/platform-logo";
import { AutomationsSkeleton } from "@/components/skeletons/page-skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonList, SkeletonRegion } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { AssistedPostsSection } from "./assisted-posts-section";
import { AutomationWizard } from "./automation-wizard";
import { BotLogsSection } from "./bot-logs-section";
import { CampaignEditDialog } from "./campaign-edit-dialog";
import { ConnectionsSection } from "./connections-section";
import { PendingPostsSection } from "./pending-posts-section";
import { TemplatesSection } from "./templates-section";
import {
  APPROVAL_MODE_LABEL,
  PLATFORM_LABEL,
  STATUS_LABEL,
  type Campaign,
  type CampaignStatus,
  type ContentTemplate,
  type ProductOption,
  type SocialConnection,
} from "./types";

const STATUS_VARIANT: Record<CampaignStatus, "default" | "secondary" | "destructive" | "outline"> =
  {
    DRAFT: "secondary",
    ACTIVE: "default",
    PAUSED: "outline",
    FAILED: "destructive",
    COMPLETED: "outline",
  };

const TIKTOK_STATUS_MESSAGE: Record<string, { text: string; destructive: boolean }> = {
  connected: { text: "TikTok Shop conectado com sucesso.", destructive: false },
  error: { text: "Erro ao conectar o TikTok Shop. Tente novamente.", destructive: true },
  invalid_state: {
    text: "A conexão com o TikTok Shop expirou ou é inválida. Tente novamente.",
    destructive: true,
  },
};

export function AutomationsPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tiktokStatus = searchParams.get("tiktok");
  const presetId = searchParams.get("preset");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [templates, setTemplates] = useState<ContentTemplate[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [tiktokMessage, setTiktokMessage] = useState<{ text: string; destructive: boolean } | null>(
    null
  );

  const loadCampaigns = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get<Campaign[]>("/campaigns");
      setCampaigns(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar automações"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadConnections = useCallback(async () => {
    try {
      const response = await api.get<SocialConnection[]>("/automation/connections");
      setConnections(response.data);
    } catch {
      // Seção de canais fica vazia — não é crítico pro resto da página.
    }
  }, []);

  const loadTemplates = useCallback(async () => {
    try {
      const response = await api.get<ContentTemplate[]>("/content-templates");
      setTemplates(response.data);
    } catch {
      // Seção de templates fica vazia — não é crítico pro resto da página.
    }
  }, []);

  useEffect(() => {
    if (!user) {
      return;
    }
    void loadCampaigns();
    void loadConnections();
    void loadTemplates();
    api
      .get<{ products: ProductOption[] }>("/products", { params: { limit: 1 } })
      .then((r) => setProducts(r.data.products))
      .catch(() => {});
  }, [user, loadCampaigns, loadConnections, loadTemplates]);

  useEffect(() => {
    if (!tiktokStatus) {
      return;
    }
    setTiktokMessage(TIKTOK_STATUS_MESSAGE[tiktokStatus] ?? null);
    if (tiktokStatus === "connected") {
      void loadConnections();
    }
    // Limpa o parâmetro da URL pra não reexibir o aviso num refresh, mas o
    // texto já foi salvo em state acima, então continua visível.
    router.replace("/automations");
  }, [tiktokStatus, loadConnections, router]);

  const runAction = async (campaign: Campaign, action: "activate" | "pause" | "run-once") => {
    setActionError(null);
    setPendingAction(`${campaign.id}:${action}`);
    try {
      const method = action === "run-once" ? "post" : "patch";
      const path =
        action === "run-once"
          ? `/campaigns/${campaign.id}/run-once`
          : `/campaigns/${campaign.id}/${action}`;
      await api[method](path);
      await loadCampaigns();
    } catch (err) {
      setActionError(getApiErrorMessage(err, "Erro ao executar a ação"));
    } finally {
      setPendingAction(null);
    }
  };

  if (isAuthLoading) {
    return <AutomationsSkeleton />;
  }

  if (!user) {
    return <SessionRequired message="Você precisa estar logado para configurar automações." />;
  }

  return (
    <div>
      <PageHeader
        description="Configure a divulgação automática de links de afiliado no Telegram e WhatsApp"
        action={
          <Button onClick={() => setIsWizardOpen(true)}>
            <Plus className="me-2 h-4 w-4" aria-hidden="true" />
            Nova automação
          </Button>
        }
      />

      {tiktokMessage && (
        <Alert variant={tiktokMessage.destructive ? "destructive" : "default"} className="mt-4">
          <AlertDescription>{tiktokMessage.text}</AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {actionError && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      <div className="mt-6">
        <PendingPostsSection />
        <AssistedPostsSection />
      </div>

      <div className="mt-6">
        {isLoading && (
          <SkeletonRegion>
            <SkeletonList count={2} />
          </SkeletonRegion>
        )}
        {!isLoading && campaigns.length === 0 && (
          <EmptyState
            icon={Megaphone}
            title="Nenhuma automação configurada ainda."
            description="Uma automação publica seus links no canal conectado, no intervalo que você escolher. Comece por Nova automação."
            as="h2"
          />
        )}
        {!isLoading && campaigns.length > 0 && (
          <ul className="stagger-in space-y-4">
            {campaigns.map((campaign) => (
              <li key={campaign.id}>
                <Card>
                  <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{campaign.name}</span>
                        <Badge variant={STATUS_VARIANT[campaign.status]}>
                          {STATUS_LABEL[campaign.status]}
                        </Badge>
                        <Badge variant="outline">
                          <ChannelLogo
                            platform={campaign.connection.platform}
                            label={PLATFORM_LABEL[campaign.connection.platform]}
                            size={24}
                            withName
                            muted={!campaign.connection.isActive}
                          />
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {campaign.products.length} produto(s) · a cada {campaign.intervalMinutes}{" "}
                        min · {APPROVAL_MODE_LABEL[campaign.approvalMode]}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={pendingAction === `${campaign.id}:run-once`}
                        onClick={() => void runAction(campaign, "run-once")}
                      >
                        Publicar agora
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Ações de ${campaign.name}`}
                          >
                            Ações
                            <MoreHorizontal className="ms-2 h-4 w-4" aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {campaign.status === "ACTIVE" ? (
                            <DropdownMenuItem
                              disabled={pendingAction === `${campaign.id}:pause`}
                              onClick={() => void runAction(campaign, "pause")}
                            >
                              Pausar
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              disabled={pendingAction === `${campaign.id}:activate`}
                              onClick={() => void runAction(campaign, "activate")}
                            >
                              Ativar
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => setEditingCampaign(campaign)}>
                            Editar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-8 space-y-6">
        <ConnectionsSection
          connections={connections}
          onChanged={() => {
            void loadConnections();
            void loadCampaigns();
          }}
        />
        <BotLogsSection connections={connections} />
        <TemplatesSection
          templates={templates}
          previewProduct={products[0]}
          initialPresetId={presetId}
          onChanged={() => void loadTemplates()}
        />
      </div>

      <AutomationWizard
        open={isWizardOpen}
        onOpenChange={(next) => {
          setIsWizardOpen(next);
          if (!next) {
            // O wizard permite conectar canal/criar template sem terminar a
            // automação — atualiza as seções mesmo que ele só seja fechado.
            void loadConnections();
            void loadTemplates();
          }
        }}
        onCreated={() => void loadCampaigns()}
      />

      <CampaignEditDialog
        campaign={editingCampaign}
        onOpenChange={(open) => {
          if (!open) {
            setEditingCampaign(null);
          }
        }}
        onSaved={() => void loadCampaigns()}
      />
    </div>
  );
}
