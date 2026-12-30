"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";

import { BotLogsSection } from "@/components/automations/bot-logs-section";
import {
  PLATFORM_LABEL,
  type SocialConnection,
  type SocialPlatform,
} from "@/components/automations/types";
import { ChannelLogo } from "@/components/brand/platform-logo";
import { PaymentTrust } from "@/components/settings/payment-trust";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { safeCheckoutUrl } from "@/lib/safe-redirect";

interface BotSummary {
  connection: { id: string; platform: SocialPlatform; label: string; isActive: boolean };
  sent: number;
  failed: number;
  pending: number;
  clicks: number;
  successRate: number | null;
  lastSentAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
}

interface BotsSummary {
  periodDays: number;
  totals: { sent: number; failed: number; pending: number; clicks: number };
  usage: { used: number; limit: number | null; extra: number };
  connectionUsage: { used: number; limit: number | null };
  bots: BotSummary[];
}

const PERIODS = [7, 30, 90] as const;
/** Falhas seguidas a partir das quais o bot ganha um alerta (o último envio bem-sucedido zera a conta). */
const ATTENTION_FAILURES = 3;

function Stat({
  label,
  value,
}: {
  readonly label: string;
  readonly value: number;
}): React.JSX.Element {
  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}

/**
 * Tela única de Bots do usuário: números por bot na janela escolhida, teste de saúde (sem publicar) e log de
 * envios. Os dados vêm de `/automation/bots/*`, escopados pelo dono no servidor e restritos a plano com automação.
 */
