"use client";

import { useEffect, useState } from "react";

import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Play,
  Pause,
  Calendar,
  Smartphone,
  MessageSquare,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface CampaignEvent {
  id: string;
  title: string;
  description: string;
  timestamp: Date;
  status: "completed" | "running" | "scheduled" | "failed";
  platforms: ("telegram" | "discord" | "whatsapp" | "instagram")[];
  productCount: number;
}

const mockEvents: CampaignEvent[] = [
  {
    id: "1",
    title: "Campanha de Black Friday",
    description: "Publicação automática iniciada",
    timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000),
    status: "running",
    platforms: ["telegram", "discord"],
    productCount: 12,
  },
  {
    id: "2",
    title: "Produtos em Alta",
    description: "Próxima publicação em 45 minutos",
    timestamp: new Date(Date.now() + 45 * 60 * 1000),
    status: "scheduled",
    platforms: ["whatsapp"],
    productCount: 5,
  },
  {
    id: "3",
    title: "Testes de Conversão",
    description: "Campanha completada com sucesso",
    timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000),
    status: "completed",
    platforms: ["instagram", "telegram"],
    productCount: 8,
  },
  {
    id: "4",
    title: "Anúncio de Novidades",
    description: "Erro ao conectar Discord",
    timestamp: new Date(Date.now() - 12 * 60 * 60 * 1000),
    status: "failed",
    platforms: ["discord"],
    productCount: 3,
  },
];

const statusConfig = {
  completed: {
    icon: CheckCircle2,
    // -600, não -500: ícone branco em cima precisa de 3:1 (WCAG 1.4.11).
    color: "bg-green-600",
    textColor: "text-green-700 dark:text-green-400",
    badge: "success",
  },
  running: {
    icon: Clock,
    color: "bg-blue-500",
    textColor: "text-blue-700 dark:text-blue-400",
    badge: "default",
  },
  scheduled: {
    icon: Calendar,
    color: "bg-purple-500",
    textColor: "text-purple-700 dark:text-purple-400",
    badge: "outline",
  },
  failed: {
    icon: AlertCircle,
    color: "bg-red-500",
    textColor: "text-red-700 dark:text-red-400",
    badge: "destructive",
  },
};

const platformIcons = {
  telegram: Smartphone,
  discord: MessageSquare,
  whatsapp: MessageSquare,
  instagram: Smartphone,
};

function formatTime(date: Date): string {
  const now = new Date();
  const diff = now.getTime() - date.getTime();

  if (diff < 60 * 1000) {
    return "Agora mesmo";
  }
  if (diff < 60 * 60 * 1000) {
    return `${Math.floor(diff / (60 * 1000))}m atrás`;
  }
  if (diff < 24 * 60 * 60 * 1000) {
    return `${Math.floor(diff / (60 * 60 * 1000))}h atrás`;
  }

  const future = date.getTime() - now.getTime();
  if (future > 0 && future < 60 * 60 * 1000) {
    return `em ${Math.floor(future / (60 * 1000))}m`;
  }
  if (future > 0 && future < 24 * 60 * 60 * 1000) {
    return `em ${Math.floor(future / (60 * 60 * 1000))}h`;
  }

  return date.toLocaleDateString("pt-BR");
}

export function CampaignTimeline() {
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    setEvents(mockEvents);
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Timeline de Campanhas</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Acompanhe todas as ações e eventos de publicação
          </p>
        </div>
        <Badge variant="outline" className="text-xs">
          {events.filter((e) => e.status === "running").length} em andamento
        </Badge>
      </div>

      {/* Timeline */}
      <div className="space-y-4">
        {events.map((event, index) => {
          const config = statusConfig[event.status];
          const Icon = config.icon;
          const isExpanded = expandedId === event.id;

          return (
            <Card
              key={event.id}
              className={`overflow-hidden transition-all duration-300 ${
                isExpanded ? "ring-2 ring-primary" : ""
              }`}
            >
              <div className="flex gap-0">
                {/* Timeline Connector */}
                <div className="flex flex-col items-center gap-2 px-4 py-6 bg-muted/30">
                  <div className={`${config.color} p-2.5 rounded-full text-white`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  {index < events.length - 1 && (
                    <div className="w-0.5 h-8 bg-gradient-to-b from-current to-muted opacity-30" />
                  )}
                </div>

                {/* Content */}
                <CardContent className="flex-1 py-4 px-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-base">{event.title}</h3>
                        <Badge variant={config.badge as any} className="text-xs">
                          {event.status === "completed" && "Completo"}
                          {event.status === "running" && "Em Execução"}
                          {event.status === "scheduled" && "Agendado"}
                          {event.status === "failed" && "Falhou"}
                        </Badge>
                      </div>

                      <p className="text-sm text-muted-foreground">{event.description}</p>

                      <div className="flex items-center gap-4 text-xs text-muted-foreground mt-3 flex-wrap">
                        <div className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {formatTime(event.timestamp)}
                        </div>
                        <div className="flex items-center gap-1">
                          <MessageSquare className="w-3.5 h-3.5" />
                          {event.productCount} produtos
                        </div>
                      </div>

                      {/* Platforms */}
                      {isExpanded && (
                        <div className="mt-4 pt-4 border-t">
                          <p className="text-xs font-medium mb-2">Canais utilizados:</p>
                          <div className="flex gap-2 flex-wrap">
                            {event.platforms.map((platform) => {
                              const PlatformIcon = platformIcons[platform];
                              return (
                                <Badge key={platform} variant="outline" className="text-xs gap-1">
                                  <PlatformIcon className="w-3 h-3" />
                                  {platform.charAt(0).toUpperCase() + platform.slice(1)}
                                </Badge>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-col gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setExpandedId(isExpanded ? null : event.id)}
                        className="text-xs"
                      >
                        {isExpanded ? "Menos" : "Detalhes"}
                      </Button>

                      {event.status === "running" && (
                        <Button variant="outline" size="sm" className="text-xs">
                          <Pause className="w-3 h-3 mr-1" />
                          Pausar
                        </Button>
                      )}

                      {event.status === "scheduled" && (
                        <Button variant="outline" size="sm" className="text-xs">
                          <Play className="w-3 h-3 mr-1" />
                          Publicar agora
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Legend */}
      <Card className="bg-muted/30 border-dashed">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Legenda de Status</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4 text-xs">
            {Object.entries(statusConfig).map(([status, config]) => {
              const Icon = config.icon;
              return (
                <div key={status} className="flex items-center gap-2">
                  <div className={`${config.color} p-1.5 rounded text-white`}>
                    <Icon className="w-3 h-3" />
                  </div>
                  <span className="capitalize text-muted-foreground">{status}</span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
