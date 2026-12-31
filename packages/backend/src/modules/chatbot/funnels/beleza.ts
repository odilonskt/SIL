import { nicheFunnelSchema } from './funnel.schema';

/** Funil do nicho beleza (BR-CHAT-020). Texto escrito por nós, sem número nem promessa; toda mudança sobe a versão. */
export const BELEZA_FUNNEL = nicheFunnelSchema.parse({
  niche: 'beleza',
  version: 'niche-funnel-beleza-v1',
  label: 'Beleza',
  exampleLabel: 'Exemplo',
  stages: {
    pesquisado: {
      available: true,
      title: 'Escolher o produto',
      template:
        'Exemplo: encontrei o {produto} para a rotina de cuidados. {beneficio}. Quer que eu monte um post com ele?',
      checklist: [
        'Escolha um produto que combine com o que seu público já pergunta.',
        'Confira preço, estoque e avaliação na fonte antes de usar qualquer dado.',
        'Leia a descrição da página: use só o que ela informa sobre o produto.',
      ],
    },
    anuncio_criado: {
      available: true,
      title: 'Montar o anúncio',
      template:
        'Exemplo: Para a sua rotina de cuidados: {produto}. {beneficio}. Veja os detalhes aqui: {link} (link de afiliado).',
      checklist: [
        'Não prometa efeito na pele ou no cabelo: cada pessoa reage de um jeito.',
        'Mantenha o aviso de link de afiliado no texto.',
        'Evite antes e depois e comparações que você não possa provar.',
      ],
    },
    arte_criada: { available: false, title: 'Criar a arte' },
    agendado: {
      available: true,
      title: 'Agendar o envio',
      template:
        'Exemplo: Dica para o {grupo}: {produto} para a rotina de beleza. {beneficio}. Detalhes: {link} (link de afiliado).',
      checklist: [
        'Escolha um destino por vez e confira a prévia do texto de cada grupo.',
        'Use um horário em que o grupo costuma estar ativo, fora do silêncio noturno.',
        'Não repita o mesmo texto em vários grupos: ajuste a frase para cada um.',
      ],
    },
    publicado: {
      available: true,
      title: 'Acompanhar a publicação',
      template:
        'Exemplo: Já está no {grupo}: {produto}. Se tiver dúvida sobre o uso, pergunte por aqui.',
      checklist: [
        'Confirme no grupo que o post saiu como você viu na prévia.',
        'Responda dúvidas com informação da página do produto, sem inventar.',
      ],
    },
    com_cliques: {
      available: true,
      title: 'Ler os cliques',
      template:
        'Exemplo: O {produto} teve cliques no link. Quer ajustar o texto ou testar outro produto de beleza?',
      checklist: [
        'Olhe os cliques no painel de afiliado da loja; clique não indica compra.',
        'Compare com outro post seu antes de mudar o texto.',
        'Se não houve cliques, teste outro produto ou outro horário, um ajuste por vez.',
      ],
    },
  },
});
