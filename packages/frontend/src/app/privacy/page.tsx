import type { Metadata } from "next";
import Link from "next/link";

import { LegalDocumentLayout } from "@/components/legal/legal-document-layout";
import type { LegalSection } from "@/components/legal/legal-sections";
import { CookiePreferencesButton } from "@/components/privacy/cookie-preferences-button";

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
    title: "2. Quem é o responsável pelos seus dados",
    paragraphs: [
      "Controlador: [a definir: razão social ou nome do responsável], CNPJ ou CPF [a definir], endereço [a definir].",
      "Encarregado (DPO) e canal de privacidade: [a definir: nome do encarregado], [a definir: e-mail de privacidade].",
      "No monitor de ofertas em grupos, quem cria o monitor decide o tratamento das mensagens lidas (controlador), e o SIL o executa em nome dessa pessoa (operador). Guardamos só os links encontrados, nunca o texto, o nome ou o telefone de quem escreveu.",
    ],
  },
  {
    title: "3. Quais dados coletamos",
    paragraphs: [
      "Cadastro: nome, e-mail e senha (armazenada apenas como hash, nunca em texto puro). Se você entrar pelo Google, recebemos o e-mail e o nome da sua conta Google.",
      "Perfil, se você preencher: biografia, telefone, site e foto. Se você vincular o Telegram ou o Discord, o identificador da sua conta neles.",
      "Uso do serviço: produtos, campanhas, publicações, links de afiliado, métricas, chamados de suporte, o que você escreve ao assistente e às funções de IA, e as credenciais de lojas e canais que você conectar.",
      "Acesso e segurança: endereço IP e navegador em registros de auditoria, o IP de onde uma compra foi iniciada e o IP das chamadas feitas com suas chaves de API.",
      "Visitantes dos links de afiliado e das páginas de produto: endereço IP e navegador, para as métricas de clique.",
    ],
  },
  {
    title: "4. Dados de pagamento",
    paragraphs: [
      "O pagamento é feito no ambiente do Mercado Pago. Enviamos a ele o e-mail da sua conta, o nome do plano ou pacote, o valor, a moeda (BRL) e um código interno do pagamento.",
      "Número do cartão, código de segurança e os demais dados de pagamento você informa direto ao Mercado Pago, que os trata conforme a política de privacidade dele. O SIL não recebe os dados do seu cartão.",
      "O SIL guarda o valor, a moeda, a data, a situação, o plano ou pacote comprado, o período liberado, o identificador do pagamento no Mercado Pago e o IP de onde a compra foi iniciada.",
    ],
  },
  {
    title: "5. Finalidades e bases legais",
    paragraphs: [
      "Criar e manter sua conta, operar as funções que você usa (inclusive as de IA), dar suporte e enviar e-mails sobre a conta, o plano e os Termos: execução do contrato (art. 7º, V, da LGPD).",
      "Processar pagamentos e liberar o plano ou o pacote: execução do contrato (art. 7º, V).",
      "Guardar os registros de pagamento: cumprimento de obrigação legal ou regulatória, inclusive fiscal (art. 7º, II), e exercício regular de direitos em contestações e processos (art. 7º, VI).",
      "Proteger o serviço, prevenir fraude e abuso, manter registros de auditoria e medir cliques: legítimo interesse (art. 7º, IX).",
      "Análise de uso das telas: consentimento (art. 7º, I), que você pode retirar a qualquer momento.",
      "Publicidade (medir o resultado dos nossos anúncios): consentimento próprio (art. 7º, I), separado do de análise de uso, que você pode retirar a qualquer momento.",
      "Contar acessos à página de preços e cliques em assinar: legítimo interesse (art. 7º, IX). São só totais por dia, sem identificar quem acessou.",
    ],
  },
  {
    title: "6. Compartilhamento com terceiros",
    paragraphs: [
      "Mercado Pago (pagamentos), Amazon Web Services (servidores e banco de dados), Cloudflare (entrega do site) e o provedor de e-mail [a definir: nome do provedor].",
      "Google: para entrar com a conta Google, se você escolher, e para processar, com o Gemini, os textos e conteúdos enviados às funções de IA.",
      "Marketplaces e canais que você mesmo conectar. As integrações usam APIs oficiais, com a exceção do WhatsApp em grupos, recurso opcional e não oficial descrito nos Termos de Uso.",
      "Se você permitir a análise de uso, a Microsoft (Clarity) recebe os dados de navegação descritos na seção 8, conforme os termos dela.",
      "Se você permitir a análise de uso, o Google (Google Analytics), quando ativado, recebe os dados de medição descritos na seção 8, conforme os termos dele.",
      "Se você permitir a publicidade, a Meta e o Google (Google Ads) recebem os dados de medição descritos na seção 8, conforme os termos deles.",
      "Autoridades, quando a lei ou uma ordem judicial exigir. Não vendemos dados pessoais.",
    ],
  },
  {
    title: "7. Transferência internacional",
    paragraphs: [
      "Os servidores e o banco de dados do SIL ficam nos Estados Unidos (Amazon Web Services). Cloudflare, Google, Microsoft, Meta (se você permitir a publicidade) e os canais que você conectar também podem tratar dados fora do Brasil (art. 33 da LGPD).",
      "Fundamento e salvaguardas da transferência: [a definir: cláusulas-padrão da ANPD ou outra hipótese do art. 33].",
    ],
  },
  {
    title: "8. Cookies",
    paragraphs: [
      "Usamos cookies essenciais para manter você autenticado e um cookie de idioma (o que você escolheu ou o sugerido pelo país do acesso). Tema e plano escolhido ficam guardados no seu navegador. Cookies de análise e de publicidade só são ativados com seu consentimento, um para cada finalidade.",
      'Análise de uso (opcional): com sua permissão, usamos o Microsoft Clarity para entender como as telas do SIL são usadas (cliques, rolagem e movimentos, com textos e campos mascarados) e melhorar a usabilidade. O painel administrativo não é gravado. Os dados ficam disponíveis por até 30 dias para análise. Você pode aceitar, recusar ou mudar a escolha a qualquer momento em "Privacidade e cookies", no menu da sua conta.',
      "Análise de uso (opcional): com a mesma permissão, usamos o Google Analytics, quando ativado, para contar páginas visitadas, cadastros, inícios de pagamento, compras confirmadas e o uso de funções (gerar promoção, publicar ou agendar, conectar loja ou canal, enviar mensagem ao assistente). O Google recebe seu endereço IP e navegador, o endereço da página sem os parâmetros (fora os de campanha) e sem identificadores, o evento, o nome da loja ou o tipo de canal quando houver, se a visita veio de um assistente de IA e, em pagamentos, o plano, o valor e a moeda (na compra, também o número da transação). Não enviamos o que você escreve, links de produto, nome, e-mail nem identificador da sua conta. O painel administrativo não é medido. O Google guarda os dados de evento por no máximo 14 meses.",
      "Publicidade (opcional): com sua permissão, usamos o Meta Pixel e a tag do Google Ads, quando ativados, para saber se nossos anúncios levam a visitas à página de preços, a pedidos e a compras confirmadas. Eles rodam só na página inicial, na página de preços e na tela de assinatura. A Meta e o Google recebem seu endereço IP e navegador, o endereço da página sem os parâmetros (fora o identificador do clique no anúncio), o evento e, em pedidos e compras, o valor e a moeda (na compra, também o número da transação). Não enviamos nome, e-mail nem identificador da sua conta. Se você recusar ou retirar a permissão, os envios param.",
    ],
  },
  {
    title: "9. Retenção e exclusão",
    paragraphs: [
      "IP e navegador registrados em cliques e visualizações são apagados após 90 dias. Conversas com o assistente são apagadas após 90 dias sem nova mensagem. Links capturados pelo monitor de ofertas são apagados após 30 dias. Sessões vencidas são apagadas diariamente.",
      "Registros de pagamento são mantidos por [a definir: prazo de guarda fiscal], inclusive depois da exclusão da conta, sem vínculo com ela.",
      "Registros de auditoria, de uso da API e chamados de suporte ainda não têm prazo automático de exclusão: [a definir: prazo de guarda].",
      "Os dados da conta e o seu conteúdo ficam enquanto a conta existir. A exclusão da conta ainda não é feita pela tela: é preciso pedir. Ao atender o pedido, eliminamos o que a lei não manda guardar (art. 16).",
    ],
  },
  {
    title: "10. Segurança",
    paragraphs: [
      "Senhas são guardadas como hash, as conexões usam HTTPS, as credenciais de lojas e canais ficam criptografadas e você pode ativar a verificação em duas etapas.",
      "Nenhum sistema é 100% imune a incidentes. Quando um incidente puder causar risco ou dano relevante, comunicaremos a ANPD e as pessoas afetadas, como manda o art. 48 da LGPD.",
    ],
  },
  {
    title: "11. Seus direitos (LGPD)",
    paragraphs: [
      "O art. 18 da LGPD garante: confirmação de que tratamos seus dados; acesso; correção; anonimização, bloqueio ou eliminação de dados desnecessários, excessivos ou tratados em desconformidade com a lei; portabilidade; eliminação dos dados tratados com consentimento; saber com quem compartilhamos; saber que pode não consentir e o que acontece nesse caso; e revogar o consentimento.",
      "Você também pode se opor a um tratamento feito sem consentimento quando ele descumprir a lei.",
    ],
  },
  {
    title: "12. Como exercer seus direitos",
    paragraphs: [
      "Na própria plataforma você já pode corrigir seu perfil, trocar a senha, revogar chaves de API, desconectar canais e mudar a escolha de cookies.",
      "Para acesso, cópia, portabilidade ou exclusão ainda não há botão: peça pelo e-mail [a definir: e-mail de privacidade] ou abra um chamado em Ajuda, com sua conta conectada. Podemos pedir informações para confirmar sua identidade. O pedido é gratuito e os prazos de resposta são os da LGPD e da regulamentação da ANPD.",
      "Se a resposta não resolver, você pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD), em gov.br/anpd, ou a um órgão de defesa do consumidor.",
    ],
  },
  {
    title: "13. Alterações",
    paragraphs: [
      "Podemos atualizar esta política periodicamente. Mudanças relevantes serão comunicadas pelos canais habituais da plataforma.",
    ],
  },
  {
    title: "14. Contato",
    paragraphs: ["Dúvidas sobre privacidade: [a definir: e-mail de privacidade]."],
  },
];

export default function PrivacyPage() {
  return (
    <LegalDocumentLayout
      title="Política de Privacidade"
      documentName="Política de Privacidade"
      sections={sections}
      extra={
        <div className="space-y-3">
          <CookiePreferencesButton />
          <p className="text-sm">
            <Link href="/support?pedido=privacidade" className="underline underline-offset-4">
              Fazer um pedido sobre os meus dados (LGPD)
            </Link>
          </p>
        </div>
      }
    />
  );
}
