import { nicheFunnelSchema } from './funnel.schema';

/** Funil do nicho casa (BR-CHAT-020). Texto escrito por nós, sem número nem promessa; toda mudança sobe a versão. */
export const CASA_FUNNEL = nicheFunnelSchema.parse({
  niche: 'casa',
  version: 'niche-funnel-casa-v1',
  label: 'Casa',
  exampleLabel: 'Exemplo',
  stages: {
    pesquisado: {
      available: true,
      title: 'Escolher o produto',
      template:
        'Exemplo: vi o {produto} e pensei no seu dia a dia em casa. {beneficio}. Quer que eu monte um post com ele?',
      checklist: [
        'Veja se o produto resolve uma dor de casa que seu grupo comenta.',
        'Confira preço, estoque e avaliação na fonte antes de usar qualquer dado.',
        'Prefira um produto que você conseguiria explicar em uma frase.',
      ],
    },
    anuncio_criado: {
      available: true,
      title: 'Montar o anúncio',
      template:
        'Exemplo: Para deixar a casa mais prática: {produto}. {beneficio}. Veja os detalhes aqui: {link} (link de afiliado).',
      checklist: [
        'Descreva o uso real do produto em um cômodo, sem exagero.',
        'Mantenha o aviso de link de afiliado no texto.',
        'Releia o texto: nada de promessa ou de preço que você não confirmou.',
      ],
    },
    arte_criada: { available: false, title: 'Criar a arte' },
    agendado: {
      available: true,
      title: 'Agendar o envio',
      template:
        'Exemplo: Dica para o {grupo}: {produto} para organizar melhor a casa. {beneficio}. Detalhes: {link} (link de afiliado).',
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
        'Exemplo: Já está no {grupo}: {produto}. Se tiver dúvida sobre o uso em casa, pergunte por aqui.',
      checklist: [
        'Confirme no grupo que o post saiu como você viu na prévia.',
        'Responda dúvidas com informação da página do produto, sem inventar.',
      ],
    },
    com_cliques: {
      available: true,
      title: 'Ler os cliques',
      template:
        'Exemplo: O {produto} teve cliques no link. Quer ajustar o texto ou testar outro produto de casa?',
      checklist: [
        'Olhe os cliques no painel de afiliado da loja; clique não indica compra.',
        'Compare com outro post seu antes de mudar o texto.',
        'Se não houve cliques, teste outro produto ou outro horário, um ajuste por vez.',
      ],
    },
  },
});
