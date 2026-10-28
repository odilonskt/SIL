import { Card, CardContent } from "@/components/ui/card";

import {
  APPROVAL_MODE_LABEL,
  PLATFORM_LABEL,
  type ContentTemplate,
  type SocialConnection,
} from "../types";
import type { WizardFormData } from "../wizard-schema";

interface StepReviewProps {
  selectedConnection: SocialConnection | undefined;
  selectedProductCount: number;
  selectedTemplate: ContentTemplate | undefined;
  values: WizardFormData;
}

/** Passo 5: Revisão */
export function StepReview({
  selectedConnection,
  selectedProductCount,
  selectedTemplate,
  values,
}: Readonly<StepReviewProps>): React.JSX.Element {
  return (
    <div className="space-y-3">
      <Card>
        <CardContent className="space-y-2 pt-6 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Canal</span>
            <span className="font-medium">
              {selectedConnection
                ? `${selectedConnection.label} (${PLATFORM_LABEL[selectedConnection.platform]})`
                : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Produtos</span>
            <span className="font-medium">{selectedProductCount} selecionado(s)</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Template</span>
            <span className="font-medium">{selectedTemplate?.name ?? "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Intervalo</span>
            <span className="font-medium">{values.intervalMinutes} min</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Aprovação</span>
            <span className="font-medium">{APPROVAL_MODE_LABEL[values.approvalMode]}</span>
          </div>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        Você pode salvar como rascunho e ativar depois, ou já ativar agora.
      </p>
    </div>
  );
}
