import { Controller, type Control, type FieldErrors } from "react-hook-form";

import { Checkbox } from "@/components/ui/checkbox";

import type { ProductOption } from "../types";
import type { WizardFormData } from "../wizard-schema";

interface StepProductsProps {
  products: ProductOption[];
  control: Control<WizardFormData>;
  errors: FieldErrors<WizardFormData>;
}

/** Passo 2: Produtos */
export function StepProducts({
  products,
  control,
  errors,
}: Readonly<StepProductsProps>): React.JSX.Element {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Selecione os produtos que essa automação pode divulgar.
      </p>
      {products.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum produto aprovado disponível.</p>
      ) : (
        <Controller
          name="productIds"
          control={control}
          render={({ field }) => (
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {products.map((product) => {
                const checked = field.value.includes(product.id);
                return (
                  <li key={product.id}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm hover:bg-accent">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) => {
                          field.onChange(
                            value
                              ? [...field.value, product.id]
                              : field.value.filter((id) => id !== product.id)
                          );
                        }}
                      />
                      <span>
                        <span className="block font-medium">{product.name}</span>
                        <span className="line-clamp-1 text-xs text-muted-foreground">
                          {product.description}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        />
      )}
      {errors.productIds && <p className="text-sm text-destructive">{errors.productIds.message}</p>}
    </div>
  );
}
