import type { Metadata } from "next";

import { LegalDocumentLayout } from "@/components/legal/legal-document-layout";
import type { LegalSection } from "@/components/legal/legal-sections";
import { TermsAdminNotice } from "@/components/legal/terms-admin-notice";

export const metadata: Metadata = {
  title: "Termos de Uso | SIL",
  description: "Termos de uso da plataforma SIL",
};

const sections: LegalSection[] = [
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
    title: "12. Canais, grupos e bots",
    paragraphs: [
      "Para publicar em um grupo ou canal por meio de um bot (Telegram) ou de um webhook (Discord), o bot precisa ser adicionado por você como administrador do grupo ou canal, com permissão para publicar mensagens. No Discord, o webhook deve ser criado por quem tem permissão de gerenciar webhooks no canal. Sem essa permissão, a plataforma de destino pode recusar a publicação, e ela não será feita.",
      "Ao conectar um grupo ou canal, você declara que é administrador dele ou que tem autorização de quem o administra para adicionar o bot. Conecte apenas grupos e canais seus ou que você tenha autorização para administrar, e respeite as regras do grupo e os termos do Telegram e do Discord.",
      "Os bots do Telegram e do Discord publicam somente nos destinos que você conectou e pelos mecanismos oficiais de cada plataforma. O WhatsApp em grupos é a única exceção e segue as regras da seção 13. Se o bot for removido ou perder a permissão de administrador, as publicações naquele destino falham, e nós não tentamos contornar a restrição. Você pode reconectar o destino depois de restaurar a permissão.",
    ],
  },
  {
    title: "13. WhatsApp em grupos pela Z-API (recurso opcional e não oficial)",
    paragraphs: [
      "Para publicar em grupos de WhatsApp, oferecemos um recurso opcional que usa a Z-API, serviço de terceiros (Four Pixel Tecnologia da Informação Ltda.). A Z-API não é a API oficial do WhatsApp nem da Meta. O WhatsApp pode restringir, suspender ou banir números que usam integrações desse tipo, mesmo quando todas as boas práticas são seguidas. O recurso só é liberado depois que você aceita expressamente o termo de risco na plataforma, e você assume esse risco ao aceitar.",
      "Você usa a sua própria instância da Z-API, contratada e paga por você diretamente com a Z-API, e aceita os termos dela. Nós não somos parte desse contrato, não controlamos a disponibilidade, o preço nem as regras da Z-API, e ela atua como intermediária entre a plataforma e o WhatsApp. Se a instância cair, for desconectada ou suspensa, as publicações naquele destino falham.",
      "Para conectar um grupo, o número do WhatsApp da instância (o bot) precisa ser administrador do grupo e o grupo precisa estar configurado para que somente administradores enviem mensagens. Conferimos essas duas condições ao conectar o grupo e antes de cada publicação. Se deixarem de valer, a publicação não é feita, e não tentamos contornar a restrição. Conecte apenas grupos seus ou que você tenha autorização para administrar.",
      "Para reduzir o risco de bloqueio, aplicamos limites que você não consegue desativar: nenhum envio entre 22h e 7h (horário de Brasília); limite diário de envios conforme o seu plano; limite por hora; intervalo mínimo, com variação aleatória, entre dois envios do mesmo número; e limite reduzido nos primeiros dias de um número novo. Posts que esbarram nesses limites são adiados ou falham com o motivo registrado. Esses limites reduzem o risco, mas não garantem que o número não será bloqueado.",
      "Recomendamos usar um número dedicado à divulgação, e não o seu número pessoal ou de atendimento. Não nos responsabilizamos por bloqueio, suspensão ou perda do número, do grupo ou dos contatos, nem por lucros cessantes decorrentes disso. É proibido usar o recurso para spam, envio em massa não solicitado, conteúdo ilícito ou grupos de terceiros sem autorização.",
      "O Instance ID, o token e o Client-Token da sua instância são guardados criptografados e usados somente para verificar o grupo e publicar as mensagens que você pediu. Não lemos, não monitoramos e não armazenamos as conversas dos seus grupos. Ao remover a conexão do grupo, as credenciais daquele destino são apagadas. A Z-API trata os dados conforme os termos e a política de privacidade dela.",
    ],
  },
  {
    title: "14. Contato",
    paragraphs: ["Dúvidas sobre estes Termos: [e-mail de contato a definir]."],
  },
];

export default function TermsPage() {
  return (
    <LegalDocumentLayout
      title="Termos de Uso"
      documentName="Termos de Uso"
      sections={sections}
      showLastUpdated
      extra={<TermsAdminNotice />}
    />
  );
}
