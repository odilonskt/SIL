import { BarChart3, Link2, SlidersHorizontal, Rocket } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const steps = [
  {
    icon: Link2,
    title: "Gere o link oficial",
    description:
      "Cole a URL do produto (ou o nome) e a gente monta o link de afiliado certo pra cada marketplace, usando o programa oficial de cada loja.",
  },
  {
    icon: SlidersHorizontal,
    title: "Monte uma campanha com filtros reais",
    description:
      "Escolha produtos, defina desconto mínimo e nota mínima — a campanha escolhe a melhor oferta com base em dados de verdade, não em achismo.",
  },
  {
    icon: Rocket,
    title: "Publique automaticamente",
    description:
      "Ative a campanha e ela roda sozinha no intervalo que você definir, publicando no Telegram, Discord, WhatsApp ou Instagram.",
  },
  {
    icon: BarChart3,
    title: "Acompanhe cliques de verdade",
    description:
      "Cada link é rastreado — CTR e cliques vêm de dados reais. Sem estimar conversão que a gente não consegue confirmar.",
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="como-funciona"
      aria-labelledby="how-it-works-heading"
      className="scroll-mt-20 py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="how-it-works-heading"
            className="text-balance text-2xl font-bold tracking-tight sm:text-3xl"
          >
            Como funciona
          </h2>
          <p className="mt-3 text-muted-foreground">
            Da URL do produto até a métrica de clique, em quatro passos.
          </p>
        </div>

        <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <li key={step.title}>
              <Card className="h-full">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                      aria-hidden="true"
                    >
                      <step.icon className="h-5 w-5" />
                    </span>
                    <span className="text-sm font-medium text-muted-foreground">
                      Passo {index + 1}
                    </span>
                  </div>
                  <CardTitle className="pt-2 text-base">
                    {step.title}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>{step.description}</CardDescription>
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
