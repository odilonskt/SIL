"use client";

import { useState } from "react";

import { getMarketplaceLogo } from "@/components/affiliations/affiliation-status";
import { Badge } from "@/components/ui/badge";
import { BrandLabel } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, interactiveCard } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

import { MarketplaceTagsCard } from "./marketplace-tags-card";
import {
  MARKETPLACE_LABEL,
  SUPPORTED_MARKETPLACES,
  type Marketplace,
  type MarketplaceTag,
} from "./types";

interface MarketplaceKeyCardsProps {
  tags: MarketplaceTag[];
  onSaved: () => void;
}

/**
 * Um card por tipo de link de afiliado (loja). Cada card mostra se a chave já está configurada e abre um
 * modal só com o formulário daquela loja. As chaves nunca voltam preenchidas: o modal mostra só a máscara
 * da última salva, e salvar de novo troca a chave.
 */
export function MarketplaceKeyCards({ tags, onSaved }: Readonly<MarketplaceKeyCardsProps>) {
  const [open, setOpen] = useState<Marketplace | null>(null);
  const configured = new Set(tags.map((tag) => tag.marketplace));

  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2">
        {SUPPORTED_MARKETPLACES.map((marketplace) => {
          const name = MARKETPLACE_LABEL[marketplace];
          const isConfigured = configured.has(marketplace);
          return (
            <li key={marketplace}>
              <Card
                interactive
                className={cn("flex items-center justify-between gap-3 p-4", interactiveCard)}
              >
                <div className="min-w-0 space-y-2">
                  <BrandLabel name={name} src={getMarketplaceLogo(marketplace)} />
                  <Badge dot variant={isConfigured ? "success" : "outline"}>
                    {isConfigured ? "Configurado" : "Não configurado"}
                  </Badge>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  aria-haspopup="dialog"
                  aria-label={`${isConfigured ? "Trocar chave de" : "Configurar"} ${name}`}
                  onClick={() => setOpen(marketplace)}
                >
                  {isConfigured ? "Trocar chave" : "Configurar"}
                </Button>
              </Card>
            </li>
          );
        })}
      </ul>

      <Dialog open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>Chave de {MARKETPLACE_LABEL[open]}</DialogTitle>
                <DialogDescription>
                  Fica cifrada e só você vê. Para trocar, salve de novo.
                </DialogDescription>
              </DialogHeader>
              <MarketplaceTagsCard bare fixedMarketplace={open} tags={tags} onSaved={onSaved} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
