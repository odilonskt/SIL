import { Plus } from "lucide-react";
import { Controller, type Control, type FieldErrors } from "react-hook-form";

import { Badge } from "@/components/ui/badge";
import { BrandMark, getChannelLogo } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";

import { PLATFORM_LABEL, type SocialConnection } from "../types";
import type { WizardFormData } from "../wizard-schema";

interface StepChannelProps {
  connections: SocialConnection[];
  control: Control<WizardFormData>;
  errors: FieldErrors<WizardFormData>;
  onConnectNew: () => void;
}

/** Passo 1: Canal */
export function StepChannel({
  connections,
  control,
  errors,
  onConnectNew,
}: Readonly<StepChannelProps>): React.JSX.Element {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Escolha o canal onde a automação vai publicar.
      </p>
      {connections.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum canal conectado ainda.</p>
      ) : (
        <Controller
          name="connectionId"
          control={control}
          render={({ field }) => (
            <ul className="space-y-2">
              {connections.map((connection) => (
                <li key={connection.id}>
                  <button
                    type="button"
                    onClick={() => field.onChange(connection.id)}
                    className={`flex w-full items-center justify-between rounded-lg border p-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                      field.value === connection.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <BrandMark
                        name={PLATFORM_LABEL[connection.platform]}
                        src={getChannelLogo(connection.platform)}
                        size={24}
                      />
                      <span className="truncate font-medium">{connection.label}</span>
                    </span>
                    <Badge variant="outline">{PLATFORM_LABEL[connection.platform]}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        />
      )}
      {errors.connectionId && (
        <p className="text-sm text-destructive">{errors.connectionId.message}</p>
      )}
      <Button type="button" variant="outline" onClick={onConnectNew}>
        <Plus className="mr-2 h-4 w-4" />
        Conectar novo canal
      </Button>
    </div>
  );
}
