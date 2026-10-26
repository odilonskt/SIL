"use client";

import { useState } from "react";
import {
  ChevronRight,
  ChevronLeft,
  Package,
  Smartphone,
  Clock,
  FileText,
  CheckCircle2,
  AlertCircle,
  Search,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface EnhancedWizardProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type WizardStep = "products" | "channels" | "schedule" | "review";

const steps: Array<{
  id: WizardStep;
  title: string;
  description: string;
  icon: typeof Package;
}> = [
  {
    id: "products",
    title: "Selecione Produtos",
    description: "Escolha quais produtos divulgar",
    icon: Package,
  },
  {
    id: "channels",
    title: "Canais de Publicação",
    description: "Configure Telegram e Discord",
    icon: Smartphone,
  },
  {
    id: "schedule",
    title: "Agendamento",
    description: "Defina intervalo e horários",
    icon: Clock,
  },
  {
    id: "review",
    title: "Revisão Final",
    description: "Valide e ative a campanha",
    icon: CheckCircle2,
  },
];

export function EnhancedWizard({ open = false, onOpenChange }: EnhancedWizardProps) {
  const [currentStep, setCurrentStep] = useState<WizardStep>("products");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [selectedChannels, setSelectedChannels] = useState<string[]>([]);

  const currentStepIndex = steps.findIndex((s) => s.id === currentStep);
  const progress = ((currentStepIndex + 1) / steps.length) * 100;

  const handleNext = () => {
    if (currentStepIndex < steps.length - 1) {
      setCurrentStep(steps[currentStepIndex + 1].id);
    }
  };

  const handlePrev = () => {
    if (currentStepIndex > 0) {
      setCurrentStep(steps[currentStepIndex - 1].id);
    }
  };

  const mockProducts = [
    { id: "1", name: "Fone Bluetooth Pro", category: "Eletrônicos" },
    { id: "2", name: "Mousepad Gamer", category: "Gaming" },
    { id: "3", name: "Webcam 4K", category: "Tech" },
    { id: "4", name: "Teclado Mecânico", category: "Gaming" },
    { id: "5", name: "Monitor 144Hz", category: "Tech" },
  ];

  const filteredProducts = mockProducts.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nova Campanha Automática</DialogTitle>
          <DialogDescription>
            Crie uma campanha para divulgar seus produtos automaticamente
          </DialogDescription>
        </DialogHeader>

        {/* Progress Bar */}
        <div className="space-y-2">
          <div className="h-2 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500 transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>
              Etapa {currentStepIndex + 1} de {steps.length}
            </span>
            <span>{Math.round(progress)}%</span>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="flex gap-2 mb-6">
          {steps.map((step, index) => {
            const Icon = step.icon;
            const isActive = step.id === currentStep;
            const isCompleted = index < currentStepIndex;

            return (
              <button
                key={step.id}
                onClick={() => setCurrentStep(step.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : isCompleted
                      ? // green-800, não -700: em cima do bg-green-500/20 fica em 4.22:1,
                        // abaixo do 4.5:1 exigido pra texto pequeno.
                        "bg-green-500/20 text-green-800 dark:text-green-400"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{step.title}</span>
              </button>
            );
          })}
        </div>

        {/* Step Content */}
        <div className="space-y-4">
          {currentStep === "products" && (
            <Card>
              <CardHeader>
                <CardTitle>Selecione os Produtos</CardTitle>
                <CardDescription>
                  Escolha quais produtos deseja divulgar nessa campanha
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar produtos..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8"
                  />
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {filteredProducts.map((product) => (
                    <div key={product.id} className="flex items-center gap-3 p-3 border rounded-lg">
                      <Checkbox
                        id={product.id}
                        checked={selectedProducts.includes(product.id)}
                        onCheckedChange={(checked) => {
                          setSelectedProducts((prev) =>
                            checked
                              ? [...prev, product.id]
                              : prev.filter((id) => id !== product.id)
                          );
                        }}
                      />
                      <Label htmlFor={product.id} className="flex-1 cursor-pointer">
                        <p className="font-medium">{product.name}</p>
                        <p className="text-sm text-muted-foreground">{product.category}</p>
                      </Label>
                    </div>
                  ))}
                </div>

                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    {selectedProducts.length} produtos selecionados
                  </AlertDescription>
                </Alert>
              </CardContent>
            </Card>
          )}

          {currentStep === "channels" && (
            <Card>
              <CardHeader>
                <CardTitle>Canais de Publicação</CardTitle>
                <CardDescription>
                  Selecione quais canais deseja usar para publicar
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {["telegram", "discord", "whatsapp", "instagram"].map((channel) => (
                  <div key={channel} className="flex items-center gap-3 p-4 border rounded-lg">
                    <Checkbox
                      id={channel}
                      checked={selectedChannels.includes(channel)}
                      onCheckedChange={(checked) => {
                        setSelectedChannels((prev) =>
                          checked
                            ? [...prev, channel]
                            : prev.filter((c) => c !== channel)
                        );
                      }}
                    />
                    <Label htmlFor={channel} className="flex-1 cursor-pointer">
                      <p className="font-medium capitalize">{channel}</p>
                      <p className="text-sm text-muted-foreground">
                        {channel === "telegram" && "Enviar para bots do Telegram"}
                        {channel === "discord" && "Publicar em webhooks Discord"}
                        {channel === "whatsapp" && "Compartilhar via WhatsApp"}
                        {channel === "instagram" && "Postar no Instagram"}
                      </p>
                    </Label>
                    <Badge variant="outline">Conectado</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {currentStep === "schedule" && (
            <Card>
              <CardHeader>
                <CardTitle>Configurar Agendamento</CardTitle>
                <CardDescription>
                  Defina com que frequência deseja publicar
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Intervalo entre publicações</Label>
                  <div className="flex gap-2">
                    <Input type="number" placeholder="30" min="5" max="1440" />
                    <Button variant="outline" size="sm">
                      Minutos
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Horários preferenciais</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {["09:00", "15:00", "21:00"].map((time) => (
                      <Button key={time} variant="outline" size="sm" className="font-mono">
                        {time}
                      </Button>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {currentStep === "review" && (
            <Card>
              <CardHeader>
                <CardTitle>Revisar Campanha</CardTitle>
                <CardDescription>
                  Verifique os dados antes de ativar
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3">
                  <div className="p-3 bg-muted rounded-lg">
                    <p className="text-sm text-muted-foreground">Produtos</p>
                    <p className="font-medium">{selectedProducts.length} selecionados</p>
                  </div>
                  <div className="p-3 bg-muted rounded-lg">
                    <p className="text-sm text-muted-foreground">Canais</p>
                    <div className="flex gap-1 mt-1">
                      {selectedChannels.map((ch) => (
                        <Badge key={ch} variant="outline" className="text-xs">
                          {ch}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                <Alert>
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  <AlertDescription>
                    Tudo pronto! Clique em "Ativar" para começar a campanha.
                  </AlertDescription>
                </Alert>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Navigation Buttons */}
        <div className="flex justify-between gap-2 pt-4 border-t">
          <Button
            variant="outline"
            onClick={handlePrev}
            disabled={currentStepIndex === 0}
          >
            <ChevronLeft className="mr-2 h-4 w-4" />
            Voltar
          </Button>

          {currentStepIndex < steps.length - 1 ? (
            <Button onClick={handleNext}>
              Próximo
              <ChevronRight className="ml-2 h-4 w-4" />
            </Button>
          ) : (
            <Button
              onClick={() => onOpenChange?.(false)}
              className="bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700"
            >
              <CheckCircle2 className="mr-2 h-4 w-4" />
              Ativar Campanha
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
