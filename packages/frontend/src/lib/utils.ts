import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Sem registrar, o tailwind-merge lê shadow-raised como cor e "shadow-none" não a substitui.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      shadow: ["layer", "raised", "pressed", "well", "card"],
      spacing: ["card", "gutter", "section"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}
