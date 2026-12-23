import { Plus } from "lucide-react";
import { Controller, type Control, type FieldErrors } from "react-hook-form";

import { Button } from "@/components/ui/button";

import type { ContentTemplate } from "../types";
import type { WizardFormData } from "../wizard-schema";

interface StepContentProps {
  templates: ContentTemplate[];
  control: Control<WizardFormData>;
  errors: FieldErrors<WizardFormData>;
  onCreateTemplate: () => void;
}

/** Passo 3: Conteúdo */
export function StepContent({
  templates,
  control,
  errors,
  onCreateTemplate,
}: Readonly<StepContentProps>): React.JSX.Element {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Escolha o template de texto que vai ser usado nas publicações.
      </p>
      {templates.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum template criado ainda.</p>
      ) : (
        <Controller
          name="templateId"
          control={control}
          render={({ field }) => (
            <ul className="space-y-2">
              {templates.map((template) => (
                <li key={template.id}>
                  <button
                    type="button"
                    onClick={() => field.onChange(template.id)}
                    className={`w-full rounded-lg border p-3 text-start text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                      field.value === template.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted"
                    }`}
                  >
                    <span className="block font-medium">{template.name}</span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">
                      {template.body}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        />
      )}
      {errors.templateId && <p className="text-sm text-destructive">{errors.templateId.message}</p>}
      <Button type="button" variant="outline" onClick={onCreateTemplate}>
        <Plus className="me-2 h-4 w-4" aria-hidden="true" />
        Criar novo template
      </Button>
    </div>
  );
}
