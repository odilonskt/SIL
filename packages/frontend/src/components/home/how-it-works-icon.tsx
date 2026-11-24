"use client";

import { BarChart3, CalendarClock, Link2 } from "lucide-react";

import { AnimatedIcon } from "@/components/ui/animated-icon";

// Ícone do lucide é função: não pode atravessar a fronteira servidor → cliente, então a seção
// passa só a chave e o mapa fica aqui, do lado cliente.
const ICONS = { generate: Link2, schedule: CalendarClock, track: BarChart3 } as const;

export function HowItWorksIcon({
  step,
}: Readonly<{ step: keyof typeof ICONS }>): React.JSX.Element {
  return <AnimatedIcon icon={ICONS[step]} className="size-5" />;
}