export function MyBotsPage(): React.JSX.Element {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [summary, setSummary] = useState<BotsSummary | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [testing, setTesting] = useState<string | null>(null);
  const [buyingPack, setBuyingPack] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>(
    {}
  );

  const load = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get<BotsSummary>("/automation/bots/summary", { params: { days } });
      setSummary(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar os bots"));
    } finally {
      setIsLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleTest = async (id: string) => {
    setTesting(id);
    try {
      const response = await api.post<{ ok: boolean; message: string }>(
        `/automation/bots/${id}/test`
      );
      setTestResults((current) => ({ ...current, [id]: response.data }));
    } catch (err) {
      setTestResults((current) => ({
        ...current,
        [id]: { ok: false, message: getApiErrorMessage(err, "Erro ao testar o bot") },
      }));
    } finally {
      setTesting(null);
    }
  };

  // Só o id da oferta: quantidade, validade e preço são do servidor (BR-PAY-021).
  const handleBuyPack = async () => {
    setBuyingPack(true);
    setError("");
    try {
      const response = await api.post<{ checkoutUrl: string }>(
        "/payments/publication-pack/checkout",
        { offerId: "pack_250_12m" }
      );
      const url = safeCheckoutUrl(response.data.checkoutUrl);
      if (!url) {
        setError("Não foi possível abrir o pagamento. Tente de novo ou fale com o suporte.");
        setBuyingPack(false);
        return;
      }
      window.location.href = url;
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao iniciar a compra do pacote"));
      setBuyingPack(false);
    }
  };

  const connections: SocialConnection[] = (summary?.bots ?? []).map(({ connection }) => ({
    ...connection,
    createdAt: "",
  }));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>
            Envios, falhas e saúde de cada bot. Os cliques ficam em{" "}
            <Link href="/analytics" className="underline">
              Análises
            </Link>
            .
          </p>
          <p>
            <Link href="/bots/whatsapp" className="inline-flex min-h-11 items-center underline">
              Conectar WhatsApp em grupos (QR Code)
            </Link>
          </p>
        </div>
        <select
          aria-label="Período"
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={days}
          onChange={(event) => setDays(Number(event.target.value) as (typeof PERIODS)[number])}
        >
          {PERIODS.map((period) => (
            <option key={period} value={period}>
              Últimos {period} dias
            </option>
          ))}
        </select>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {summary && (
        <>
          <div className="grid gap-3 sm:grid-cols-5">
            <Stat label="Enviados" value={summary.totals.sent} />
            <Stat label="Falhas" value={summary.totals.failed} />
            <Stat label="Pendentes" value={summary.totals.pending} />
            <Stat label="Cliques nos links" value={summary.totals.clicks} />
            <Stat
              label={
                summary.connectionUsage.limit === null
                  ? "Bots conectados (sem limite)"
                  : `Bots conectados (limite ${summary.connectionUsage.limit})`
              }
              value={summary.connectionUsage.used}
            />
          </div>
          {summary.connectionUsage.limit !== null &&
            summary.connectionUsage.used >= summary.connectionUsage.limit && (
              <Alert>
                <AlertDescription>
                  Você usou todos os bots do seu plano. Para conectar outro, remova um bot ou mude
                  de plano.
                </AlertDescription>
              </Alert>
            )}

          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Publicações do plano neste mês
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">
                {summary.usage.used}
                <span className="text-base font-normal text-muted-foreground">
                  {summary.usage.limit === null ? " (sem limite)" : ` de ${summary.usage.limit}`}
                </span>
              </p>
              {summary.usage.extra > 0 && (
                <p className="mt-1 text-sm text-muted-foreground">
                  Pacote de posts extras: {summary.usage.extra} disponíveis.
                </p>
              )}
              {summary.usage.limit !== null &&
                summary.usage.used >= summary.usage.limit &&
                summary.usage.extra === 0 && (
                  <p className="mt-1 text-sm text-destructive">
                    Limite do plano atingido: novas publicações serão recusadas.
                  </p>
                )}
              {summary.usage.limit !== null && (
                <Button
                  className="mt-3"
                  size="sm"
                  variant="outline"
                  disabled={buyingPack}
                  onClick={() => void handleBuyPack()}
                >
                  {buyingPack
                    ? "Abrindo o pagamento..."
                    : "Comprar 250 posts (validade de 12 meses)"}
                </Button>
              )}
              {summary.usage.limit !== null && <PaymentTrust className="mt-2" />}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Seus bots</CardTitle>
            </CardHeader>
            <CardContent>
              {summary.bots.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum bot conectado ainda. Conecte um canal em{" "}
                  <Link href="/automations?tab=campaigns#connections" className="underline">
                    Automações
                  </Link>
                  .
                </p>
              ) : (
                <ul className="divide-y divide-border rounded-md border">
                  {summary.bots.map((bot) => (
                    <li key={bot.connection.id} className="space-y-2 px-3 py-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{bot.connection.label}</span>
                        <Badge variant="outline">
                          <ChannelLogo
                            platform={bot.connection.platform}
                            label={PLATFORM_LABEL[bot.connection.platform]}
                            size={16}
                            withName
                            muted={!bot.connection.isActive}
                          />
                        </Badge>
                        {!bot.connection.isActive && <Badge variant="secondary">Pausado</Badge>}
                        <Button
                          variant="outline"
                          size="sm"
                          className="ml-auto"
                          disabled={testing === bot.connection.id}
                          onClick={() => {
                            void handleTest(bot.connection.id);
                          }}
                        >
                          Testar
                        </Button>
                      </div>
                      <p className="text-muted-foreground">
                        {bot.sent} enviados · {bot.failed} falhas · {bot.pending} pendentes ·{" "}
                        {bot.clicks} cliques
                        {bot.successRate !== null && ` · ${bot.successRate}% de sucesso`}
                        {bot.lastSentAt &&
                          ` · último envio ${new Date(bot.lastSentAt).toLocaleString("pt-BR")}`}
                      </p>
                      {bot.consecutiveFailures >= ATTENTION_FAILURES && (
                        <Alert variant="destructive">
                          <AlertDescription>
                            {bot.consecutiveFailures} envios seguidos falharam. Use Testar e confira
                            o token e as permissões do bot.
                          </AlertDescription>
                        </Alert>
                      )}
                      {bot.lastError && (
                        <p className="text-destructive">Último erro: {bot.lastError}</p>
                      )}
                      {testResults[bot.connection.id] && (
                        <p
                          className={
                            testResults[bot.connection.id].ok
                              ? "text-xs text-muted-foreground"
                              : "text-xs text-destructive"
                          }
                        >
                          {testResults[bot.connection.id].message}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <BotLogsSection connections={connections} />
        </>
      )}

      {isLoading && !summary && !error && (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      )}
    </div>
  );
}
