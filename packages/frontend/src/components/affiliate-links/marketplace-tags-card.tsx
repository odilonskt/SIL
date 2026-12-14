"use client";

import { useState } from "react";

import { Check, Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { getMarketplaceLogo } from "@/components/affiliations/affiliation-status";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { BrandLabel } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ExternalLink } from "@/components/ui/external-link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SecretInput } from "@/components/ui/secret-input";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { maskSecret } from "@/lib/mask-secret";
import { useFocusOnError } from "@/lib/use-focus-on-error";
import { cn } from "@/lib/utils";

import {
  AWIN_MARKETPLACES,
  MARKETPLACE_HELP_URL,
  MARKETPLACE_LABEL,
  OWN_API_CREDENTIAL_FIELDS,
  SUPPORTED_MARKETPLACES,
  type Marketplace,
  type MarketplaceTag,
} from "./types";

interface MarketplaceKeyFormProps {
  marketplace: Marketplace;
  onSaved: (result: { store: string; mask: string | null }) => void;
}

function MarketplaceKeyForm({ marketplace, onSaved }: Readonly<MarketplaceKeyFormProps>) {
  const [affiliateTag, setAffiliateTag] = useState("");
  const [awinApiToken, setAwinApiToken] = useState("");
  const [awinPublisherId, setAwinPublisherId] = useState("");
  const [awinAdvertiserId, setAwinAdvertiserId] = useState("");
  const [ownValues, setOwnValues] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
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
      // Segredo opcional em branco (Mercado Livre sem app): não há o que mascarar.
      mask = ownValues[secretField.key]?.trim() ? maskSecret(ownValues[secretField.key]) : null;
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
    try {
      await api.put("/marketplace-tags", { marketplace, affiliateTag: credential });
      onSaved({ store, mask });
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o ID de afiliado"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <Alert ref={errorRef} tabIndex={-1} variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-4">
        {helpUrl && (
          <p className="text-xs text-muted-foreground">
            {t("helpWhere", { store: MARKETPLACE_LABEL[marketplace] })}{" "}
            <ExternalLink href={helpUrl}>{t("helpLink")}</ExternalLink>
          </p>
        )}

        {ownFields && (
          <div className="space-y-4 rounded-lg border border-border p-4">
            <p className="text-xs text-muted-foreground">
              Chaves da sua conta de afiliado em {MARKETPLACE_LABEL[marketplace]}. Ficam cifradas e
              não são exibidas de novo; para trocar, salve novamente.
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
                    onChange={(e) => setOwnValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    disabled={isSaving}
                  />
                ) : (
                  <Input
                    id={`own-${f.key}`}
                    autoComplete="off"
                    maxLength={256}
                    value={ownValues[f.key] ?? ""}
                    onChange={(e) => setOwnValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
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
          <div className="space-y-4 rounded-lg border border-border p-4">
            <p className="text-xs text-muted-foreground">
              {marketplace === "AWIN_OUTRAS" ? (
                <>
                  Use esta opção pra qualquer outra loja aprovada na sua conta Awin (fora as já
                  listadas acima). Gere o token em{" "}
                  <ExternalLink href="https://ui.awin.com/awin-api">
                    ui.awin.com/awin-api
                  </ExternalLink>{" "}
                  e pegue o Advertiser ID da loja no seu painel Awin. Só dá pra configurar uma loja
                  &quot;outras&quot; por vez aqui — pra mais de uma, peça pra gente adicionar a loja
                  como uma opção própria na lista.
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
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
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
    </div>
  );
}

type StoreFilter = "all" | "done" | "todo";

const FILTERS: { value: StoreFilter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "done", label: "Configuradas" },
  { value: "todo", label: "Pendentes" },
];

interface MarketplaceTagsCardProps {
  tags: MarketplaceTag[];
  onSaved: () => void;
}

/** Um card por loja; o card abre um modal só com as chaves daquela loja. */
export function MarketplaceTagsCard({ tags, onSaved }: Readonly<MarketplaceTagsCardProps>) {
  const t = useTranslations("Credentials");
  const [open, setOpen] = useState<Marketplace | null>(null);
  // Só a máscara (4 últimos) da chave recém-salva; o valor digitado nunca fica guardado depois do envio.
  const [saved, setSaved] = useState<{ store: string; mask: string | null } | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StoreFilter>("all");
  const configured = new Set(tags.map((tag) => tag.marketplace));
  const counts: Record<StoreFilter, number> = {
    all: SUPPORTED_MARKETPLACES.length,
    done: SUPPORTED_MARKETPLACES.filter((mp) => configured.has(mp)).length,
    todo: SUPPORTED_MARKETPLACES.filter((mp) => !configured.has(mp)).length,
  };
  const needle = query.trim().toLowerCase();
  const visible = SUPPORTED_MARKETPLACES.filter(
    (mp) =>
      MARKETPLACE_LABEL[mp].toLowerCase().includes(needle) &&
      (filter === "all" || (filter === "done") === configured.has(mp))
  ).toSorted((a, b) => Number(configured.has(b)) - Number(configured.has(a)));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Seus IDs de afiliado</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          O ID de afiliado é o código da sua conta em cada loja: é ele que identifica você nos links
          gerados. Configure antes de gerar links para cada marketplace: escolha a loja e informe
          suas chaves.
        </p>

        {saved && (
          <Alert role="status" variant="success">
            <AlertDescription>
              {saved.mask
                ? t("savedMasked", { store: saved.store, mask: saved.mask })
                : t("saved", { store: saved.store })}
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <p className="text-sm" aria-live="polite">
            {counts.done} de {SUPPORTED_MARKETPLACES.length} lojas configuradas
          </p>
          <div
            className="h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Lojas configuradas"
            aria-valuemin={0}
            aria-valuemax={SUPPORTED_MARKETPLACES.length}
            aria-valuenow={counts.done}
          >
            <div
              className="h-full bg-success"
              style={{ width: `${(counts.done / SUPPORTED_MARKETPLACES.length) * 100}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Buscar loja"
              placeholder="Buscar loja"
              className="ps-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div role="group" aria-label="Filtrar lojas" className="flex flex-wrap gap-2">
            {FILTERS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={cn(
                  "min-h-11 rounded-full border px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring motion-reduce:transition-none",
                  filter === value
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input bg-card text-muted-foreground hover:bg-muted"
                )}
              >
                {label} ({counts[value]})
              </button>
            ))}
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Nenhuma loja encontrada. Tente outro nome ou mude o filtro.
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3">
            {visible.map((mp) => {
              const isConfigured = configured.has(mp);
              return (
                <li key={mp}>
                  <button
                    type="button"
                    onClick={() => {
                      setSaved(null);
                      setOpen(mp);
                    }}
                    aria-haspopup="dialog"
                    className="flex min-h-14 w-full flex-col items-start gap-2 rounded-md border border-input bg-card p-4 text-start transition-colors duration-150 ease-out hover:border-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background motion-reduce:transition-none pointer-coarse:min-h-16"
                  >
                    <span className="min-w-0 whitespace-normal break-words text-sm font-medium">
                      <BrandLabel name={MARKETPLACE_LABEL[mp]} src={getMarketplaceLogo(mp)} />
                    </span>
                    {isConfigured ? (
                      <Badge variant="success">
                        <Check className="size-3" aria-hidden="true" /> Configurado
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">Pendente · Configurar</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <Dialog open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
          <DialogContent>
            {open && (
              <>
                <DialogHeader>
                  <DialogTitle>
                    <BrandLabel name={MARKETPLACE_LABEL[open]} src={getMarketplaceLogo(open)} />
                  </DialogTitle>
                  <DialogDescription>
                    {configured.has(open)
                      ? "Já configurado. Para trocar as chaves, salve novamente."
                      : "Informe as chaves da sua conta de afiliado."}
                  </DialogDescription>
                </DialogHeader>
                <MarketplaceKeyForm
                  marketplace={open}
                  onSaved={(result) => {
                    setSaved(result);
                    setOpen(null);
                    onSaved();
                  }}
                />
              </>
            )}
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
