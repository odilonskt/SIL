import { Controller, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { APPROVAL_MODE_LABEL, type CampaignApprovalMode } from "../types";
import type { WizardFormData } from "../wizard-schema";

interface StepScheduleProps {
  register: UseFormRegister<WizardFormData>;
  control: Control<WizardFormData>;
  errors: FieldErrors<WizardFormData>;
  isSaving: boolean;
}

/** Passo 4: Programação */
export function StepSchedule({
  register,
  control,
  errors,
  isSaving,
}: Readonly<StepScheduleProps>): React.JSX.Element {
  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="name" className="mb-2 block text-sm font-medium">
          Nome da automação
        </Label>
        <Input id="name" {...register("name")} disabled={isSaving} />
        {errors.name && <p className="mt-1 text-sm text-destructive">{errors.name.message}</p>}
      </div>

      <div>
        <Label htmlFor="intervalMinutes" className="mb-2 block text-sm font-medium">
          Intervalo entre publicações (minutos)
        </Label>
        <Input
          id="intervalMinutes"
          type="number"
          min={5}
          {...register("intervalMinutes")}
          disabled={isSaving}
        />
        {errors.intervalMinutes && (
          <p className="mt-1 text-sm text-destructive">{errors.intervalMinutes.message}</p>
        )}
      </div>

      <div>
        <Label className="mb-2 block text-sm font-medium">Modo de aprovação</Label>
        <Controller
          name="approvalMode"
          control={control}
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={(v) => field.onChange(v)}
              disabled={isSaving}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(APPROVAL_MODE_LABEL) as CampaignApprovalMode[]).map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    {APPROVAL_MODE_LABEL[mode]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <details className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Filtros de oferta (opcional)
        </summary>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="minPrice" className="mb-2 block text-xs font-medium">
              Preço mínimo
            </Label>
            <Input
              id="minPrice"
              type="number"
              step="0.01"
              {...register("minPrice")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="maxPrice" className="mb-2 block text-xs font-medium">
              Preço máximo
            </Label>
            <Input
              id="maxPrice"
              type="number"
              step="0.01"
              {...register("maxPrice")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="minDiscountPercent" className="mb-2 block text-xs font-medium">
              Desconto mínimo (%)
            </Label>
            <Input
              id="minDiscountPercent"
              type="number"
              {...register("minDiscountPercent")}
              disabled={isSaving}
            />
          </div>
          <div>
            <Label htmlFor="minRating" className="mb-2 block text-xs font-medium">
              Nota mínima
            </Label>
            <Input
              id="minRating"
              type="number"
              step="0.1"
              {...register("minRating")}
              disabled={isSaving}
            />
          </div>
        </div>
      </details>
    </div>
  );
}
