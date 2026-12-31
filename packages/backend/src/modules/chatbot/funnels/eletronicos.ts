import { nicheFunnelSchema } from './funnel.schema';

/** Funil do nicho eletrônicos (BR-CHAT-020). Texto escrito por nós, sem número nem promessa; toda mudança sobe a versão. */
export const ELETRONICOS_FUNNEL = nicheFunnelSchema.parse({
  niche: 'eletronicos',
  version: 'niche-funnel-eletronicos-v1',
  label: 'Eletrônicos',
  exampleLabel: 'Exemplo',
  stages: {
    pesquisado: {
      available: true,
      title: 'Escolher o produto',
      template:
        'Exemplo: olhei o {produto} para quem usa eletrônicos no dia a dia. {beneficio}. Quer que eu monte um post com ele?',
      checklist: [
        'Escolha um produto que o seu público já procura ou compara.',
        'Confira preço, estoque e avaliação na fonte: eles mudam com frequência.',
        'Leia as características na página do produto e use só o que ela informa.',
      ],
    },
    anuncio_criado: {
      available: true,
      title: 'Montar o anúncio',
      template:
        'Exemplo: Para o seu dia a dia: {produto}. {beneficio}. Veja as características aqui: {link} (link de afiliado).',
      checklist: [
        'Cite só características que estão na página do produto.',
        'Mantenha o aviso de link de afiliado no texto.',
        'Não compare com outra marca sem fonte e não afirme compatibilidade que você não conferiu.',
      ],
    },
    arte_criada: { available: false, title: 'Criar a arte' },
    agendado: {
      available: true,
      title: 'Agendar o envio',
      template:
        'Exemplo: Dica para o {grupo}: {produto}. {beneficio}. Características: {link} (link de afiliado).',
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
        'Exemplo: Já está no {grupo}: {produto}. Se tiver dúvida sobre as características, pergunte por aqui.',
      checklist: [
        'Confirme no grupo que o post saiu como você viu na prévia.',
        'Responda dúvidas com informação da página do produto, sem inventar.',
        'Reconfira o preço antes de responder sobre valor: ele muda.',
      ],
    },
    com_cliques: {
      available: true,
      title: 'Ler os cliques',
      template:
        'Exemplo: O {produto} teve cliques no link. Quer ajustar o texto ou testar outro eletrônico?',
      checklist: [
        'Olhe os cliques no painel de afiliado da loja; clique não indica compra.',
        'Compare com outro post seu antes de mudar o texto.',
        'Se não houve cliques, teste outro produto ou outro horário, um ajuste por vez.',
      ],
    },
  },
});
