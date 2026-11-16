"use client";

import { CheckCircle2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface FeedbackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `success`: o usuário acertou (selo verde); `error`: algo deu errado (selo vermelho). */
  variant: "success" | "error";
  title: string;
  description?: string;
  /** Texto do botão principal, já traduzido (ui/ não usa next-intl). */
  actionLabel: string;
  closeLabel?: string;
}

/**
 * Modal de resultado de uma ação (certo ou errado). O ícone é decorativo: título e descrição já dizem o que
 * houve. Use para o desfecho de um envio; erro de campo continua em `FormMessage`, acima do campo.
 */
export function FeedbackDialog({
  open,
  onOpenChange,
  variant,
  title,
  description,
  actionLabel,
  closeLabel,
}: Readonly<FeedbackDialogProps>) {
  const Icon = variant === "success" ? CheckCircle2 : XCircle;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm text-center" closeLabel={closeLabel}>
        <DialogHeader className="items-center sm:text-center">
          <span
            data-variant={variant}
            className={cn(
              "mb-2 inline-flex size-12 items-center justify-center rounded-full",
              variant === "success"
                ? "bg-success/10 text-success"
                : "bg-destructive/10 text-destructive"
            )}
          >
            <Icon className="size-6" aria-hidden="true" />
          </span>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <DialogFooter className="sm:justify-center">
          <Button onClick={() => onOpenChange(false)}>{actionLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
