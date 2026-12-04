"use client";

import * as React from "react";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface SecretInputProps extends Omit<React.ComponentProps<"input">, "type"> {
  /** Nome do campo, usado no rótulo do botão ("Mostrar {campo}"). */
  readonly fieldLabel: string;
}

/**
 * Campo de chave/token: oculto por padrão, sem preenchimento automático do navegador e com botão
 * mostrar/ocultar (`aria-pressed`, rótulo fixo). O valor só vive no estado do formulário.
 */
const SecretInput = React.forwardRef<HTMLInputElement, SecretInputProps>(
  ({ fieldLabel, className, ...props }, ref) => {
    const t = useTranslations("Credentials");
    const [visible, setVisible] = React.useState(false);
    return (
      <div className="relative">
        <Input
          ref={ref}
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={512}
          className={cn("pe-12", className)}
          {...props}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-pressed={visible}
          aria-label={t("show", { field: fieldLabel })}
          disabled={props.disabled}
          onClick={() => setVisible((current) => !current)}
          className="absolute end-0 top-0 h-9 w-10 pointer-coarse:h-11 pointer-coarse:w-11"
        >
          {visible ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </Button>
      </div>
    );
  }
);
SecretInput.displayName = "SecretInput";

export { SecretInput };
