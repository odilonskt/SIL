"use client";

import { useState } from "react";

import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { LiveRegion } from "@/components/ui/live-region";

interface CopyButtonProps {
  readonly value: string;
  readonly label: string;
  readonly copiedText: string;
  readonly failedText: string;
  /** Troca o texto do botão por `copiedText` depois de copiar. */
  readonly showCopied?: boolean;
}

/** Copia `value` para a área de transferência e anuncia o resultado numa LiveRegion. */
export function CopyButton({ value, label, copiedText, failedText, showCopied }: CopyButtonProps) {
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setMessage(copiedText);
    } catch {
      setCopied(false);
      setMessage(failedText);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
        {copied ? (
          <Check className="me-2 h-4 w-4" aria-hidden="true" />
        ) : (
          <Copy className="me-2 h-4 w-4" aria-hidden="true" />
        )}
        {showCopied && copied ? copiedText : label}
      </Button>
      <LiveRegion message={message} />
    </>
  );
}
