import { AlertTriangle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { TermsAdminNotice } from "@/components/legal/terms-admin-notice";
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
  title: "Termos de Uso | SIL",
  description: "Termos de uso da plataforma SIL",
};

const sections: { title: string; paragraphs: string[] }[] = [
  {
    title: "1. Aceitação dos termos",
    paragraphs: [
      "Ao criar uma conta ou utilizar a plataforma SIL, você concorda com estes Termos de Uso e com nossa Política de Privacidade. Se você não concorda com algum ponto, não utilize o serviço.",
    ],
  },
  {
    title: "2. O que é o serviço",
    paragraphs: [
      "A SIL é uma plataforma de automação de marketing de afiliados: importação e cadastro de produtos a partir de marketplaces suportados, geração de links de afiliado através de integrações oficiais, criação de campanhas e conteúdo, automações agendadas e integração com canais de divulgação via API.",
    ],
  },
  {
    title: "3. Cadastro e conta",
    paragraphs: [
      "Você é responsável por fornecer informações verdadeiras no cadastro, manter sua senha e chaves de API em sigilo, e por toda atividade realizada com sua conta. Avise-nos imediatamente se suspeitar de uso não autorizado.",
    ],
  },
  {
    title: "4. Uso aceitável",
    paragraphs: [
      "Não é permitido usar a plataforma para: envio de spam ou mensagens em massa não solicitadas; criação de contas falsas; burlar CAPTCHAs, limites de taxa ou bloqueios de plataformas de terceiros; scraping agressivo fora de mecanismos oficiais; manipular métricas artificialmente (cliques, visualizações, avaliações falsas); ou qualquer automação que viole os termos de uso de um marketplace, canal ou serviço integrado.",
      "Todas as integrações com marketplaces e canais de terceiros operam exclusivamente por APIs oficiais ou mecanismos por eles permitidos.",
    ],
  },
  {
    title: "5. Conteúdo gerado por IA",
    paragraphs: [
      "A plataforma pode gerar títulos, descrições e textos promocionais com auxílio de IA. Esse conteúdo nunca deve ser tratado como fonte de preço, desconto, disponibilidade ou avaliações — essas informações vêm sempre dos dados confirmados do produto. Você é responsável por revisar o conteúdo gerado antes de publicá-lo.",
    ],
  },
  {
    title: "6. Assinaturas e pagamentos",
    paragraphs: [
      "Planos pagos são cobrados de forma recorrente conforme o ciclo escolhido, processados por um provedor de pagamentos terceiro. Você pode cancelar sua assinatura a qualquer momento; o acesso aos recursos do plano permanece até o fim do período já pago.",
    ],
  },
  {
    title: "7. Chaves de API",
    paragraphs: [
      "Chaves de API geradas na plataforma são pessoais e intransferíveis. Trate-as como uma senha: nunca as compartilhe publicamente. Você pode revogá-las a qualquer momento no seu painel.",
    ],
  },
  {
    title: "8. Propriedade intelectual",
    paragraphs: [
      "A marca, o software e os materiais da SIL são de nossa propriedade ou de nossos licenciadores. Você mantém os direitos sobre o conteúdo que criar ou importar, e nos concede a licença necessária para processá-lo e exibi-lo dentro do serviço.",
    ],
  },
  {
    title: "9. Limitação de responsabilidade",
    paragraphs: [
      'O serviço é fornecido "como está". Não garantimos resultados de vendas, cliques ou conversões, nem a disponibilidade contínua de integrações de terceiros fora do nosso controle.',
    ],
  },
  {
    title: "10. Suspensão e encerramento",
    paragraphs: [
      "Podemos suspender ou encerrar contas que violem estes Termos, em especial as regras de uso aceitável da seção 4. Você pode encerrar sua conta a qualquer momento.",
    ],
  },
  {
    title: "11. Alterações",
    paragraphs: [
      "Podemos atualizar estes Termos periodicamente. Mudanças relevantes serão comunicadas pelos canais habituais da plataforma.",
    ],
  },
  {
    title: "12. Contato",
    paragraphs: ["Dúvidas sobre estes Termos: [e-mail de contato a definir]."],
  },
];

export default function TermsPage() {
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
              <BreadcrumbPage>Termos de Uso</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight">Termos de Uso</h1>

        <div className="mt-4 flex items-start gap-3 rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Este é um modelo genérico de Termos de Uso, ainda pendente de revisão jurídica. Não deve
            ser tratado como versão final ou juridicamente vinculante até essa revisão.
          </p>
        </div>

        <TermsAdminNotice />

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
