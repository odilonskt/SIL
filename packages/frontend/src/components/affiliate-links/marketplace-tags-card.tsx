"use client";

import { useState } from "react";

import { getMarketplaceLogo } from "@/components/affiliations/affiliation-status";
import { Badge } from "@/components/ui/badge";
import { BrandLabel } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedbackDialog } from "@/components/ui/feedback-dialog";

import { MarketplaceKeysDialog } from "./marketplace-keys-dialog";
import {
  MARKETPLACE_LABEL,
  SUPPORTED_MARKETPLACES,
  type MarketplaceTag,
  type SupportedMarketplace,
} from "./types";

interface MarketplaceTagsCardProps {
  tags: MarketplaceTag[];
  onSaved: () => void;
}

/**
 * Um card por serviço (marketplace ou API de afiliado). Cada um mostra se as chaves já estão salvas e abre um modal
 * próprio para configurar. As chaves nunca voltam para a tela: só a data do último salvamento.
 */
export function MarketplaceTagsCard({ tags, onSaved }: Readonly<MarketplaceTagsCardProps>) {
  const [active, setActive] = useState<SupportedMarketplace | null>(null);
  const [savedFor, setSavedFor] = useState<SupportedMarketplace | null>(null);

  const savedAt = (mp: SupportedMarketplace): string | null => {
    const tag = tags.find((t) => t.marketplace === mp);
    return tag ? new Date(tag.updatedAt).toLocaleDateString("pt-BR") : null;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Seus serviços de afiliado</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Configure as chaves de cada serviço antes de gerar links dele.
        </p>

        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SUPPORTED_MARKETPLACES.map((mp) => {
            const name = MARKETPLACE_LABEL[mp];
            const date = savedAt(mp);
            return (
              <li key={mp} className="flex flex-col gap-3 rounded-lg border border-border p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 text-sm font-medium">
                    <BrandLabel name={name} src={getMarketplaceLogo(mp)} />
                  </h3>
                  {date ? (
                    <Badge variant="secondary">Configurado</Badge>
                  ) : (
                    <Badge variant="outline">Não configurado</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {date ? `Salvo em ${date}` : "Sem chaves salvas"}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-auto min-h-11 w-full"
                  aria-label={`${date ? "Alterar" : "Configurar"} chaves de ${name}`}
                  onClick={() => setActive(mp)}
                >
                  {date ? "Alterar chaves" : "Configurar"}
                </Button>
              </li>
            );
          })}
        </ul>
      </CardContent>

      {active && (
        <MarketplaceKeysDialog
          marketplace={active}
          open
          onOpenChange={(open) => {
            if (!open) setActive(null);
          }}
          onSaved={(mp) => {
            setActive(null);
            setSavedFor(mp);
            onSaved();
          }}
        />
      )}

      <FeedbackDialog
        open={savedFor !== null}
        onOpenChange={(open) => {
          if (!open) setSavedFor(null);
        }}
        variant="success"
        title={savedFor ? `Chaves de ${MARKETPLACE_LABEL[savedFor]} salvas` : ""}
        description="Você já pode gerar links dessa loja."
        actionLabel="Entendi"
      />
    </Card>
  );
}
