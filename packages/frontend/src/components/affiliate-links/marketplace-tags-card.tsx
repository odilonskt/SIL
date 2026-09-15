"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { useState } from "react";
import { MARKETPLACE_LABEL, SUPPORTED_MARKETPLACES, type Marketplace, type MarketplaceTag } from "./types";

interface MarketplaceTagsCardProps {
  tags: MarketplaceTag[];
  onSaved: () => void;
}

export function MarketplaceTagsCard({ tags, onSaved }: MarketplaceTagsCardProps) {
  const [marketplace, setMarketplace] = useState<Marketplace>("MERCADO_LIVRE");
  const [affiliateTag, setAffiliateTag] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    if (!affiliateTag.trim()) {
      setError("Informe seu ID de afiliado");
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      await api.put("/marketplace-tags", { marketplace, affiliateTag: affiliateTag.trim() });
      setAffiliateTag("");
      onSaved();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o ID de afiliado"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Seus IDs de afiliado</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Necessário configurar antes de gerar links para cada marketplace.
        </p>

        {tags.length > 0 && (
          <ul className="divide-y divide-border rounded-md border">
            {tags.map((tag) => (
              <li key={tag.id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span className="font-medium">{MARKETPLACE_LABEL[tag.marketplace]}</span>
                <span className="text-muted-foreground">{tag.affiliateTag}</span>
              </li>
            ))}
          </ul>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Label className="mb-2 block text-sm font-medium">Marketplace</Label>
            <Select value={marketplace} onValueChange={(v) => setMarketplace(v as Marketplace)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SUPPORTED_MARKETPLACES.map((mp) => (
                  <SelectItem key={mp} value={mp}>
                    {MARKETPLACE_LABEL[mp]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1">
            <Label htmlFor="affiliateTag" className="mb-2 block text-sm font-medium">
              Seu ID de afiliado
            </Label>
            <Input
              id="affiliateTag"
              value={affiliateTag}
              onChange={(e) => setAffiliateTag(e.target.value)}
              disabled={isSaving}
            />
          </div>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
