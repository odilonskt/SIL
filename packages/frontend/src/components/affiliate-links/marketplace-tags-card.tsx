"use client";

import { useState } from "react";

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

import {
  AWIN_MARKETPLACES,
  MARKETPLACE_LABEL,
  OWN_API_CREDENTIAL_FIELDS,
  SUPPORTED_MARKETPLACES,
  type Marketplace,
  type MarketplaceTag,
} from "./types";

interface MarketplaceTagsCardProps {
  tags: MarketplaceTag[];
  onSaved: () => void;
}

export function MarketplaceTagsCard({ tags, onSaved }: Readonly<MarketplaceTagsCardProps>) {
  const [marketplace, setMarketplace] = useState<Marketplace>("MERCADO_LIVRE");
  const [affiliateTag, setAffiliateTag] = useState("");
  const [awinApiToken, setAwinApiToken] = useState("");
  const [awinPublisherId, setAwinPublisherId] = useState("");
  const [awinAdvertiserId, setAwinAdvertiserId] = useState("");
  const [ownValues, setOwnValues] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const isAwin = AWIN_MARKETPLACES.includes(marketplace as (typeof AWIN_MARKETPLACES)[number]);

  const ownFields = OWN_API_CREDENTIAL_FIELDS[marketplace as keyof typeof OWN_API_CREDENTIAL_FIELDS];

  const handleSave = async () => {
    let credential: string;
    if (ownFields) {
      if (ownFields.some((f) => f.required && !ownValues[f.key]?.trim())) {
        setError(`Preencha todas as chaves de ${MARKETPLACE_LABEL[marketplace]}`);
        return;
      }
      credential = JSON.stringify(
        Object.fromEntries(ownFields.map((f) => [f.key, (ownValues[f.key] ?? "").trim()])),
      );
    } else if (isAwin) {
      if (!awinApiToken.trim() || !awinPublisherId.trim() || !awinAdvertiserId.trim()) {
        setError("Informe o token da API, o Publisher ID e o Advertiser ID da Awin");
        return;
      }
      credential = JSON.stringify({
        apiToken: awinApiToken.trim(),
        publisherId: awinPublisherId.trim(),
        advertiserId: awinAdvertiserId.trim(),
      });
    } else {
      if (!affiliateTag.trim()) {
        setError("Informe seu ID de afiliado");
        return;
      }
      credential = affiliateTag.trim();
    }

    setIsSaving(true);
    setError("");
    try {
      await api.put("/marketplace-tags", { marketplace, affiliateTag: credential });
      setAffiliateTag("");
      setAwinApiToken("");
      setAwinPublisherId("");
      setAwinAdvertiserId("");
      setOwnValues({});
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
                <span className="text-muted-foreground">Configurado</span>
              </li>
            ))}
          </ul>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="space-y-3">
          <div>
            <Label htmlFor="marketplace-tag-select" className="mb-2 block text-sm font-medium">
              Marketplace
            </Label>
            <Select
              value={marketplace}
              onValueChange={(v) => {
                setMarketplace(v as Marketplace);
                setOwnValues({});
              }}
            >
              <SelectTrigger id="marketplace-tag-select">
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

          {ownFields ? (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">
                Chaves da sua conta de afiliado em {MARKETPLACE_LABEL[marketplace]}. Ficam cifradas e
                não são exibidas de novo; para trocar, salve novamente.
              </p>
              {ownFields.map((f) => (
                <div key={f.key}>
                  <Label htmlFor={`own-${f.key}`} className="mb-2 block text-sm font-medium">
                    {f.label}
                  </Label>
                  <Input
                    id={`own-${f.key}`}
                    type={f.secret ? "password" : "text"}
                    autoComplete="off"
                    value={ownValues[f.key] ?? ""}
                    onChange={(e) => setOwnValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    disabled={isSaving}
                  />
                </div>
              ))}
              <Button
                onClick={() => {
                  void handleSave();
                }}
                disabled={isSaving}
                className="w-full sm:w-auto"
              >
                {isSaving ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          ) : isAwin ? (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">
                {marketplace === "AWIN_OUTRAS" ? (
                  <>
                    Use esta opção pra qualquer outra loja aprovada na sua conta Awin (fora as já
                    listadas acima). Gere o token em{" "}
                    <a
                      href="https://ui.awin.com/awin-api"
                      target="_blank"
                      rel="noreferrer"
                      className="text-foreground underline underline-offset-4 hover:no-underline"
                    >
                      ui.awin.com/awin-api
                    </a>{" "}
                    e pegue o Advertiser ID da loja no seu painel Awin. Só dá pra configurar uma
                    loja &quot;outras&quot; por vez aqui — pra mais de uma, peça pra gente adicionar
                    a loja como uma opção própria na lista.
                  </>
                ) : (
                  <>
                    {MARKETPLACE_LABEL[marketplace]} não tem API própria de afiliados — o programa
                    roda pela Awin. Gere o token em{" "}
                    <a
                      href="https://ui.awin.com/awin-api"
                      target="_blank"
                      rel="noreferrer"
                      className="text-foreground underline underline-offset-4 hover:no-underline"
                    >
                      ui.awin.com/awin-api
                    </a>{" "}
                    e pegue o Advertiser ID de {MARKETPLACE_LABEL[marketplace]} no seu painel Awin.
                  </>
                )}
              </p>
              <div>
                <Label htmlFor="awinApiToken" className="mb-2 block text-sm font-medium">
                  Token da API (OAuth2)
                </Label>
                <Input
                  id="awinApiToken"
                  value={awinApiToken}
                  onChange={(e) => setAwinApiToken(e.target.value)}
                  disabled={isSaving}
                />
              </div>
              <div>
                <Label htmlFor="awinPublisherId" className="mb-2 block text-sm font-medium">
                  Publisher ID
                </Label>
                <Input
                  id="awinPublisherId"
                  value={awinPublisherId}
                  onChange={(e) => setAwinPublisherId(e.target.value)}
                  disabled={isSaving}
                />
              </div>
              <div>
                <Label htmlFor="awinAdvertiserId" className="mb-2 block text-sm font-medium">
                  Advertiser ID ({MARKETPLACE_LABEL[marketplace]})
                </Label>
                <Input
                  id="awinAdvertiserId"
                  value={awinAdvertiserId}
                  onChange={(e) => setAwinAdvertiserId(e.target.value)}
                  disabled={isSaving}
                />
              </div>
              <Button
                onClick={() => {
                  void handleSave();
                }}
                disabled={isSaving}
                className="w-full sm:w-auto"
              >
                {isSaving ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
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
              <Button
                onClick={() => {
                  void handleSave();
                }}
                disabled={isSaving}
              >
                {isSaving ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
