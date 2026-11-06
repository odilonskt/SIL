import { AlertTriangle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

export const metadata: Metadata = {
  title: "Política de Privacidade | SIL",
  description: "Como a plataforma SIL trata seus dados pessoais",
};

const sections: { title: string; paragraphs: string[] }[] = [
  {
    title: "1. Introdução",
    paragraphs: [
      "Esta política descreve como a SIL coleta, usa e protege os dados pessoais tratados na plataforma, em linha com a Lei Geral de Proteção de Dados (LGPD).",
    ],
  },
  {
    title: "2. Quais dados coletamos",
    paragraphs: [
      "Dados de cadastro: nome, e-mail e senha (armazenada apenas como hash, nunca em texto puro). Se você entrar por Google, Microsoft ou Meta, recebemos o e-mail e nome associados à conta do provedor.",
      "Dados de uso: produtos importados, campanhas, links de afiliado gerados, cliques e métricas de uso do próprio serviço. Cookies de navegação — os não essenciais só são usados mediante seu consentimento.",
    ],
  },
  {
    title: "3. Finalidade do tratamento",
    paragraphs: [
      "Usamos esses dados para: autenticar sua conta e manter sua sessão; operar as funcionalidades que você utiliza (produtos, campanhas, automações, analytics); dar suporte; e comunicar avisos relacionados à sua conta.",
    ],
  },
  {
    title: "4. Base legal",
    paragraphs: [
      "Tratamos dados com base na execução do contrato de uso da plataforma, no consentimento (para cookies não essenciais) e no legítimo interesse em manter a segurança do serviço e prevenir fraude.",
    ],
  },
  {
    title: "5. Compartilhamento com terceiros",
    paragraphs: [
      "Compartilhamos dados apenas com provedores necessários à operação do serviço (ex.: processador de pagamentos, provedor de e-mail) e com marketplaces/canais que você mesmo autorizar a integrar, sempre por APIs oficiais. Não vendemos dados pessoais a terceiros.",
    ],
  },
  {
    title: "6. Cookies",
    paragraphs: [
      "Usamos cookies essenciais para manter você autenticado. Cookies não essenciais (ex.: preferências, analytics) só são ativados com seu consentimento, ajustável a qualquer momento.",
    ],
  },
  {
    title: "7. Retenção",
    paragraphs: [
      "Mantemos seus dados pelo tempo necessário para prestar o serviço e cumprir obrigações legais. Ao encerrar sua conta, dados que não precisem ser retidos por obrigação legal são removidos.",
    ],
  },
  {
    title: "8. Segurança",
    paragraphs: [
      "Adotamos medidas técnicas para proteger seus dados, como hashing de senhas e conexões via HTTPS. Nenhum sistema é 100% imune a incidentes; se algo relevante ocorrer, comunicaremos conforme exigido por lei.",
    ],
  },
  {
    title: "9. Seus direitos (LGPD)",
    paragraphs: [
      "Você pode solicitar acesso, correção, eliminação ou portabilidade dos seus dados, além de revogar consentimentos e se opor a determinados tratamentos, conforme o art. 18 da LGPD.",
    ],
  },
  {
    title: "10. Como exercer seus direitos",
    paragraphs: [
      "Entre em contato pelo canal abaixo. Podemos pedir informações para confirmar sua identidade antes de atender à solicitação.",
    ],
  },
  {
    title: "11. Alterações",
    paragraphs: [
      "Podemos atualizar esta política periodicamente. Mudanças relevantes serão comunicadas pelos canais habituais da plataforma.",
    ],
  },
  {
    title: "12. Contato",
    paragraphs: ["Dúvidas sobre privacidade: [e-mail de contato a definir]."],
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main
        id="conteudo-principal"
        tabIndex={-1}
        className="mx-auto max-w-3xl px-4 py-16 focus:outline-none sm:px-6"
      >
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href="/">Início</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Política de Privacidade</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight">
          Política de Privacidade
        </h1>

        <div className="mt-4 flex items-start gap-3 rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Este é um modelo genérico de Política de Privacidade, ainda pendente de revisão
            jurídica. Não deve ser tratado como versão final ou juridicamente vinculante até essa
            revisão.
          </p>
        </div>

        <Accordion type="multiple" defaultValue={[sections[0].title]} className="mt-10">
          {sections.map((section) => (
            <AccordionItem key={section.title} value={section.title}>
              <AccordionTrigger className="text-left text-base font-semibold">
                {section.title}
              </AccordionTrigger>
              <AccordionContent>
                <div className="space-y-3">
                  {section.paragraphs.map((paragraph, index) => (
                    <p key={index} className="text-sm leading-relaxed text-muted-foreground">
                      {paragraph}
                    </p>
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>

        <div className="mt-12 border-t border-border pt-6 text-sm">
          <Link href="/register" className="font-medium text-foreground underline underline-offset-4 hover:no-underline">
            Voltar para o cadastro
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
