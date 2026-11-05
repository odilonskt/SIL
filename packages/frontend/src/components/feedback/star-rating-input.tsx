"use client";

import { useId } from "react";

import { Star } from "lucide-react";

import { cn } from "@/lib/utils";

interface StarRatingInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

// Rádios nativos: o navegador dá as setas, o Tab em um só item do grupo e o estado marcado.
export function StarRatingInput({ value, onChange, disabled }: Readonly<StarRatingInputProps>) {
  const name = useId();
  return (
    <fieldset className="flex items-center gap-1">
      <legend className="sr-only">Nota</legend>
      {[1, 2, 3, 4, 5].map((star) => (
        <label
          key={star}
          className={cn(
            "rounded-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
            disabled && "opacity-50"
          )}
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            value={star}
            checked={value === star}
            disabled={disabled}
            aria-label={`${star} estrela${star > 1 ? "s" : ""}`}
            onChange={() => onChange(star)}
          />
          <Star
            aria-hidden="true"
            className={cn(
              "h-6 w-6 transition-colors",
              star <= value ? "fill-primary text-foreground" : "text-muted-foreground"
            )}
          />
        </label>
      ))}
    </fieldset>
  );
}
