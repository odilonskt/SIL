import type { Metadata } from "next";

import { LegalDocumentLayout } from "@/components/legal/legal-document-layout";
import type { LegalSection } from "@/components/legal/legal-sections";

export const metadata: Metadata = {
  title: "Política de Privacidade | SIL",
  description: "Como a plataforma SIL trata seus dados pessoais",
  alternates: { canonical: "/privacy" },
};

const sections: LegalSection[] = [
  {
    title: "1. Introdução",
    paragraphs: [
      "Esta política descreve como a SIL coleta, usa e protege os dados pessoais tratados na plataforma, em linha com a Lei Geral de Proteção de Dados (LGPD).",
    ],
  },
  {
    title: "2. Quais dados coletamos",
    paragraphs: [
      "Dados de cadastro: nome, e-mail e senha (armazenada apenas como hash, nunca em texto puro). Se você entrar pelo Google, recebemos o e-mail e nome associados à sua conta Google.",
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
      "Se você permitir a análise de uso, a Microsoft (Clarity) recebe os dados de navegação descritos na seção 6, conforme os termos dela.",
    ],
  },
  {
    title: "6. Cookies",
    paragraphs: [
      "Usamos cookies essenciais para manter você autenticado. Cookies não essenciais (ex.: preferências, analytics) só são ativados com seu consentimento, ajustável a qualquer momento.",
      // Texto factual sobre a ferramenta em uso; a redação final é do dono com orientação jurídica (BR-SEC-018).
      'Análise de uso (opcional): com sua permissão, usamos o Microsoft Clarity para entender como as telas do SIL são usadas (cliques, rolagem e movimentos, com textos e campos mascarados) e melhorar a usabilidade. O painel administrativo não é gravado. Os dados ficam disponíveis por até 30 dias para análise. Você pode aceitar, recusar ou mudar a escolha a qualquer momento em "Privacidade e cookies", no menu da sua conta.',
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
    <LegalDocumentLayout
      title="Política de Privacidade"
      documentName="Política de Privacidade"
      sections={sections}
    />
  );
}
