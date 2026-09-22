"use client";

import { useMemo, useState } from "react";

import { ArrowLeftRight, KeyRound, Link2, Repeat, Search, Shield, Workflow } from "lucide-react";
import Link from "next/link";

import { Input } from "@/components/ui/input";

const CATEGORIES = [
  {
    icon: ArrowLeftRight,
    title: "Integrações de marketplace",
    description: "Conectar Mercado Livre, Amazon e outros marketplaces suportados.",
    href: "/settings/credentials",
  },
  {
    icon: Workflow,
    title: "Automações",
    description: "Criar, pausar e depurar automações de publicação.",
    href: "/automations",
  },
  {
    icon: KeyRound,
    title: "API e desenvolvedores",
    description: "Autenticação, limites de requisição e referência de endpoints.",
    href: "/docs",
  },
  {
    icon: Link2,
    title: "Links de afiliado",
    description: "Gerar links e organizar campanhas por canal.",
    href: "/affiliate-links",
  },
  {
    icon: Repeat,
    title: "Assinatura e cobrança",
    description: "Planos, limites de uso e mudança de plano.",
    href: "/settings/billing",
  },
  {
    icon: Shield,
    title: "Conta e segurança",
    description: "Autenticação em duas etapas, sessões e senha.",
    href: "/settings",
  },
] as const;

// Cada resposta reflete um comportamento real do produto (não um chute) —
// os números de limite vêm do plano seedado em prisma/seed.ts.
const FAQS = [
  {
    question: "O FeedBack Pro faz scraping de produtos?",
    answer:
      "Não. Toda importação e geração de link usa as APIs oficiais dos marketplaces suportados. Quando uma API não permite uma ação, propomos um fluxo manual em vez de contornar a restrição.",
  },
  {
    question: "Quantos links de afiliado posso gerar por mês?",
    answer:
      "No plano Grátis, até 10 por mês. No Iniciante, até 100. Nos planos Profissional e Agência não há limite.",
  },
  {
    question: "Como funciona o acesso à API?",
    answer:
      "A API fica disponível a partir do plano Profissional, com limite mensal de requisições (5.000 no Profissional, 50.000 na Agência), aplicado por chave.",
  },
  {
    question: "O que acontece se uma automação falhar?",
    answer:
      'A automação muda para o status "Falhou" e o motivo fica registrado no histórico — ela não tenta republicar o mesmo conteúdo sem controle.',
  },
  {
    question: "Como cancelo minha assinatura?",
    answer:
      "Em Configurações → Assinatura e pagamentos. O acesso ao plano permanece até o fim do ciclo já pago.",
  },
  {
    question: "Meus dados de clique são vendidos a terceiros?",
    answer:
      "Não. Os dados de clique são usados apenas para as métricas de campanha dentro da própria plataforma.",
  },
] as const;

export function HelpCenter() {
  const [query, setQuery] = useState("");

  const filteredFaqs = useMemo(() => {
    // eslint-disable-next-line sonarjs/null-dereference -- `query` is a `useState("")` string, never null/undefined; sonarjs false positive.
    const term = query.trim().toLowerCase();
    if (!term) {
      return [...FAQS];
    }
    return FAQS.filter(
      (faq) => faq.question.toLowerCase().includes(term) || faq.answer.toLowerCase().includes(term)
    );
  }, [query]);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="text-sm font-bold tracking-wide text-primary">CENTRAL DE AJUDA</span>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Como podemos ajudar?
        </h1>
        <div className="relative w-full max-w-lg">
          <Search
            className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por integrações, cobrança, automações…"
            aria-label="Buscar nas perguntas frequentes"
            className="h-12 pl-11"
          />
        </div>
      </div>

      <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CATEGORIES.map((category) => (
          <li key={category.title}>
            <Link
              href={category.href}
              className="flex h-full flex-col gap-3 rounded-2xl border border-border p-5 transition-colors hover:border-primary/40 hover:bg-accent/40"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground">
                <category.icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-semibold text-foreground">{category.title}</span>
              <span className="text-sm text-muted-foreground">{category.description}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-16 grid grid-cols-1 gap-10 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Perguntas frequentes
          </h2>
          {filteredFaqs.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Nenhuma pergunta encontrada para &quot;{query}&quot;.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {filteredFaqs.map((faq) => (
                <details key={faq.question} className="group py-4">
                  <summary className="cursor-pointer list-none text-sm font-semibold text-foreground">
                    {faq.question}
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{faq.answer}</p>
                </details>
              ))}
            </div>
          )}
        </div>

        <div className="flex h-fit flex-col gap-4 rounded-2xl border border-border p-6">
          <h3 className="text-lg font-semibold tracking-tight text-foreground">
            Não encontrou o que precisava?
          </h3>
          <p className="text-sm text-muted-foreground">
            Abra um chamado com nosso time de suporte.
          </p>
          <a
            href="#chamado"
            className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Abrir um chamado
          </a>
          <Link
            href="/docs"
            className="text-center text-sm font-semibold text-primary hover:underline"
          >
            ou consulte a documentação →
          </Link>
        </div>
      </div>
    </div>
  );
}
