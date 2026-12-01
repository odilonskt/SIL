"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { getMarketplaceLogo } from "@/components/affiliations/affiliation-status";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BrandLabel } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ExternalLink } from "@/components/ui/external-link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SecretInput } from "@/components/ui/secret-input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { maskSecret } from "@/lib/mask-secret";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import {
  AWIN_MARKETPLACES,
  MARKETPLACE_HELP_URL,
  MARKETPLACE_LABEL,
  OWN_API_CREDENTIAL_FIELDS,
  SUPPORTED_MARKETPLACES,
  type Marketplace,
  type MarketplaceTag,
} from "./types";

interface MarketplaceTagsCardProps {
  tags: MarketplaceTag[];
  onSaved: () => void;
  /** Trava a loja (some o seletor): usado no modal de cada card da página de credenciais. */
  fixedMarketplace?: Marketplace;
  /** Só o formulário, sem a moldura do Card, a lista de lojas e o texto de abertura. */
  bare?: boolean;
}

function Shell({ bare, children }: Readonly<{ bare: boolean; children: React.ReactNode }>) {
  if (bare) return <div className="space-y-4">{children}</div>;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Seus IDs de afiliado</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

export function MarketplaceTagsCard({
  tags,
  onSaved,
  fixedMarketplace,
  bare = false,
}: Readonly<MarketplaceTagsCardProps>) {
  const [marketplace, setMarketplace] = useState<Marketplace>(fixedMarketplace ?? "MERCADO_LIVRE");
  const [affiliateTag, setAffiliateTag] = useState("");
  const [awinApiToken, setAwinApiToken] = useState("");
  const [awinPublisherId, setAwinPublisherId] = useState("");
  const [awinAdvertiserId, setAwinAdvertiserId] = useState("");
  const [ownValues, setOwnValues] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  // Só a máscara (4 últimos) da chave recém-salva; o valor digitado nunca fica guardado depois do envio.
  const [saved, setSaved] = useState<{ store: string; mask: string | null } | null>(null);
  const t = useTranslations("Credentials");
  const errorRef = useFocusOnError<HTMLDivElement>(error);

  const isAwin = AWIN_MARKETPLACES.includes(marketplace as (typeof AWIN_MARKETPLACES)[number]);

  const ownFields =
    OWN_API_CREDENTIAL_FIELDS[marketplace as keyof typeof OWN_API_CREDENTIAL_FIELDS];

  const awinFilled = [awinApiToken, awinPublisherId, awinAdvertiserId].every((v) => v.trim());
  let canSave = affiliateTag.trim() !== "";
  if (ownFields) {
    canSave = ownFields.every((f) => !f.required || Boolean(ownValues[f.key]?.trim()));
  } else if (isAwin) {
    canSave = awinFilled;
  }
  const helpUrl = MARKETPLACE_HELP_URL[marketplace as keyof typeof MARKETPLACE_HELP_URL];

  const handleSave = async () => {
    const secretField = ownFields?.find((f) => f.secret);
    let mask: string | null = null;
    if (secretField) {
      mask = maskSecret(ownValues[secretField.key] ?? "");
    } else if (isAwin) {
      mask = maskSecret(awinApiToken);
    }
    const store = MARKETPLACE_LABEL[marketplace];
    let credential: string;
    if (ownFields) {
      if (ownFields.some((f) => f.required && !ownValues[f.key]?.trim())) {
        setError(`Preencha todas as chaves de ${MARKETPLACE_LABEL[marketplace]}`);
        return;
      }
      credential = JSON.stringify(
        Object.fromEntries(ownFields.map((f) => [f.key, (ownValues[f.key] ?? "").trim()]))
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
    setSaved(null);
    try {
      await api.put("/marketplace-tags", { marketplace, affiliateTag: credential });
      setAffiliateTag("");
      setAwinApiToken("");
      setAwinPublisherId("");
      setAwinAdvertiserId("");
      setOwnValues({});
      setSaved({ store, mask });
      onSaved();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o ID de afiliado"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Shell bare={bare}>
        {!bare && (
          <p className="text-sm text-muted-foreground">
            Necessário configurar antes de gerar links para cada marketplace.
          </p>
        )}

        {!bare && tags.length > 0 && (
          <ul className="divide-y divide-border rounded-md border">
            {tags.map((tag) => (
              <li key={tag.id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span className="min-w-0 font-medium">
                  <BrandLabel
                    name={MARKETPLACE_LABEL[tag.marketplace]}
                    src={getMarketplaceLogo(tag.marketplace)}
                  />
                </span>
                <span className="text-muted-foreground">Configurado</span>
              </li>
            ))}
          </ul>
        )}

        {error && (
          <Alert ref={errorRef} tabIndex={-1} variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {saved && (
          <Alert role="status" variant="success">
            <AlertDescription>
              {saved.mask
                ? t("savedMasked", { store: saved.store, mask: saved.mask })
                : t("saved", { store: saved.store })}
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-3">
          {!fixedMarketplace && (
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
                <SelectGroup>
                  <SelectLabel>{t("marketplaces")}</SelectLabel>
                  {SUPPORTED_MARKETPLACES.map((mp) => (
                    <SelectItem key={mp} value={mp}>
                      <BrandLabel name={MARKETPLACE_LABEL[mp]} src={getMarketplaceLogo(mp)} />
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          )}

          {helpUrl && (
            <p className="text-xs text-muted-foreground">
              {t("helpWhere", { store: MARKETPLACE_LABEL[marketplace] })}{" "}
              <ExternalLink href={helpUrl}>{t("helpLink")}</ExternalLink>
            </p>
          )}

          {ownFields && (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">
                Chaves da sua conta de afiliado em {MARKETPLACE_LABEL[marketplace]}. Ficam cifradas
                e não são exibidas de novo; para trocar, salve novamente.
              </p>
              {ownFields.map((f) => (
                <div key={f.key}>
                  <Label htmlFor={`own-${f.key}`} className="mb-2 block text-sm font-medium">
                    {f.label}
                  </Label>
                  {f.secret ? (
                    <SecretInput
                      id={`own-${f.key}`}
                      fieldLabel={f.label}
                      value={ownValues[f.key] ?? ""}
                      onChange={(e) =>
                        setOwnValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                      }
                      disabled={isSaving}
                    />
                  ) : (
                    <Input
                      id={`own-${f.key}`}
                      autoComplete="off"
                      maxLength={256}
                      value={ownValues[f.key] ?? ""}
                      onChange={(e) =>
                        setOwnValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                      }
                      disabled={isSaving}
                    />
                  )}
                </div>
              ))}
              <Button
                onClick={() => {
                  void handleSave();
                }}
                disabled={isSaving || !canSave}
                aria-describedby={canSave ? undefined : "tag-blocked-reason"}
                className="w-full sm:w-auto"
              >
                {isSaving ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          )}

          {!ownFields && isAwin && (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">
                {marketplace === "AWIN_OUTRAS" ? (
                  <>
                    Use esta opção pra qualquer outra loja aprovada na sua conta Awin (fora as já
                    listadas acima). Gere o token em{" "}
                    <ExternalLink href="https://ui.awin.com/awin-api">
                      ui.awin.com/awin-api
                    </ExternalLink>{" "}
                    e pegue o Advertiser ID da loja no seu painel Awin. Só dá pra configurar uma
                    loja &quot;outras&quot; por vez aqui — pra mais de uma, peça pra gente adicionar
                    a loja como uma opção própria na lista.
                  </>
                ) : (
                  <>
                    {MARKETPLACE_LABEL[marketplace]} não tem API própria de afiliados — o programa
                    roda pela Awin. Gere o token em{" "}
                    <ExternalLink href="https://ui.awin.com/awin-api">
                      ui.awin.com/awin-api
                    </ExternalLink>{" "}
                    e pegue o Advertiser ID de {MARKETPLACE_LABEL[marketplace]} no seu painel Awin.
                  </>
                )}
              </p>
              <div>
                <Label htmlFor="awinApiToken" className="mb-2 block text-sm font-medium">
                  Token da API (OAuth2)
                </Label>
                <SecretInput
                  id="awinApiToken"
                  fieldLabel="Token da API (OAuth2)"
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
                  maxLength={32}
                  inputMode="numeric"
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
                  maxLength={32}
                  inputMode="numeric"
                  value={awinAdvertiserId}
                  onChange={(e) => setAwinAdvertiserId(e.target.value)}
                  disabled={isSaving}
                />
              </div>
              <Button
                onClick={() => {
                  void handleSave();
                }}
                disabled={isSaving || !canSave}
                aria-describedby={canSave ? undefined : "tag-blocked-reason"}
                className="w-full sm:w-auto"
              >
                {isSaving ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          )}

          {!ownFields && !isAwin && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Label htmlFor="affiliateTag" className="mb-2 block text-sm font-medium">
                  Seu ID de afiliado
                </Label>
                <Input
                  id="affiliateTag"
                  maxLength={100}
                  value={affiliateTag}
                  onChange={(e) => setAffiliateTag(e.target.value)}
                  disabled={isSaving}
                />
              </div>
              <Button
                onClick={() => {
                  void handleSave();
                }}
                disabled={isSaving || !canSave}
                aria-describedby={canSave ? undefined : "tag-blocked-reason"}
              >
                {isSaving ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          )}
          {!canSave && (
            <p id="tag-blocked-reason" className="text-xs text-muted-foreground">
              {t("fillRequired")}
            </p>
          )}
        </div>
    </Shell>
  );
}
