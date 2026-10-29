import { Card, CardContent, CardHeader } from "@/components/ui/card";

export function CampaignTimeline() {
  return (
    <Card>
      <CardHeader>
        <h2 className="text-3xl font-bold tracking-tight">Timeline de Campanhas</h2>
      </CardHeader>
      <CardContent className="space-y-1 py-8 text-center">
        <p className="font-medium">O histórico de execuções ainda não está disponível.</p>
        <p className="text-sm text-muted-foreground">
          Acompanhe os posts pendentes e o status de cada campanha na aba Campanhas.
        </p>
      </CardContent>
    </Card>
  );
}
