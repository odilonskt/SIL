import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import type { ZapiLimits } from "./zapi-types";

const pad = (hour: number) => `${String(hour).padStart(2, "0")}h`;

/** Os limites que protegem o número. Não dá para desligar: reduzem o risco de bloqueio, não o eliminam. */
export function ZapiLimitsCard({ limits }: Readonly<{ limits: ZapiLimits }>) {
  const { quietHours, warmup } = limits;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Limites de proteção do número</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
          <li>
            Até <strong>{limits.dailyLimitByPlan}</strong> envios por dia no seu plano (horário de
            Brasília).
          </li>
          <li>Até {limits.hourlyLimitPerInstance} envios por hora por número.</li>
          <li>
            Intervalo mínimo de {limits.minGapSeconds}s entre envios, mais uma variação aleatória de
            até {limits.gapJitterSeconds}s.
          </li>
          <li>
            Nenhum envio entre {pad(quietHours.startHour)} e {pad(quietHours.endHour)}.
          </li>
          <li>
            Número novo: até {warmup.dailyLimit} envios por dia nos primeiros {warmup.days} dias.
          </li>
        </ul>
      </CardContent>
    </Card>
  );
}
