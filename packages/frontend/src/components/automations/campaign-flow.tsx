"use client";

import { useState } from "react";

import { ArrowRight, CheckCircle2, Package, Zap, Smartphone, Settings, Play } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type FlowStep = "products" | "channels" | "schedule" | "templates" | "review" | "launch";

interface FlowConfig {
  step: FlowStep;
  completed: string[];
  isEnabled: (step: FlowStep) => boolean;
}

const STEPS: Array<{
  id: FlowStep;
  label: string;
  description: string;
  icon: typeof Zap;
  color: string;
}> = [
  {
    id: "products",
    label: "Produtos",
    description: "Escolha os produtos para divulgar",
    icon: Package,
    color: "bg-blue-500",
  },
  {
    id: "channels",
    label: "Canais",
    description: "Selecione Telegram e/ou Discord",
    icon: Smartphone,
    color: "bg-purple-500",
  },
  {
    id: "schedule",
    label: "Agendamento",
    description: "Configure intervalo e horários",
    icon: Zap,
    // -600, não -500: texto/ícone branco em cima precisa de 3:1 (WCAG
    // 1.4.11); amber/green/cyan-500 ficam abaixo disso com branco.
    color: "bg-amber-600",
  },
  {
    id: "templates",
    label: "Templates",
    description: "Personalize as mensagens",
    icon: Settings,
    color: "bg-green-600",
  },
  {
    id: "review",
    label: "Revisão",
    description: "Valide e preview",
    icon: CheckCircle2,
    color: "bg-cyan-600",
  },
  {
    id: "launch",
    label: "Ativar",
    description: "Comece a divulgar",
    icon: Play,
    color: "bg-rose-500",
  },
];

export function CampaignFlow() {
  const [config, setConfig] = useState<FlowConfig>({
    step: "products",
    completed: [],
    isEnabled: (step: FlowStep) => {
      const stepIndex = STEPS.findIndex((s) => s.id === step);
      const currentIndex = STEPS.findIndex((s) => s.id === "products");
      return stepIndex <= currentIndex;
    },
  });

  const currentStepIndex = STEPS.findIndex((s) => s.id === config.step);
  const progress = ((currentStepIndex + 1) / STEPS.length) * 100;

  const isStepCompleted = (step: FlowStep) => config.completed.includes(step);
  const isStepActive = (step: FlowStep) => config.step === step;

  const handleStepClick = (step: FlowStep) => {
    const stepIndex = STEPS.findIndex((s) => s.id === step);
    const currentIndex = STEPS.findIndex((s) => s.id === config.step);

    if (stepIndex <= currentIndex) {
      setConfig((prev) => ({ ...prev, step }));
    }
  };

  const completeStep = () => {
    const stepIndex = currentStepIndex;
    if (stepIndex < STEPS.length - 1) {
      const nextStep = STEPS[stepIndex + 1].id;
      setConfig((prev) => ({
        ...prev,
        completed: [...new Set([...prev.completed, config.step])],
        step: nextStep,
      }));
    }
  };

  return (
    <div className="space-y-6">
      {/* Progress Bar */}
      <Card>
        <CardHeader>
          <CardTitle>Progresso da Campanha</CardTitle>
          <CardDescription>
            Passo {currentStepIndex + 1} de {STEPS.length}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 via-purple-500 to-rose-500 transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{config.completed.length} etapas completas</span>
              <span>{Math.round(progress)}%</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Visual Flow */}
      <Card>
        <CardHeader>
          <CardTitle>Fluxo de Criação</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {/* Desktop View */}
            <div className="hidden md:flex items-center justify-between gap-2">
              {STEPS.map((step, index) => {
                const completed = isStepCompleted(step.id);
                const active = isStepActive(step.id);
                const Icon = step.icon;

                return (
                  <div key={step.id} className="flex items-center flex-1">
                    <button
                      onClick={() => handleStepClick(step.id)}
                      className="relative group flex-shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      disabled={!config.isEnabled(step.id)}
                    >
                      <div
                        className={`
                          w-12 h-12 rounded-full flex items-center justify-center
                          transition-all duration-300 transform
                          ${
                            active
                              ? `${step.color} text-white scale-110 shadow-lg`
                              : completed
                                ? "bg-green-600 text-white"
                                : "bg-muted text-muted-foreground"
                          }
                          ${!config.isEnabled(step.id) && "opacity-50 cursor-not-allowed"}
                          ${config.isEnabled(step.id) && !active && "hover:shadow-md hover:scale-105 cursor-pointer"}
                        `}
                      >
                        {completed ? (
                          <CheckCircle2 className="w-6 h-6" />
                        ) : (
                          <Icon className="w-6 h-6" />
                        )}
                      </div>
                      <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                        {step.label}
                      </div>
                    </button>

                    {index < STEPS.length - 1 && (
                      <div className="flex-1 h-1 mx-2 bg-muted">
                        <div
                          className={`h-full transition-all duration-300 ${
                            index < currentStepIndex
                              ? "bg-gradient-to-r from-green-500 to-green-400"
                              : "bg-muted"
                          }`}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Mobile View */}
            <div className="md:hidden flex flex-col gap-3">
              {STEPS.map((step, index) => {
                const completed = isStepCompleted(step.id);
                const active = isStepActive(step.id);
                const Icon = step.icon;

                return (
                  <div key={step.id} className="flex items-start gap-3">
                    <div
                      className={`
                        w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0
                        transition-all duration-300
                        ${
                          active
                            ? `${step.color} text-white shadow-lg`
                            : completed
                              ? "bg-green-600 text-white"
                              : "bg-muted text-muted-foreground"
                        }
                      `}
                    >
                      {completed ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <Icon className="w-5 h-5" />
                      )}
                    </div>
                    <div className="flex-1 pt-1">
                      <p className="font-medium text-sm">{step.label}</p>
                      <p className="text-xs text-muted-foreground">{step.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Current Step Details */}
      <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-transparent">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {(() => {
                const current = STEPS[currentStepIndex];
                const Icon = current.icon;
                return (
                  <>
                    <div className={`${current.color} p-3 rounded-lg text-white`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <CardTitle className="text-lg">{current.label}</CardTitle>
                      <CardDescription>{current.description}</CardDescription>
                    </div>
                  </>
                );
              })()}
            </div>
            <Badge variant="outline">
              Etapa {currentStepIndex + 1}/{STEPS.length}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Step-specific content would go here */}
          <p className="text-sm text-muted-foreground">
            Conteúdo específico da etapa será carregado aqui dinamicamente.
          </p>

          <div className="flex gap-2">
            {currentStepIndex > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  const prevStep = STEPS[currentStepIndex - 1].id;
                  setConfig((prev) => ({ ...prev, step: prevStep }));
                }}
              >
                Voltar
              </Button>
            )}

            {currentStepIndex < STEPS.length - 1 && (
              <Button onClick={completeStep} className="ml-auto">
                Próximo <ArrowRight className="ml-2 w-4 h-4" />
              </Button>
            )}

            {currentStepIndex === STEPS.length - 1 && (
              <Button
                onClick={() => {
                  setConfig((prev) => ({
                    ...prev,
                    completed: [...new Set([...prev.completed, prev.step])],
                  }));
                }}
                className="ml-auto bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700"
              >
                <CheckCircle2 className="mr-2 w-4 h-4" />
                Criar Campanha
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
